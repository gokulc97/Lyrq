import {buildChatConversation} from '@/features/lyrics/components/chatConversationModel';
import {LyricsDisplayMode} from '@/core/types';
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
import {lyricsLocalStorageService} from '@/features/lyrics/services/lyricsLocalStorageService';
import {isStrictlyBetterLyrics} from '@/features/lyrics/services/trackSessionMatcher';
import {resolveLyricsHierarchyForDisplay} from '@/features/lyrics/synchronization/lyricsHierarchyResolver';
import {computeSyncState} from '@/features/lyrics/synchronization/syncEngine';
import {fisheyeCues} from '@/features/lyrics/synchronization/orbitCues';
import {LyrqNative} from '@/native/android/LyrqNative';
import {create} from 'zustand';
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

function pushNativeLyricsPayload(doc: LyricsDocument | null): void {
  if (!doc) {
    LyrqNative.setActiveLyricsPayload(null).catch(() => {});
    return;
  }
  const bubbles = buildChatConversation(doc);
  const payload = {
    id: doc.id,
    title: doc.title,
    artist: doc.artist,
    album: doc.album ?? '',
    provider: doc.provider,
    syncLevel: doc.syncLevel,
    language: doc.language,
    // One word track for Orbit and Fisheye, even when styles change mid-song.
    orbitWords: fisheyeCues(doc, 'word'),
    lines: doc.lines.map((l, i) => ({
      outgoing: bubbles[i]?.side === 'right',
      text: l.isInstrumental ? '♪' : l.text,
      startMs: l.startTimeMs,
      endMs: l.endTimeMs,
      translation: l.translation ?? null,
    })),
  };
  LyrqNative.setActiveLyricsPayload(JSON.stringify(payload)).catch(() => {});
}

