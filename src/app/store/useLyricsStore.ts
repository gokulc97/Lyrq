import {nativeLyricsLines} from '@/features/lyrics/synchronization/nativeLyricsLines';
import {LyricsDisplayMode} from '@/core/types';
import {
  getEffectiveDocumentLanguage,
  normalizeLanguageCode,
} from '@/core/utils/syllabifier';
import {CanonicalLyricsDocument} from '@/features/lyrics/canonical/canonicalSchema';
import {
  fromCanonicalToLyricsDocument,
  fromLyricsDocumentToCanonical,
} from '@/features/lyrics/canonical/lyricsJsonParser';
import {
  applyAutoPhonemeEnrichment,
  lyricsDiscoveryEngine,
  resolveEffectiveDisplayMode,
} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {lyricsCacheRepository} from '@/database/repositories/LyricsCacheRepository';
import {ActiveSyncState, LyricsDocument} from '@/features/lyrics/models/lyrics';
import {lyricsDownloadService} from '@/features/lyrics/services/lyricsDownloadService';
import {
  LibraryTrackMatch,
  lyricsLocalStorageService,
} from '@/features/lyrics/services/lyricsLocalStorageService';
import {isStrictlyBetterLyrics} from '@/features/lyrics/services/trackSessionMatcher';
import {resolveLyricsHierarchyForDisplay} from '@/features/lyrics/synchronization/lyricsHierarchyResolver';
import {playbackPositionMs} from '@/features/lyrics/synchronization/lyricsPlaybackSynchronizer';
import {computeSyncState} from '@/features/lyrics/synchronization/syncEngine';
import {fisheyeCues} from '@/features/lyrics/synchronization/orbitCues';
import {LyrqNative} from '@/native/android/LyrqNative';
import {create} from 'zustand';
import {capturePlayback, useMusicStore} from './useMusicStore';
import {useSettingsStore} from './useSettingsStore';

export type LyricsSearchStatus =
  | 'idle'
  | 'detecting'
  | 'searching'
  | 'synchronizing'
  | 'ready'
  | 'unavailable';

interface LyricsStore {
  document: LyricsDocument | null;
  canonicalDocument: CanonicalLyricsDocument | null;
  documentsByLanguage: Record<string, LyricsDocument>;
  canonicalByLanguage: Record<string, CanonicalLyricsDocument>;
  libraryFilePathsByLanguage: Record<string, string>;
  activeLanguage: string | null;
  manualLanguage: string | null;
  isLoading: boolean;
  searchStatus: LyricsSearchStatus;
  candidatesChecked: number;
  fromCache: boolean;
  libraryFilePath: string | null;
  error: string | null;
  syncState: ActiveSyncState;
  lastPositionMs: number;
  lastTrackSignature: string | null;
  fetchForTrack: (params: {
    title: string;
    artist: string;
    album?: string;
    durationMs?: number;
    bypassCache?: boolean;
  }) => Promise<void>;
  updatePosition: (positionMs: number, mode?: LyricsDisplayMode) => void;
  recomputeForMode: (mode: LyricsDisplayMode, overridePositionMs?: number) => void;
  switchActiveLanguage: (languageCode: string) => void;
  applyResetTrackLanguages: (params: {
    docsByLang: Record<string, LyricsDocument>;
    canonicalByLang: Record<string, CanonicalLyricsDocument>;
    pathsByLang: Record<string, string>;
  }) => void;
  setReplacedTrackDocument: (
    doc: LyricsDocument,
    canonical: CanonicalLyricsDocument,
    filePath: string | null,
  ) => void;
  syncReplacedLibraryVariant: (
    doc: LyricsDocument,
    canonical: CanonicalLyricsDocument,
    filePath: string | null,
  ) => void;
  setDocument: (doc: LyricsDocument | null, mode?: LyricsDisplayMode) => void;
  applyEditedCanonical: (canonical: CanonicalLyricsDocument) => void;
  clear: () => void;
}

const EMPTY_SYNC: ActiveSyncState = {
  lineIndex: -1,
  wordIndex: -1,
  syllableIndex: -1,
  phonemeIndex: -1,
  lineProgress: 0,
  wordProgress: 0,
  syllableProgress: 0,
  phonemeProgress: 0,
};

let activeAbortController: AbortController | null = null;
let backgroundAbortController: AbortController | null = null;
const BACKGROUND_UPGRADE_COOLDOWN_MS = 90_000;
const backgroundCheckedAt = new Map<string, number>();

