import {
  getEffectiveDocumentLanguage,
  normalizeLanguageCode,
} from '@/core/utils/syllabifier';
import {LyrqNative} from '@/native/android/LyrqNative';
import {LocalLyricsFileResult} from '@/native/android/types';
import {CanonicalLyricsDocument, LocalLyricsIndexItem} from '../canonical/canonicalSchema';
import {parseCanonicalLyricsJson} from '../canonical/lyricsJsonParser';
import {validateCanonicalDocument} from '../canonical/lyricsJsonValidator';
import {lyricsHistoryService} from './lyricsHistoryService';
import {
  recordingTitle,
  sameRecording,
  getIndexItemSourceSyncLevel,
  isUserProtectedLibraryCanonical,
  SYNC_TIER_RANK,
  syncLevelFromCanonical,
} from './trackSessionMatcher';

export interface TrackMatchContext {
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  durationMs?: number | null;
}

export interface LibraryTrackMatch {
  indexItem: LocalLyricsIndexItem;
  canonical: CanonicalLyricsDocument;
  userProtected: boolean;
}

const memoryIndexByPath = new Map<string, LocalLyricsIndexItem>();
const memoryCanonicalByPath = new Map<string, CanonicalLyricsDocument>();

// Only the app writes its private Library. Share the first scan across startup,
// playback and Library screens, then update the metadata index on every write.
const pathsByTitle = new Map<string, Set<string>>();
let indexReady: Promise<void> | undefined;
let visibleIndex: LocalLyricsIndexItem[] | undefined;
const MAX_LOADED_DOCUMENTS = 16;
const pendingReads = new WeakMap<LocalLyricsIndexItem, Promise<CanonicalLyricsDocument | null>>();

function rememberDocument(path: string, doc: CanonicalLyricsDocument) {
  memoryCanonicalByPath.delete(path);
  memoryCanonicalByPath.set(path, doc);
  if (memoryCanonicalByPath.size > MAX_LOADED_DOCUMENTS) {
    memoryCanonicalByPath.delete(memoryCanonicalByPath.keys().next().value!);
  }
}

function forgetItem(path: string) {
  const prev = memoryIndexByPath.get(path);
  if (prev) {
    const title = recordingTitle(prev.title);
    const paths = pathsByTitle.get(title);
    paths?.delete(path);
    if (!paths?.size) pathsByTitle.delete(title);
  }
  memoryIndexByPath.delete(path);
  memoryCanonicalByPath.delete(path);
  visibleIndex = undefined;
}

function indexItem(item: LocalLyricsIndexItem) {
  if (memoryIndexByPath.has(item.filePath)) forgetItem(item.filePath);
  memoryIndexByPath.set(item.filePath, item);
  const title = recordingTitle(item.title);
  const paths = pathsByTitle.get(title) ?? new Set<string>();
  paths.add(item.filePath);
  pathsByTitle.set(title, paths);
  visibleIndex = undefined;
}

function ensureIndex(): Promise<void> {
  if (!indexReady) {
    indexReady = LyrqNative.listLocalLyrics().then(items => {
      for (const item of items) {
        indexItem({...item, syncStatus: item.syncStatus as LocalLyricsIndexItem['syncStatus']});
      }
    }).catch(error => {
      indexReady = undefined;
      throw error;
    });
  }
  return indexReady;
}

// Serialize filename selection with writes, including the companion file.
// Concurrent downloads for different languages must never claim the same path.
let writes = Promise.resolve();
export function withLibraryWrite<T>(action: () => Promise<T>): Promise<T> {
  const task = writes.then(action);
  writes = task.then(() => undefined, () => undefined);
  return task;
}

async function removeIndexedFile(filePath: string): Promise<boolean> {
  const deleted = await LyrqNative.deleteLyricsJson(filePath);
  if (deleted) forgetItem(filePath);
  return deleted;
}

export function getLibraryItemEffectiveLanguage(
  item: Pick<LocalLyricsIndexItem, 'filePath' | 'language'>,
  canonical?: CanonicalLyricsDocument | null,
): string {
  const loaded = canonical ?? memoryCanonicalByPath.get(item.filePath);
  const plainText = loaded?.tracks[0]?.lines.map(l => l.text).join('\n');
  if (plainText?.trim() || loaded?.metadata.language) {
    return getEffectiveDocumentLanguage({
      language: loaded?.metadata.language ?? item.language,
      plainLyrics: plainText,
    });
  }
  return normalizeLanguageCode(item.language);
}

function originDedupPriority(item: LocalLyricsIndexItem): number {
  if (item.userProtected) {
    return 4;
  }
  if (
    item.category === 'Created' ||
    item.sourceType === 'created' ||
    item.sourceType === 'imported'
  ) {
    return 3;
  }
  if (!item.autoDownloaded) return 2;
  return 1;
}