export const useLyricsStore = create<LyricsStore>((set, get) => ({
  document: null,
  canonicalDocument: null,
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
    const sig = `${artist.trim().toLowerCase()}::${title.trim().toLowerCase()}`;
    if (!bypassCache && sig === get().lastTrackSignature && get().document) {
      return;
    }

    activeAbortController?.abort();
    backgroundAbortController?.abort();
    const request = new AbortController();
    activeAbortController = request;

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
            libraryFilePath: null,
            syncState: EMPTY_SYNC,
            fromCache: false,
            candidatesChecked: 0,
          }
        : {}),
    });

    const settings = useSettingsStore.getState();

    // Helper: runs online discovery in the background when a local Library match exists,
    // upgrading local Source + Lyrq JSON files + active display if strictly higher sync arrives.
    const startBackgroundUpgradeCheck = (
      localDoc: LyricsDocument,
      existingFilePath: string | null,
    ) => {
      const lastChecked = backgroundCheckedAt.get(sig) ?? 0;
      if (!bypassCache && Date.now() - lastChecked < BACKGROUND_UPGRADE_COOLDOWN_MS) {
        return;
      }
      backgroundCheckedAt.set(sig, Date.now());
      const bgController = new AbortController();
      backgroundAbortController = bgController;

      lyricsDiscoveryEngine
        .discover(
          {title, artist, album, durationMs},
          {
            bypassCache: true,
            signal: bgController.signal,
            autoSelectBestSync: useSettingsStore.getState().autoSelectBestSync,
            preferredSyncMode: useSettingsStore.getState().preferredSyncMode,
            autoConvertToPhoneme: useSettingsStore.getState().autoConvertToPhoneme,
          },
        )
        .then(async onlineResult => {
          if (bgController.signal.aborted || !onlineResult.document) return;
          if (!isStrictlyBetterLyrics(onlineResult.document, localDoc)) return;

          const saved = await lyricsDownloadService
            .downloadProviderDocument(onlineResult.document, {
              autoDownloaded: true,
              existingFilePath,
            })
            .catch(() => null);
          lyricsCacheRepository.save(onlineResult.document);

          if (bgController.signal.aborted || get().lastTrackSignature !== sig) return;
          const latestSettings = useSettingsStore.getState();
          const nextMode = resolveEffectiveDisplayMode(
            onlineResult.document,
            latestSettings.preferredSyncMode,
          );
          if (latestSettings.preferredSyncMode === 'auto_best') {
            latestSettings.updateSettings({lyricsDisplayMode: nextMode});
          }
          const upgradedDoc = onlineResult.document;
          const upgradedCanonical =
            saved?.canonical ??
            upgradedDoc.canonicalSource ??
            fromLyricsDocumentToCanonical(upgradedDoc, 'downloaded');
          const {resolvedDoc} = resolveLyricsHierarchyForDisplay(upgradedDoc, nextMode);
          const pos = get().lastPositionMs;
          pushNativeLyricsPayload(upgradedDoc);
          set({
            document: upgradedDoc,
            canonicalDocument: upgradedCanonical,
            libraryFilePath: saved?.filePath ?? existingFilePath ?? null,
            fromCache: false,
            candidatesChecked: onlineResult.candidatesChecked,
            searchStatus: upgradedDoc.syncLevel === 'plain' ? 'ready' : 'synchronizing',
            syncState: computeSyncState(resolvedDoc, pos),
          });
        })
        .catch(() => {
          // Offline or provider failure keeps existing Library lyrics playing cleanly.
        });
    };

    try {
      // 1. Zero-latency Offline Library check (auto-downloaded, added, or user-created Lyrq JSON)
      const cachedLibMatch = !bypassCache
        ? lyricsLocalStorageService.findBestCachedForTrackSync(artist, title, album, durationMs)
        : null;

      if (cachedLibMatch) {
        const baseDoc = fromCanonicalToLyricsDocument(cachedLibMatch.canonical);
        const libDoc = settings.autoConvertToPhoneme
          ? applyAutoPhonemeEnrichment(baseDoc)
          : baseDoc;
        const latest = useSettingsStore.getState();
        const effectiveMode = resolveEffectiveDisplayMode(
          libDoc,
          latest.preferredSyncMode,
        );
        if (latest.preferredSyncMode === 'auto_best') {
          latest.updateSettings({lyricsDisplayMode: effectiveMode});
        }
        const pos = get().lastPositionMs;
        const {resolvedDoc} = resolveLyricsHierarchyForDisplay(libDoc, effectiveMode);
        pushNativeLyricsPayload(libDoc);
        set({
          document: libDoc,
          canonicalDocument: cachedLibMatch.canonical,
          libraryFilePath: cachedLibMatch.indexItem.filePath,
          fromCache: true,
          candidatesChecked: 0,
          isLoading: false,
          searchStatus: libDoc.syncLevel === 'plain' ? 'ready' : 'synchronizing',
          error: null,
          syncState: computeSyncState(resolvedDoc, pos),
        });

        if (!cachedLibMatch.userProtected) {
          startBackgroundUpgradeCheck(libDoc, cachedLibMatch.indexItem.filePath);
        }
        return;
      }

      // 2. Concurrent provider discovery + cold-disk Library check (zero await before discover)
      const diskLibRef: {
        current: {doc: LyricsDocument; filePath: string; userProtected: boolean} | null;
      } = {current: null};
      const diskCheckPromise = !bypassCache
        ? lyricsLocalStorageService
            .findBestForTrack(artist, title, album, durationMs)
            .then(libMatch => {
              if (!libMatch || request.signal.aborted || get().lastTrackSignature !== sig) return;
              const baseDoc = fromCanonicalToLyricsDocument(libMatch.canonical);
              const libDoc = useSettingsStore.getState().autoConvertToPhoneme
                ? applyAutoPhonemeEnrichment(baseDoc)
                : baseDoc;
              diskLibRef.current = {
                doc: libDoc,
                filePath: libMatch.indexItem.filePath,
                userProtected: libMatch.userProtected,
              };
              const latest = useSettingsStore.getState();
              const mode = resolveEffectiveDisplayMode(libDoc, latest.preferredSyncMode);
              if (latest.preferredSyncMode === 'auto_best') {
                latest.updateSettings({lyricsDisplayMode: mode});
              }
              const {resolvedDoc} = resolveLyricsHierarchyForDisplay(libDoc, mode);
              pushNativeLyricsPayload(libDoc);
              set({
                document: libDoc,
                canonicalDocument: libMatch.canonical,
                libraryFilePath: libMatch.indexItem.filePath,
                fromCache: true,
                isLoading: false,
                searchStatus: libDoc.syncLevel === 'plain' ? 'ready' : 'synchronizing',
                error: null,
                syncState: computeSyncState(resolvedDoc, get().lastPositionMs),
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
            if (request.signal.aborted) return;
            const diskEntry = diskLibRef.current;
            if (diskEntry && (diskEntry.userProtected || !isStrictlyBetterLyrics(doc, diskEntry.doc))) {
              return;
            }
            const mode = useSettingsStore.getState().lyricsDisplayMode;
            const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, mode);
            pushNativeLyricsPayload(doc);
            set({document: doc, isLoading: false, syncState: computeSyncState(resolvedDoc, get().lastPositionMs)});
          },
          autoSelectBestSync: settings.autoSelectBestSync,
          preferredSyncMode: settings.preferredSyncMode,
          autoConvertToPhoneme: settings.autoConvertToPhoneme,
        },
      );
      await diskCheckPromise;
      if (request.signal.aborted) return;

      const diskEntry = diskLibRef.current;
      // If Library already had a user-created or strictly higher/equal sync document, preserve it
      if (
        diskEntry &&
        (diskEntry.userProtected ||
          !result.document ||
          !isStrictlyBetterLyrics(result.document, diskEntry.doc))
      ) {
        if (!diskEntry.userProtected && (!result.document || result.fromCache)) {
          startBackgroundUpgradeCheck(diskEntry.doc, diskEntry.filePath);
        }
        return;
      }

      const latest = useSettingsStore.getState();
      const effectiveMode = resolveEffectiveDisplayMode(
        result.document,
        latest.preferredSyncMode,
      );
      if (latest.preferredSyncMode === 'auto_best' && result.document) {
        useSettingsStore.getState().updateSettings({lyricsDisplayMode: effectiveMode});
      }

      let savedCanonical: CanonicalLyricsDocument | null = null;
      let savedLibraryPath: string | null = diskEntry?.filePath ?? null;
      if (result.document && result.document.lines.length > 0) {
        const bundled = await lyricsDownloadService
          .downloadProviderDocument(result.document, {
            autoDownloaded: true,
            existingFilePath: diskEntry?.filePath,
          })
          .catch(() => null);
        if (request.signal.aborted) return;
        savedCanonical = bundled?.canonical ?? null;
        savedLibraryPath = bundled?.filePath ?? savedLibraryPath;
      }

      const pos = get().lastPositionMs;
      const {resolvedDoc} = resolveLyricsHierarchyForDisplay(result.document, effectiveMode);
      const canonical =
        savedCanonical ??
        (result.document
          ? result.document.canonicalSource ?? fromLyricsDocumentToCanonical(result.document, 'downloaded')
          : null);

      pushNativeLyricsPayload(result.document);

      set({
        document: result.document,
        canonicalDocument: canonical,
        libraryFilePath: savedLibraryPath,
        fromCache: result.fromCache,
        candidatesChecked: result.candidatesChecked,
        isLoading: false,
        searchStatus: result.document
          ? result.document.syncLevel === 'plain'
            ? 'ready'
            : 'synchronizing'
          : 'unavailable',
        error: result.document ? null : 'Lyrics unavailable for this track',
        syncState: result.document ? computeSyncState(resolvedDoc, pos) : EMPTY_SYNC,
      });

      if (result.fromCache && result.document) {
        startBackgroundUpgradeCheck(result.document, savedLibraryPath);
      }
    } catch (e) {
      if (request.signal.aborted || (e as {name?: string})?.name === 'AbortError') return;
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
    const pos = get().lastPositionMs;
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, effectiveMode);
    const canonical = doc
      ? doc.canonicalSource ?? fromLyricsDocumentToCanonical(doc, 'downloaded')
      : null;
    pushNativeLyricsPayload(doc);
    set({
      document: doc,
      isLoading: false,
      canonicalDocument: canonical,
      syncState: doc && pos > 0 ? computeSyncState(resolvedDoc, pos) : EMPTY_SYNC,
      searchStatus: doc ? 'ready' : 'idle',
      error: null,
    });
  },

  applyEditedCanonical: canonical => {
    activeAbortController?.abort();
    backgroundAbortController?.abort();
    const displayDoc = fromCanonicalToLyricsDocument(canonical);
    const effectiveMode = useSettingsStore.getState().lyricsDisplayMode ?? 'word';
    const pos = get().lastPositionMs;
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(displayDoc, effectiveMode);
    pushNativeLyricsPayload(displayDoc);
    set({
      document: displayDoc,
      isLoading: false,
      canonicalDocument: canonical,
      syncState: pos > 0 ? computeSyncState(resolvedDoc, pos) : EMPTY_SYNC,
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
