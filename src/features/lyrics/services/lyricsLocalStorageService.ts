import {
  getEffectiveDocumentLanguage,
  normalizeLanguageCode,
} from '@/core/utils/syllabifier';
import {normalizeForMatching} from '@/core/utils/textNormalize';
import {LyrqNative} from '@/native/android/LyrqNative';
import {LocalLyricsFileResult} from '@/native/android/types';
import {CanonicalLyricsDocument, LocalLyricsIndexItem} from '../canonical/canonicalSchema';
import {parseCanonicalLyricsJson} from '../canonical/lyricsJsonParser';
import {validateCanonicalDocument} from '../canonical/lyricsJsonValidator';
import {lyricsHistoryService} from './lyricsHistoryService';
import {
  doesLyricsMatchActiveSession,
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
  const canonical = memoryCanonicalByPath.get(item.filePath);
  if (canonical?.metadata.userSelected || canonical?.sync.timingSource === 'manually_verified') {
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

function deduplicateLibraryIndex(items: LocalLyricsIndexItem[]): {
  kept: LocalLyricsIndexItem[];
  removed: LocalLyricsIndexItem[];
} {
  const exportsOnly: LocalLyricsIndexItem[] = [];
  const libraryItems: LocalLyricsIndexItem[] = [];
  for (const item of items) {
    if (item.category === 'Exports') exportsOnly.push(item);
    else libraryItems.push(item);
  }
  if (libraryItems.length <= 1) {
    return {kept: items, removed: []};
  }

  const sorted = [...libraryItems].sort(compareIndexItemsForDedup);
  const keptLibrary: LocalLyricsIndexItem[] = [];
  const removed: LocalLyricsIndexItem[] = [];
  const keptByLang = new Map<string, LocalLyricsIndexItem[]>();

  for (const item of sorted) {
    const lang = getLibraryItemEffectiveLanguage(item);
    const sameLangKeepers = keptByLang.get(lang) ?? [];
    const duplicateOf = sameLangKeepers.find(
      keeper =>
        itemMatchesTrack(keeper, item.artist, item.title, item.album) ||
        itemMatchesTrack(item, keeper.artist, keeper.title, keeper.album),
    );
    if (duplicateOf) {
      removed.push(item);
    } else {
      keptLibrary.push(item);
      keptByLang.set(lang, [...sameLangKeepers, item]);
    }
  }

  return {
    kept: [...keptLibrary, ...exportsOnly],
    removed,
  };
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

function itemMatchesTrack(
  item: LocalLyricsIndexItem,
  artist: string,
  title: string,
  album?: string,
  durationMs?: number,
): boolean {
  if (item.category === 'Exports') return false;
  const normArtist = normalizeForMatching(artist);
  const normTitle = normalizeForMatching(title);
  if (
    normalizeForMatching(item.title) === normTitle &&
    normalizeForMatching(item.artist) === normArtist
  ) {
    return true;
  }
  return doesLyricsMatchActiveSession(
    {title, artist, album, durationMs},
    item.title,
    item.artist,
    item.album,
  );
}

export const lyricsLocalStorageService = {
  async warmCache(): Promise<void> {
    const items = await this.listAll().catch(() => []);
    for (const item of items) {
      if (item.category === 'Exports') continue;
      if (!memoryCanonicalByPath.has(item.filePath)) {
        await this.loadDocument(item.filePath).catch(() => null);
      }
    }
  },

  findAllCachedForTrackSync(
    artist: string,
    title: string,
    album?: string,
    durationMs?: number,
    preferredLanguage?: string,
    trackContext?: TrackMatchContext | null,
  ): LibraryTrackMatch[] {
    if (memoryIndexByPath.size === 0 || memoryCanonicalByPath.size === 0) return [];
    const matches: LibraryTrackMatch[] = [];
    for (const item of memoryIndexByPath.values()) {
      const directMatch = itemMatchesTrack(item, artist, title, album, durationMs);
      const contextMatch =
        !directMatch &&
        Boolean(trackContext?.title?.trim() && trackContext?.artist?.trim()) &&
        itemMatchesTrack(
          item,
          trackContext!.artist!,
          trackContext!.title!,
          trackContext?.album ?? undefined,
          trackContext?.durationMs ?? undefined,
        );
      if (!directMatch && !contextMatch) continue;
      const canonical = memoryCanonicalByPath.get(item.filePath);
      if (!canonical || !canonical.tracks[0]?.lines?.length) continue;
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
    trackContext?: TrackMatchContext | null,
  ): LibraryTrackMatch | null {
    const all = this.findAllCachedForTrackSync(
      artist,
      title,
      album,
      durationMs,
      preferredLanguage,
      trackContext,
    );
    return all.length > 0 ? all[0]! : null;
  },

  async saveDocument(
    doc: CanonicalLyricsDocument,
    category: 'Downloads' | 'Created' | 'Exports' = 'Downloads',
    customFilename: string | null = null,
  ): Promise<LocalLyricsFileResult> {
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
    memoryCanonicalByPath.set(res.filePath, toSave);
    memoryIndexByPath.set(res.filePath, {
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
    return res;
  },

  async saveSourceFile(
    category: 'Downloads' | 'Created' | 'Exports',
    artist: string,
    title: string,
    sourceFilename: string,
    rawContent: string,
  ): Promise<LocalLyricsFileResult> {
    return LyrqNative.saveSourceFile(
      category,
      artist,
      title,
      sourceFilename,
      rawContent,
    );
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
    const items = await LyrqNative.listLocalLyrics();
    const mapped = items.map(it => ({
      ...it,
      syncStatus: it.syncStatus as LocalLyricsIndexItem['syncStatus'],
    }));
    const {kept, removed} = deduplicateLibraryIndex(mapped);

    for (const dup of removed) {
      memoryIndexByPath.delete(dup.filePath);
      memoryCanonicalByPath.delete(dup.filePath);
      await LyrqNative.deleteLyricsJson(dup.filePath).catch(() => false);
      lyricsHistoryService.removeDownloadEntry(dup.filePath);
    }

    const validPaths = new Set(kept.map(i => i.filePath));
    for (const k of memoryIndexByPath.keys()) {
      if (!validPaths.has(k)) {
        memoryIndexByPath.delete(k);
        memoryCanonicalByPath.delete(k);
      }
    }
    for (const it of kept) {
      memoryIndexByPath.set(it.filePath, it);
    }
    return kept;
  },

  async findAllForTrack(
    artist: string,
    title: string,
    album?: string,
    durationMs?: number,
    preferredLanguage?: string,
    trackContext?: TrackMatchContext | null,
  ): Promise<LibraryTrackMatch[]> {
    const all = await this.listAll().catch(() => []);
    if (all.length === 0) return [];

    const candidates = all.filter(item => {
      if (itemMatchesTrack(item, artist, title, album, durationMs)) return true;
      if (trackContext?.title?.trim() && trackContext?.artist?.trim()) {
        return itemMatchesTrack(
          item,
          trackContext.artist,
          trackContext.title,
          trackContext.album ?? undefined,
          trackContext.durationMs ?? undefined,
        );
      }
      return false;
    });
    if (candidates.length === 0) return [];

    const loadedMatches: LibraryTrackMatch[] = [];
    for (const item of candidates) {
      try {
        const canonical = await this.loadDocument(item.filePath);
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

  async deleteReplacedPaths(paths: string[], keepFilePath: string): Promise<void> {
    const seen = new Set<string>();
    for (const oldPath of paths) {
      if (!oldPath || oldPath === keepFilePath || seen.has(oldPath)) continue;
      seen.add(oldPath);
      await this.deleteDocument(oldPath).catch(() => false);
      lyricsHistoryService.removeDownloadEntry(oldPath);
    }
  },

  async saveUniqueForTrackLanguage(
    doc: CanonicalLyricsDocument,
    category: 'Downloads' | 'Created' = 'Downloads',
    options: {
      customFilename?: string | null;
      existingFilePath?: string | null;
      trackContext?: TrackMatchContext | null;
    } = {},
  ): Promise<LocalLyricsFileResult> {
    const plainLyrics = doc.tracks[0]?.lines.map(l => l.text).join('\n');
    const lang = getEffectiveDocumentLanguage({
      language: doc.metadata.language,
      plainLyrics,
    });
    const normalizedDoc: CanonicalLyricsDocument = {
      ...doc,
      metadata: {
        ...doc.metadata,
        language: lang,
      },
    };
    const existingMatches = await this.findAllForTrack(
      normalizedDoc.metadata.artist,
      normalizedDoc.metadata.title,
      normalizedDoc.metadata.album,
      normalizedDoc.metadata.durationMs,
      lang,
      options.trackContext,
    ).catch(() => []);
    const sameLangMatches = existingMatches.filter(
      m => getLibraryItemEffectiveLanguage(m.indexItem, m.canonical) === lang,
    );

    let customFilename =
      options.customFilename ??
      (options.existingFilePath
        ? options.existingFilePath.split(/[\\/]/).pop() ?? null
        : null);
    if (!customFilename) {
      if (sameLangMatches.length > 0) {
        customFilename = sameLangMatches[0]!.indexItem.filename;
      } else if (existingMatches.length > 0) {
        const cleanStem =
          normalizedDoc.metadata.title
            .trim()
            .replace(/[\\/:*?"<>|]/g, '_')
            .replace(/\s+/g, ' ')
            .slice(0, 64) || 'Untitled';
        customFilename = `${cleanStem}_${lang.toUpperCase()}.json`;
      }
    }

    const saved = await this.saveDocument(normalizedDoc, category, customFilename);
    await this.deleteReplacedPaths(
      [
        ...sameLangMatches.map(m => m.indexItem.filePath),
        ...(options.existingFilePath ? [options.existingFilePath] : []),
      ],
      saved.filePath,
    );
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
    const raw = await LyrqNative.readLyricsJson(filePath);
    if (!raw) return null;
    const parsed = parseCanonicalLyricsJson(raw);
    memoryCanonicalByPath.set(filePath, parsed);
    return parsed;
  },

  async deleteDocument(filePath: string): Promise<boolean> {
    memoryIndexByPath.delete(filePath);
    memoryCanonicalByPath.delete(filePath);
    return LyrqNative.deleteLyricsJson(filePath);
  },

  async renameDocument(filePath: string, newFilename: string): Promise<LocalLyricsFileResult | null> {
    const res = await LyrqNative.renameLyricsJson(filePath, newFilename);
    if (res) {
      const prevIdx = memoryIndexByPath.get(filePath);
      const prevCan = memoryCanonicalByPath.get(filePath);
      memoryIndexByPath.delete(filePath);
      memoryCanonicalByPath.delete(filePath);
      if (prevIdx) {
        memoryIndexByPath.set(res.filePath, {
          ...prevIdx,
          filePath: res.filePath,
          filename: res.filename,
        });
      }
      if (prevCan) memoryCanonicalByPath.set(res.filePath, prevCan);
    }
    return res;
  },
};