function compareIndexItemsForDedup(a: LocalLyricsIndexItem, b: LocalLyricsIndexItem): number {
  const prioDiff = originDedupPriority(b) - originDedupPriority(a);
  if (prioDiff !== 0) return prioDiff;
  if (Boolean(a.hasVerifiedTiming) !== Boolean(b.hasVerifiedTiming)) {
    return b.hasVerifiedTiming ? 1 : -1;
  }
  const rankDiff =
    (SYNC_TIER_RANK[getIndexItemSourceSyncLevel(b)] ?? 1) -
    (SYNC_TIER_RANK[getIndexItemSourceSyncLevel(a)] ?? 1);
  if (rankDiff !== 0) return rankDiff;
  return (b.updatedAt || '').localeCompare(a.updatedAt || '');
}

// Suppress duplicate rows only. Even exact legacy duplicates remain on disk.
// Unknown language is never a safe reason to hide a second document.
function visibleLibraryItems(): LocalLyricsIndexItem[] {
  if (visibleIndex) return visibleIndex;
  const groups = new Map<string, LocalLyricsIndexItem[]>();
  const kept: LocalLyricsIndexItem[] = [];
  for (const item of [...memoryIndexByPath.values()].sort(compareIndexItemsForDedup)) {
    const lang = normalizeLanguageCode(item.language);
    if (item.category !== 'Exports' && lang !== 'und') {
      const key = lang + ':' + recordingTitle(item.title);
      const group = groups.get(key) ?? [];
      if (group.some(other => sameRecording(other, item))) continue;
      group.push(item);
      groups.set(key, group);
    }
    kept.push(item);
  }
  visibleIndex = kept;
  return kept;
}

function candidatesFor(artist: string, title: string, album?: string, durationMs?: number) {
  const found: LocalLyricsIndexItem[] = [];
  for (const path of pathsByTitle.get(recordingTitle(title)) ?? []) {
    const item = memoryIndexByPath.get(path);
    if (item && item.category !== 'Exports' && sameRecording(item, {artist, title, album, durationMs})) {
      found.push(item);
    }
  }
  return found;
}

function rankLoadedMatches(
  matches: LibraryTrackMatch[],
  preferredLanguage?: string,
): LibraryTrackMatch {
  const sorted = sortLoadedMatches(matches, preferredLanguage);
  return sorted[0]!;
}

function sortLoadedMatches(
  matches: LibraryTrackMatch[],
  preferredLanguage?: string,
): LibraryTrackMatch[] {
  const pref = preferredLanguage ? normalizeLanguageCode(preferredLanguage) : '';
  return [...matches].sort((a, b) => {
    if (a.userProtected !== b.userProtected) return a.userProtected ? -1 : 1;
    if (pref && pref !== 'und') {
      const langA = getEffectiveDocumentLanguage({
        language: a.canonical.metadata.language,
      });
      const langB = getEffectiveDocumentLanguage({
        language: b.canonical.metadata.language,
      });
      const matchA = langA === pref ? 1 : 0;
      const matchB = langB === pref ? 1 : 0;
      if (matchA !== matchB) return matchB - matchA;
    }
    const rankA = SYNC_TIER_RANK[syncLevelFromCanonical(a.canonical)] ?? 1;
    const rankB = SYNC_TIER_RANK[syncLevelFromCanonical(b.canonical)] ?? 1;
    if (rankA !== rankB) return rankB - rankA;
    const confA = a.canonical.sync.confidence ?? 0;
    const confB = b.canonical.sync.confidence ?? 0;
    if (confA !== confB) return confB - confA;
    return (b.indexItem.updatedAt || '').localeCompare(a.indexItem.updatedAt || '');
  });
}