// Parsing, file I/O and native payload preparation may span several playback ticks.
// Sample at publication time so the first frame uses the current cue on every path.
function syncAtPublication(resolvedDoc: LyricsDocument | null, fallbackMs: number) {
  const session = useMusicStore.getState().session;
  const lastPositionMs = session
    ? playbackPositionMs(session) + useSettingsStore.getState().lyricsSyncOffsetMs
    : fallbackMs;
  return {lastPositionMs, syncState: computeSyncState(resolvedDoc, lastPositionMs)};
}

function pushNativeLyricsPayload(doc: LyricsDocument | null): void {
  if (!doc) {
    LyrqNative.setActiveLyricsPayload(null).catch(() => {});
    return;
  }
  const payload = {
    id: doc.id,
    title: doc.title,
    durationMs: doc.durationMs,
    isInstrumental: Boolean(doc.isInstrumental),
    artist: doc.artist,
    album: doc.album ?? '',
    provider: doc.provider,
    syncLevel: doc.syncLevel,
    language: doc.language,
    // One word track for Orbit and Fisheye, even when styles change mid-song.
    orbitWords: fisheyeCues(doc, 'word'),
    lines: nativeLyricsLines(doc),
  };
  LyrqNative.setActiveLyricsPayload(JSON.stringify(payload)).catch(() => {});
}

interface HydratedLibraryMaps {
  docsByLang: Record<string, LyricsDocument>;
  canonicalByLang: Record<string, CanonicalLyricsDocument>;
  pathsByLang: Record<string, string>;
  protectedByLang: Record<string, boolean>;
  primaryLang: string;
}

function hydrateLibraryMatches(
  matches: LibraryTrackMatch[],
  autoConvertToPhoneme: boolean,
  preferredLanguage?: string,
): HydratedLibraryMaps | null {
  if (!matches.length) return null;
  const docsByLang: Record<string, LyricsDocument> = {};
  const canonicalByLang: Record<string, CanonicalLyricsDocument> = {};
  const pathsByLang: Record<string, string> = {};
  const protectedByLang: Record<string, boolean> = {};

  for (const m of matches) {
    const baseDoc = fromCanonicalToLyricsDocument(m.canonical);
    const enrichedDoc = autoConvertToPhoneme
      ? applyAutoPhonemeEnrichment(baseDoc)
      : baseDoc;
    const lang = getEffectiveDocumentLanguage(enrichedDoc);
    if (!docsByLang[lang]) {
      docsByLang[lang] = enrichedDoc;
      canonicalByLang[lang] = m.canonical;
      pathsByLang[lang] = m.indexItem.filePath;
      protectedByLang[lang] = m.userProtected;
    }
  }

  const langs = Object.keys(docsByLang);
  if (!langs.length) return null;
  const pref = preferredLanguage ? normalizeLanguageCode(preferredLanguage) : '';
  const primaryLang = pref && docsByLang[pref] ? pref : langs[0]!;
  return {docsByLang, canonicalByLang, pathsByLang, protectedByLang, primaryLang};
}