export const lyricsLocalStorageService = {
  warmCache: ensureIndex,

  findAllCachedForTrackSync(
    artist: string,
    title: string,
    album?: string,
    durationMs?: number,
    preferredLanguage?: string,
  ): LibraryTrackMatch[] {
    const matches: LibraryTrackMatch[] = [];
    for (const item of candidatesFor(artist, title, album, durationMs)) {
      const canonical = memoryCanonicalByPath.get(item.filePath);
      // Never treat a partially cached set of languages as the full track.
      if (!canonical?.tracks[0]?.lines?.length) return [];
      matches.push({
        indexItem: item,
        canonical,
        userProtected: isUserProtectedLibraryCanonical(canonical, item.category),
      });
    }
    return sortLoadedMatches(matches, preferredLanguage);
  },

  findBestCachedForTrackSync(
    artist: string,
    title: string,
    album?: string,
    durationMs?: number,
    preferredLanguage?: string,
  ): LibraryTrackMatch | null {
    const all = this.findAllCachedForTrackSync(
      artist,
      title,
      album,
      durationMs,
      preferredLanguage,
    );
    return all.length > 0 ? all[0]! : null;
  },

  async saveDocument(
    doc: CanonicalLyricsDocument,
    category: 'Downloads' | 'Created' | 'Exports' = 'Downloads',
    customFilename: string | null = null,
  ): Promise<LocalLyricsFileResult> {
    await ensureIndex();
    const val = validateCanonicalDocument(doc);
    const toSave: CanonicalLyricsDocument = {
      ...doc,
      metadata: {
        ...doc.metadata,
        updatedAt: new Date().toISOString(),
      },
      processing: {
        ...doc.processing,
        validationWarnings: val.warnings,
      },
    };
    const res = await LyrqNative.saveLyricsJson(
      category,
      toSave.metadata.artist,
      toSave.metadata.title,
      customFilename,
      JSON.stringify(toSave, null, 2),
    );
    indexItem({
      durationMs: toSave.metadata.durationMs,
      userProtected: isUserProtectedLibraryCanonical(toSave, category),
      sourceFilePath: memoryIndexByPath.get(res.filePath)?.sourceFilePath,
      documentId: toSave.documentId,
      filePath: res.filePath,
      category,
      filename: res.filename,
      title: toSave.metadata.title,
      artist: toSave.metadata.artist,
      album: toSave.metadata.album,
      provider: toSave.metadata.provider,
      syncStatus: toSave.sync.status,
      sourceSyncLevel: syncLevelFromCanonical(toSave),
      language: toSave.metadata.language,
      originalFormat: toSave.metadata.originalFormat,
      sourceTrackId: toSave.metadata.sourceTrackId,
      sourceType: toSave.metadata.sourceType,
      autoDownloaded: toSave.metadata.autoDownloaded,
      hasEstimatedTiming: toSave.sync.timingSource === 'estimated',
      hasVerifiedTiming:
        toSave.sync.timingSource === 'manually_verified' ||
        toSave.sync.timingSource === 'provider',
      updatedAt: toSave.metadata.updatedAt,
    });
    rememberDocument(res.filePath, toSave);
    return res;
  },

  async saveSourceFile(
    category: 'Downloads' | 'Created' | 'Exports',
    artist: string,
    title: string,
    sourceFilename: string,
    rawContent: string,
  ): Promise<LocalLyricsFileResult> {
    const source = await LyrqNative.saveSourceFile(
      category,
      artist,
      title,
      sourceFilename,
      rawContent,
    );
    const path = source.filePath.replace(/\.[^./]+$/, '.json');
    const item = memoryIndexByPath.get(path);
    if (item) item.sourceFilePath = source.filePath;
    return source;
  },

  async exists(
    category: 'Downloads' | 'Created' | 'Exports',
    artist: string,
    title: string,
    customFilename: string | null = null,
  ): Promise<boolean> {
    return LyrqNative.checkLyricsFileExists(category, artist, title, customFilename);
  },

  async listAll(): Promise<LocalLyricsIndexItem[]> {
    await ensureIndex();
    return [...visibleLibraryItems()];
  },

  async findAllForTrack(
    artist: string,
    title: string,
    album?: string,
    durationMs?: number,
    preferredLanguage?: string,
  ): Promise<LibraryTrackMatch[]> {
    await ensureIndex();
    const candidates = candidatesFor(artist, title, album, durationMs);
    const loadedMatches: LibraryTrackMatch[] = [];
    for (const item of candidates) {
      try {
        const canonical = memoryCanonicalByPath.get(item.filePath) ?? await this.loadDocument(item.filePath);
        if (!canonical || !canonical.tracks[0]?.lines?.length) continue;
        loadedMatches.push({
          indexItem: item,
          canonical,
          userProtected: isUserProtectedLibraryCanonical(canonical, item.category),
        });
      } catch {
        // Ignore malformed local file
      }
    }
    return sortLoadedMatches(loadedMatches, preferredLanguage);
  },

  async saveUniqueForTrackLanguage(
    doc: CanonicalLyricsDocument,
    category: 'Downloads' | 'Created' = 'Downloads',
    options: {customFilename?: string | null; existingFilePath?: string | null} = {},
  ): Promise<LocalLyricsFileResult> {
    return withLibraryWrite(() => this.saveVariant(doc, category, options));
  },

  // Caller holds the write queue through the optional raw-source write.
  async saveVariant(
    doc: CanonicalLyricsDocument,
    category: 'Downloads' | 'Created',
    options: {
      customFilename?: string | null;
      existingFilePath?: string | null;
      protectManual?: boolean;
    },
  ): Promise<LocalLyricsFileResult & {preserved?: LibraryTrackMatch}> {
    const {artist, title, album, durationMs} = doc.metadata;
    const lang = getEffectiveDocumentLanguage({
      language: doc.metadata.language,
      plainLyrics: doc.tracks[0]?.lines.map(l => l.text).join('\n'),
    });
    const matches = await this.findAllForTrack(artist, title, album, durationMs, lang);
    const sameLang = matches.filter(m =>
      sameRecording(m.canonical.metadata, doc.metadata) &&
      getLibraryItemEffectiveLanguage(m.indexItem, m.canonical) === lang,
    );
    const protectedMatch = sameLang.find(m => m.userProtected);
    if (options.protectManual && protectedMatch) {
      const {filePath, filename} = protectedMatch.indexItem;
      return {filePath, filename, category: protectedMatch.indexItem.category, preserved: protectedMatch};
    }

    // A stale input path is a hint only. Authorize replacement against the
    // actual recording and language, and never sweep other legacy files.
    const explicit = sameLang.find(m => m.indexItem.filePath === options.existingFilePath);
    const first = sameLang[0];
    // Missing album/duration can match multiple distinct recordings. In
    // that case allocate a fresh name unless the editor supplied a valid path.
    const ambiguous = first && sameLang.some(m => !sameRecording(m.indexItem, first.indexItem));
    const previous = (explicit ?? (ambiguous ? undefined : first))?.indexItem;
    const stem = title.trim().replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').slice(0, 64) || 'Untitled';
    const suffix = lang.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'UND';
    let name = options.customFilename ?? previous?.filename ??
      (matches.length ? stem + '_' + suffix + '.json' : null);
    const reuse = previous && previous.category === category && previous.artist === artist &&
      name === previous.filename;
    if (!reuse) {
      let n = 1;
      while (await this.exists(category, artist, title, name)) {
        name = stem + '_' + suffix + '_' + n++ + '.json';
      }
    }
    const saved = await this.saveDocument(
      {...doc, metadata: {...doc.metadata, language: lang}}, category, name,
    );
    if (previous && previous.filePath !== saved.filePath && await removeIndexedFile(previous.filePath)) {
      lyricsHistoryService.removeDownloadEntry(previous.filePath);
    }
    return saved;
  },

  async findBestForTrack(
    artist: string,
    title: string,
    album?: string,
    durationMs?: number,
    preferredLanguage?: string,
  ): Promise<LibraryTrackMatch | null> {
    const loadedMatches = await this.findAllForTrack(
      artist,
      title,
      album,
      durationMs,
      preferredLanguage,
    );
    return loadedMatches.length > 0
      ? rankLoadedMatches(loadedMatches, preferredLanguage)
      : null;
  },

  async loadDocument(filePath: string): Promise<CanonicalLyricsDocument | null> {
    const item = memoryIndexByPath.get(filePath);
    const pending = item && pendingReads.get(item);
    if (pending) return pending;
    const read = LyrqNative.readLyricsJson(filePath).then(raw => {
      // The file may have been replaced, renamed or deleted during the read.
      if (item && memoryIndexByPath.get(filePath) !== item) return null;
      if (!raw) return null;
      const parsed = parseCanonicalLyricsJson(raw);
      if (item) rememberDocument(filePath, parsed);
      return parsed;
    });
    if (item) pendingReads.set(item, read);
    try {
      return await read;
    } finally {
      if (item) pendingReads.delete(item);
    }
  },

  async deleteDocument(filePath: string): Promise<boolean> {
    return withLibraryWrite(async () => {
      await ensureIndex();
      return removeIndexedFile(filePath);
    });
  },

  async renameDocument(filePath: string, newFilename: string): Promise<LocalLyricsFileResult | null> {
    return withLibraryWrite(async () => {
      await ensureIndex();
      const res = await LyrqNative.renameLyricsJson(filePath, newFilename);
      if (res) {
        const prev = memoryIndexByPath.get(filePath);
        const canonical = memoryCanonicalByPath.get(filePath);
        forgetItem(filePath);
        if (prev) {
          const sourceFilePath = prev.sourceFilePath
            ? res.filePath.replace(/\.json$/i, '.' + prev.sourceFilePath.split('.').pop())
            : null;
          indexItem({...prev, filePath: res.filePath, filename: res.filename, sourceFilePath});
          if (canonical) rememberDocument(res.filePath, canonical);
        }
      }
      return res;
    });
  },
};