export const useLyricsStore = create<LyricsStore>((set, get) => ({
  document: null,
  canonicalDocument: null,
  documentsByLanguage: {},
  canonicalByLanguage: {},
  libraryFilePathsByLanguage: {},
  activeLanguage: null,
  manualLanguage: null,
  isLoading: false,
  searchStatus: 'idle',
  candidatesChecked: 0,
  fromCache: false,
  libraryFilePath: null,
  error: null,
  syncState: EMPTY_SYNC,
  lastPositionMs: 0,
  lastTrackSignature: null,

  fetchForTrack: async ({title, artist, album, durationMs, bypassCache}) => {
    const sig = JSON.stringify([artist.trim().toLowerCase(), title.trim().toLowerCase(), album?.trim().toLowerCase()]);
    if (!bypassCache && sig === get().lastTrackSignature && get().document) {
      return;
    }

    activeAbortController?.abort();
    backgroundAbortController?.abort();
    const request = new AbortController();
    activeAbortController = request;
    const playbackCurrent = capturePlayback();
    const stale = (signal: AbortSignal) =>
      signal.aborted || !playbackCurrent() || get().lastTrackSignature !== sig;

    const isTrackChange = sig !== get().lastTrackSignature;
    if (isTrackChange) pushNativeLyricsPayload(null);
    set({
      isLoading: true,
      searchStatus: 'searching',
      error: null,
      lastTrackSignature: sig,
      ...(isTrackChange
        ? {
            document: null,
            canonicalDocument: null,
            documentsByLanguage: {},
            canonicalByLanguage: {},
            libraryFilePathsByLanguage: {},
            activeLanguage: null,
            manualLanguage: null,
            libraryFilePath: null,
            syncState: EMPTY_SYNC,
            fromCache: false,
            candidatesChecked: 0,
          }
        : {}),
    });

    const settings = useSettingsStore.getState();

    // Runs online discovery in the background when Library matches exist:
    // upgrades existing AUTO entries if strictly better sync arrives AND saves newly discovered languages.
    const startBackgroundUpgradeCheck = (initialLib: HydratedLibraryMaps | null) => {
      const lastChecked = backgroundCheckedAt.get(sig) ?? 0;
      if (!bypassCache && Date.now() - lastChecked < BACKGROUND_UPGRADE_COOLDOWN_MS) {
        return;
      }
      backgroundCheckedAt.set(sig, Date.now());
      const bgController = new AbortController();
      backgroundAbortController = bgController;
      const latestBefore = useSettingsStore.getState();

      lyricsDiscoveryEngine
        .discover(
          {title, artist, album, durationMs},
          {
            bypassCache: true,
            signal: bgController.signal,
            autoSelectBestSync: latestBefore.autoSelectBestSync,
            preferredSyncMode: latestBefore.preferredSyncMode,
            preferredLanguage: latestBefore.defaultLyricsLanguage,
            autoConvertToPhoneme: latestBefore.autoConvertToPhoneme,
          },
        )
        .then(async onlineResult => {
          if (stale(bgController.signal) || !onlineResult.document) return;
          const onlineByLang =
            onlineResult.documentsByLanguage &&
            Object.keys(onlineResult.documentsByLanguage).length > 0
              ? onlineResult.documentsByLanguage
              : {[getEffectiveDocumentLanguage(onlineResult.document)]: onlineResult.document};

          const curDocs = {...get().documentsByLanguage};
          const curCanon = {...get().canonicalByLanguage};
          const curPaths = {...get().libraryFilePathsByLanguage};
          let changed = false;

          for (const [lang, onlineDoc] of Object.entries(onlineByLang)) {
            const existingDoc = initialLib?.docsByLang[lang] ?? curDocs[lang];
            const existingPath = initialLib?.pathsByLang[lang] ?? curPaths[lang] ?? null;
            const isProtected = initialLib?.protectedByLang[lang] ?? false;

            if (existingDoc) {
              if (isProtected || !isStrictlyBetterLyrics(onlineDoc, existingDoc)) {
                continue;
              }
            }

            const saved = await lyricsDownloadService
              .downloadProviderDocument(onlineDoc, {
                autoDownloaded: true,
                existingFilePath: existingPath,
                trackContext: {title, artist, album, durationMs},
              })
              .catch(() => null);
            if (stale(bgController.signal)) return;
            if (saved?.preserved) continue;
            lyricsCacheRepository.save(onlineDoc);
            curDocs[lang] = onlineDoc;
            curCanon[lang] =
              saved?.canonical ??
              onlineDoc.canonicalSource ??
              fromLyricsDocumentToCanonical(onlineDoc, 'downloaded');
            if (saved?.filePath) {
              curPaths[lang] = saved.filePath;
            }
            changed = true;
          }

          if (!changed || stale(bgController.signal)) return;

          const latestSettings = useSettingsStore.getState();
          // The user can switch language while any of the saves above is pending.
          const {activeLanguage: curActiveLang, manualLanguage} = get();
          const prefLang = normalizeLanguageCode(latestSettings.defaultLyricsLanguage);
          const nextActiveLang =
            curActiveLang && curDocs[curActiveLang]
              ? curActiveLang
              : prefLang && curDocs[prefLang]
              ? prefLang
              : Object.keys(curDocs)[0]!;
          const activeDoc = curDocs[nextActiveLang] ?? onlineResult.document;
          const nextMode = manualLanguage
            ? latestSettings.lyricsDisplayMode
            : resolveEffectiveDisplayMode(activeDoc, latestSettings.preferredSyncMode);
          if (!manualLanguage && latestSettings.preferredSyncMode === 'auto_best') {
            latestSettings.updateSettings({lyricsDisplayMode: nextMode});
          }
          const {resolvedDoc} = resolveLyricsHierarchyForDisplay(activeDoc, nextMode);
          pushNativeLyricsPayload(activeDoc);
          set({
            document: activeDoc,
            canonicalDocument: curCanon[nextActiveLang] ?? null,
            documentsByLanguage: curDocs,
            canonicalByLanguage: curCanon,
            libraryFilePathsByLanguage: curPaths,
            activeLanguage: nextActiveLang,
            libraryFilePath: curPaths[nextActiveLang] ?? null,
            fromCache: false,
            candidatesChecked: onlineResult.candidatesChecked,
            searchStatus: activeDoc.syncLevel === 'plain' ? 'ready' : 'synchronizing',
            ...syncAtPublication(resolvedDoc, get().lastPositionMs),
          });
        })
        .catch(() => {
          // Offline or provider failure keeps existing Library lyrics playing cleanly.
        });
    };

    try {
      // 1. Zero-latency Offline Library check across ALL languages saved for this track
      const cachedLibMatches = !bypassCache
        ? lyricsLocalStorageService.findAllCachedForTrackSync(
            artist,
            title,
            album,
            durationMs,
            settings.defaultLyricsLanguage,
          )
        : [];
      const cachedHydrated = hydrateLibraryMatches(
        cachedLibMatches,
        settings.autoConvertToPhoneme,
        settings.defaultLyricsLanguage,
      );

      if (cachedHydrated) {
        const latest = useSettingsStore.getState();
        const activeDoc = cachedHydrated.docsByLang[cachedHydrated.primaryLang]!;
        const effectiveMode = resolveEffectiveDisplayMode(
          activeDoc,
          latest.preferredSyncMode,
        );
        if (latest.preferredSyncMode === 'auto_best') {
          latest.updateSettings({lyricsDisplayMode: effectiveMode});
        }
        const {resolvedDoc} = resolveLyricsHierarchyForDisplay(activeDoc, effectiveMode);
        pushNativeLyricsPayload(activeDoc);
        set({
          document: activeDoc,
          canonicalDocument: cachedHydrated.canonicalByLang[cachedHydrated.primaryLang] ?? null,
          documentsByLanguage: cachedHydrated.docsByLang,
          canonicalByLanguage: cachedHydrated.canonicalByLang,
          libraryFilePathsByLanguage: cachedHydrated.pathsByLang,
          activeLanguage: cachedHydrated.primaryLang,
          libraryFilePath: cachedHydrated.pathsByLang[cachedHydrated.primaryLang] ?? null,
          fromCache: true,
          candidatesChecked: 0,
          isLoading: false,
          searchStatus: activeDoc.syncLevel === 'plain' ? 'ready' : 'synchronizing',
          error: null,
          ...syncAtPublication(resolvedDoc, get().lastPositionMs),
        });

        const hasUnprotected = Object.values(cachedHydrated.protectedByLang).some(p => !p);
        if (hasUnprotected) {
          startBackgroundUpgradeCheck(cachedHydrated);
        }
        return;
      }

      // 2. Concurrent provider discovery + cold-disk multi-language Library check
      const diskLibRef: {current: HydratedLibraryMaps | null} = {current: null};
      const diskCheckPromise = !bypassCache
        ? lyricsLocalStorageService
            .findAllForTrack(artist, title, album, durationMs, settings.defaultLyricsLanguage)
            .then(matches => {
              const hydrated = hydrateLibraryMatches(
                matches,
                useSettingsStore.getState().autoConvertToPhoneme,
                useSettingsStore.getState().defaultLyricsLanguage,
              );
              if (!hydrated || stale(request.signal)) return;
              diskLibRef.current = hydrated;
              if (get().manualLanguage) return;
              const activeDoc = hydrated.docsByLang[hydrated.primaryLang]!;
              const latest = useSettingsStore.getState();
              const mode = resolveEffectiveDisplayMode(activeDoc, latest.preferredSyncMode);
              if (latest.preferredSyncMode === 'auto_best') {
                latest.updateSettings({lyricsDisplayMode: mode});
              }
              const {resolvedDoc} = resolveLyricsHierarchyForDisplay(activeDoc, mode);
              pushNativeLyricsPayload(activeDoc);
              set({
                document: activeDoc,
                canonicalDocument: hydrated.canonicalByLang[hydrated.primaryLang] ?? null,
                documentsByLanguage: hydrated.docsByLang,
                canonicalByLanguage: hydrated.canonicalByLang,
                libraryFilePathsByLanguage: hydrated.pathsByLang,
                activeLanguage: hydrated.primaryLang,
                libraryFilePath: hydrated.pathsByLang[hydrated.primaryLang] ?? null,
                fromCache: true,
                isLoading: false,
                searchStatus: activeDoc.syncLevel === 'plain' ? 'ready' : 'synchronizing',
                error: null,
                ...syncAtPublication(resolvedDoc, get().lastPositionMs),
              });
            })
            .catch(() => {})
        : Promise.resolve();

      const result = await lyricsDiscoveryEngine.discover(
        {title, artist, album, durationMs},
        {
          bypassCache,
          signal: request.signal,
          onProgress: doc => {
            if (stale(request.signal) || get().manualLanguage) return;
            const diskEntry = diskLibRef.current;
            const docLang = getEffectiveDocumentLanguage(doc);
            if (diskEntry) {
              const existingDoc = diskEntry.docsByLang[docLang];
              const isProt = diskEntry.protectedByLang[docLang];
              if (isProt || (existingDoc && !isStrictlyBetterLyrics(doc, existingDoc))) {
                return;
              }
              if (existingDoc && docLang !== diskEntry.primaryLang) {
                return;
              }
            }
            const mode = useSettingsStore.getState().lyricsDisplayMode;
            const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, mode);
            pushNativeLyricsPayload(doc);
            set({
              document: doc,
              activeLanguage: docLang,
              isLoading: false,
              ...syncAtPublication(resolvedDoc, get().lastPositionMs),
            });
          },
          autoSelectBestSync: settings.autoSelectBestSync,
          preferredSyncMode: settings.preferredSyncMode,
          preferredLanguage: settings.defaultLyricsLanguage,
          autoConvertToPhoneme: settings.autoConvertToPhoneme,
        },
      );
      await diskCheckPromise;
      if (stale(request.signal)) return;

      const diskEntry = diskLibRef.current;
      const onlineByLang =
        result.documentsByLanguage && Object.keys(result.documentsByLanguage).length > 0
          ? result.documentsByLanguage
          : result.document
          ? {[getEffectiveDocumentLanguage(result.document)]: result.document}
          : {};

      const mergedDocs: Record<string, LyricsDocument> = {...(diskEntry?.docsByLang ?? {})};
      const mergedCanon: Record<string, CanonicalLyricsDocument> = {
        ...(diskEntry?.canonicalByLang ?? {}),
      };
      const mergedPaths: Record<string, string> = {...(diskEntry?.pathsByLang ?? {})};

      // Save EVERY discovered language's best-synced document automatically (respecting protected entries)
      for (const [lang, onlineDoc] of Object.entries(onlineByLang)) {
        if (!onlineDoc || onlineDoc.lines.length === 0) continue;
        const existingDoc = diskEntry?.docsByLang[lang];
        const existingPath = diskEntry?.pathsByLang[lang];
        const isProtected = diskEntry?.protectedByLang[lang] ?? false;

        if (existingDoc && (isProtected || !isStrictlyBetterLyrics(onlineDoc, existingDoc))) {
          continue;
        }

        const bundled = await lyricsDownloadService
          .downloadProviderDocument(onlineDoc, {
            autoDownloaded: true,
            existingFilePath: existingPath,
            trackContext: {title, artist, album, durationMs},
          })
          .catch(() => null);
        if (stale(request.signal)) return;

        mergedDocs[lang] = bundled?.preserved
          ? fromCanonicalToLyricsDocument(bundled.canonical)
          : onlineDoc;
        mergedCanon[lang] =
          bundled?.canonical ??
          onlineDoc.canonicalSource ??
          fromLyricsDocumentToCanonical(onlineDoc, 'downloaded');
        if (bundled?.filePath) {
          mergedPaths[lang] = bundled.filePath;
        }
      }

      if (stale(request.signal)) return;

      const latest = useSettingsStore.getState();
      const prefLang = normalizeLanguageCode(latest.defaultLyricsLanguage);
      const {manualLanguage, documentsByLanguage, canonicalByLanguage, libraryFilePathsByLanguage} = get();
      if (manualLanguage && !mergedDocs[manualLanguage] && documentsByLanguage[manualLanguage]) {
        mergedDocs[manualLanguage] = documentsByLanguage[manualLanguage]!;
        if (canonicalByLanguage[manualLanguage]) mergedCanon[manualLanguage] = canonicalByLanguage[manualLanguage]!;
        if (libraryFilePathsByLanguage[manualLanguage]) mergedPaths[manualLanguage] = libraryFilePathsByLanguage[manualLanguage]!;
      }
      const finalLangs = Object.keys(mergedDocs);

      if (finalLangs.length === 0) {
        set({
          document: null,
          canonicalDocument: null,
          documentsByLanguage: {},
          canonicalByLanguage: {},
          libraryFilePathsByLanguage: {},
          activeLanguage: null,
          manualLanguage: null,
          libraryFilePath: null,
          fromCache: false,
          candidatesChecked: result.candidatesChecked,
          isLoading: false,
          searchStatus: 'unavailable',
          error: 'Lyrics unavailable for this track',
          syncState: EMPTY_SYNC,
        });
        return;
      }

      const activeLang =
        (manualLanguage && mergedDocs[manualLanguage] ? manualLanguage : null) ??
        (diskEntry && diskEntry.primaryLang && mergedDocs[diskEntry.primaryLang]
          ? diskEntry.primaryLang
          : null) ??
        (prefLang && prefLang !== 'und' && mergedDocs[prefLang] ? prefLang : null) ??
        (result.document
          ? getEffectiveDocumentLanguage(result.document)
          : finalLangs[0]!) ??
        finalLangs[0]!;

      const activeDoc = mergedDocs[activeLang] ?? result.document ?? Object.values(mergedDocs)[0]!;
      const activeCanon =
        mergedCanon[activeLang] ??
        activeDoc.canonicalSource ??
        fromLyricsDocumentToCanonical(activeDoc, 'downloaded');
      const activePath = mergedPaths[activeLang] ?? null;

      // If Library already matched and nothing improved active doc, still run background check when appropriate
      const activeWasPreservedFromDisk = Boolean(
        diskEntry?.docsByLang[activeLang] &&
          diskEntry.docsByLang[activeLang] === activeDoc,
      );

      const effectiveMode = manualLanguage
        ? latest.lyricsDisplayMode
        : resolveEffectiveDisplayMode(activeDoc, latest.preferredSyncMode);
      if (!manualLanguage && latest.preferredSyncMode === 'auto_best') {
        latest.updateSettings({lyricsDisplayMode: effectiveMode});
      }

      const {resolvedDoc} = resolveLyricsHierarchyForDisplay(activeDoc, effectiveMode);
      pushNativeLyricsPayload(activeDoc);

      set({
        document: activeDoc,
        canonicalDocument: activeCanon,
        documentsByLanguage: mergedDocs,
        canonicalByLanguage: mergedCanon,
        libraryFilePathsByLanguage: mergedPaths,
        activeLanguage: activeLang,
        libraryFilePath: activePath,
        fromCache: activeWasPreservedFromDisk ? true : result.fromCache,
        candidatesChecked: result.candidatesChecked,
        isLoading: false,
        searchStatus: activeDoc.syncLevel === 'plain' ? 'ready' : 'synchronizing',
        error: null,
        ...syncAtPublication(resolvedDoc, get().lastPositionMs),
      });

      if (activeWasPreservedFromDisk || result.fromCache) {
        const hasUnprotected = diskEntry
          ? Object.values(diskEntry.protectedByLang).some(p => !p)
          : true;
        if (hasUnprotected) {
          startBackgroundUpgradeCheck(diskEntry);
        }
      }
    } catch (e) {
      if (stale(request.signal) || (e as {name?: string})?.name === 'AbortError') return;
      set({
        isLoading: false,
        searchStatus: 'unavailable',
        error: 'Lyrics unavailable',
      });
    }
  },

  updatePosition: (positionMs, mode) => {
    const doc = get().document;
    const effectiveMode = mode ?? useSettingsStore.getState().lyricsDisplayMode ?? 'word';
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, effectiveMode);
    const next = computeSyncState(resolvedDoc, positionMs);
    set({syncState: next, lastPositionMs: positionMs});
  },

  recomputeForMode: (mode, overridePositionMs) => {
    const doc = get().document;
    const pos = overridePositionMs ?? get().lastPositionMs;
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, mode);
    const next = computeSyncState(resolvedDoc, pos);
    set({syncState: next, lastPositionMs: pos});
  },

  switchActiveLanguage: languageCode => {
    const normalized = normalizeLanguageCode(languageCode);
    const state = get();
    const targetDoc = state.documentsByLanguage[normalized];
    if (!targetDoc) return;

    // Preserve the user's currently selected displayMode (e.g., W / L / S) so switching
    // from Word-synced EN to Line-only TA cleanly turns W yellow rather than altering mode.
    const currentDisplayMode = useSettingsStore.getState().lyricsDisplayMode ?? 'word';
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(targetDoc, currentDisplayMode);
    const canonical =
      state.canonicalByLanguage[normalized] ??
      targetDoc.canonicalSource ??
      fromLyricsDocumentToCanonical(targetDoc, 'downloaded');
    const filePath = state.libraryFilePathsByLanguage[normalized] ?? null;

    pushNativeLyricsPayload(targetDoc);
    set({
      document: targetDoc,
      canonicalDocument: canonical,
      activeLanguage: normalized,
      manualLanguage: normalized,
      libraryFilePath: filePath,
      ...syncAtPublication(resolvedDoc, get().lastPositionMs),
      searchStatus: targetDoc.syncLevel === 'plain' ? 'ready' : 'synchronizing',
      error: null,
    });
  },

  applyResetTrackLanguages: ({docsByLang, canonicalByLang, pathsByLang}) => {
    activeAbortController?.abort();
    backgroundAbortController?.abort();
    const langs = Object.keys(docsByLang);
    if (langs.length === 0) return;
    // A reset can only replace languages returned by the providers.
    docsByLang = {...get().documentsByLanguage, ...docsByLang};
    canonicalByLang = {...get().canonicalByLanguage, ...canonicalByLang};
    pathsByLang = {...get().libraryFilePathsByLanguage, ...pathsByLang};

    const settings = useSettingsStore.getState();
    const pref = normalizeLanguageCode(settings.defaultLyricsLanguage);
    const curActive = get().activeLanguage;
    const nextLang =
      (get().manualLanguage && curActive && docsByLang[curActive] ? curActive : null) ??
      (pref && pref !== 'und' && docsByLang[pref] ? pref : null) ??
      (curActive && docsByLang[curActive] ? curActive : null) ??
      langs[0]!;
    const activeDoc = docsByLang[nextLang]!;
    const effectiveMode = resolveEffectiveDisplayMode(
      activeDoc,
      settings.preferredSyncMode,
    );
    if (settings.preferredSyncMode === 'auto_best') {
      settings.updateSettings({lyricsDisplayMode: effectiveMode});
    }
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(activeDoc, effectiveMode);
    pushNativeLyricsPayload(activeDoc);

    set({
      document: activeDoc,
      canonicalDocument: canonicalByLang[nextLang] ?? null,
      documentsByLanguage: docsByLang,
      canonicalByLanguage: canonicalByLang,
      libraryFilePathsByLanguage: pathsByLang,
      activeLanguage: nextLang,
      libraryFilePath: pathsByLang[nextLang] ?? null,
      isLoading: false,
      fromCache: false,
      searchStatus: activeDoc.syncLevel === 'plain' ? 'ready' : 'synchronizing',
      error: null,
      ...syncAtPublication(resolvedDoc, get().lastPositionMs),
    });
  },

  setReplacedTrackDocument: (doc, canonical, filePath) => {
    activeAbortController?.abort();
    backgroundAbortController?.abort();
    const lang = getEffectiveDocumentLanguage(doc);
    const state = get();
    const settings = useSettingsStore.getState();
    const effectiveMode = resolveEffectiveDisplayMode(doc, settings.preferredSyncMode);
    if (settings.preferredSyncMode === 'auto_best') {
      settings.updateSettings({lyricsDisplayMode: effectiveMode});
    }
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, effectiveMode);
    pushNativeLyricsPayload(doc);

    const nextDocs = {...state.documentsByLanguage, [lang]: doc};
    const nextCanon = {...state.canonicalByLanguage, [lang]: canonical};
    const nextPaths = {...state.libraryFilePathsByLanguage};
    if (filePath) nextPaths[lang] = filePath;

    set({
      document: doc,
      canonicalDocument: canonical,
      documentsByLanguage: nextDocs,
      canonicalByLanguage: nextCanon,
      libraryFilePathsByLanguage: nextPaths,
      activeLanguage: lang,
      manualLanguage: lang,
      libraryFilePath: filePath,
      isLoading: false,
      fromCache: false,
      searchStatus: 'ready',
      error: null,
      ...syncAtPublication(resolvedDoc, get().lastPositionMs),
    });
  },

  syncReplacedLibraryVariant: (doc, canonical, filePath) => {
    activeAbortController?.abort();
    backgroundAbortController?.abort();
    const lang = getEffectiveDocumentLanguage(doc);
    const state = get();
    const nextDocs = {...state.documentsByLanguage, [lang]: doc};
    const nextCanon = {...state.canonicalByLanguage, [lang]: canonical};
    const nextPaths = {...state.libraryFilePathsByLanguage};
    if (filePath) nextPaths[lang] = filePath;

    const shouldActivate = !state.document || state.activeLanguage === lang;
    if (!shouldActivate) {
      set({
        isLoading: false,
        documentsByLanguage: nextDocs,
        canonicalByLanguage: nextCanon,
        libraryFilePathsByLanguage: nextPaths,
      });
      return;
    }

    const settings = useSettingsStore.getState();
    const effectiveMode = resolveEffectiveDisplayMode(doc, settings.preferredSyncMode);
    if (settings.preferredSyncMode === 'auto_best') {
      settings.updateSettings({lyricsDisplayMode: effectiveMode});
    }
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, effectiveMode);
    pushNativeLyricsPayload(doc);

    set({
      document: doc,
      canonicalDocument: canonical,
      documentsByLanguage: nextDocs,
      canonicalByLanguage: nextCanon,
      libraryFilePathsByLanguage: nextPaths,
      activeLanguage: lang,
      libraryFilePath: filePath,
      isLoading: false,
      fromCache: false,
      searchStatus: 'ready',
      error: null,
      ...syncAtPublication(resolvedDoc, get().lastPositionMs),
    });
  },

  setDocument: (doc, mode) => {
    activeAbortController?.abort();
    backgroundAbortController?.abort();
    const settings = useSettingsStore.getState();
    const effectiveMode =
      mode ??
      (doc
        ? resolveEffectiveDisplayMode(doc, settings.preferredSyncMode)
        : settings.lyricsDisplayMode ?? 'word');
    if (doc && !mode && settings.preferredSyncMode === 'auto_best') {
      settings.updateSettings({lyricsDisplayMode: effectiveMode});
    }
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, effectiveMode);
    const canonical = doc
      ? doc.canonicalSource ?? fromLyricsDocumentToCanonical(doc, 'downloaded')
      : null;
    const lang = doc ? getEffectiveDocumentLanguage(doc) : null;
    pushNativeLyricsPayload(doc);

    const curDocs = {...get().documentsByLanguage};
    const curCanon = {...get().canonicalByLanguage};
    if (doc && lang) {
      curDocs[lang] = doc;
      if (canonical) curCanon[lang] = canonical;
    }

    set({
      document: doc,
      isLoading: false,
      canonicalDocument: canonical,
      documentsByLanguage: doc ? curDocs : {},
      canonicalByLanguage: doc ? curCanon : {},
      activeLanguage: lang,
      ...syncAtPublication(resolvedDoc, get().lastPositionMs),
      searchStatus: doc ? 'ready' : 'idle',
      error: null,
    });
  },

  applyEditedCanonical: canonical => {
    activeAbortController?.abort();
    backgroundAbortController?.abort();
    const displayDoc = fromCanonicalToLyricsDocument(canonical);
    const effectiveMode = useSettingsStore.getState().lyricsDisplayMode ?? 'word';
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(displayDoc, effectiveMode);
    const lang = getEffectiveDocumentLanguage(displayDoc);
    const curDocs = {...get().documentsByLanguage, [lang]: displayDoc};
    const curCanon = {...get().canonicalByLanguage, [lang]: canonical};
    pushNativeLyricsPayload(displayDoc);
    set({
      document: displayDoc,
      isLoading: false,
      canonicalDocument: canonical,
      documentsByLanguage: curDocs,
      canonicalByLanguage: curCanon,
      activeLanguage: lang,
      ...syncAtPublication(resolvedDoc, get().lastPositionMs),
      searchStatus: 'ready',
      error: null,
    });
  },

  clear: () => {
    activeAbortController?.abort();
    backgroundAbortController?.abort();
    pushNativeLyricsPayload(null);
    set({
      document: null,
      canonicalDocument: null,
      documentsByLanguage: {},
      canonicalByLanguage: {},
      libraryFilePathsByLanguage: {},
      activeLanguage: null,
      manualLanguage: null,
      libraryFilePath: null,
      isLoading: false,
      searchStatus: 'idle',
      candidatesChecked: 0,
      fromCache: false,
      error: null,
      syncState: EMPTY_SYNC,
      lastPositionMs: 0,
      lastTrackSignature: null,
    });
  },
}));
