import {buildChatConversation} from '@/features/lyrics/components/chatConversationModel';
import {LyricsDisplayMode} from '@/core/types';
import {CanonicalLyricsDocument} from '@/features/lyrics/canonical/canonicalSchema';
import {
  fromCanonicalToLyricsDocument,
  fromLyricsDocumentToCanonical,
} from '@/features/lyrics/canonical/lyricsJsonParser';
import {
  lyricsDiscoveryEngine,
  resolveEffectiveDisplayMode,
} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {ActiveSyncState, LyricsDocument} from '@/features/lyrics/models/lyrics';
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
            syncState: EMPTY_SYNC,
            fromCache: false,
            candidatesChecked: 0,
          }
        : {}),
    });

    try {
      const settings = useSettingsStore.getState();
      const result = await lyricsDiscoveryEngine.discover(
        {title, artist, album, durationMs},
        {
          bypassCache,
          signal: request.signal,
          onProgress: doc => {
            if (request.signal.aborted) return;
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
      if (request.signal.aborted) return;
      const latest = useSettingsStore.getState();

      const effectiveMode = resolveEffectiveDisplayMode(
        result.document,
        latest.preferredSyncMode,
      );
      if (latest.preferredSyncMode === 'auto_best' && result.document) {
        useSettingsStore.getState().updateSettings({lyricsDisplayMode: effectiveMode});
      }

      const pos = get().lastPositionMs;
      const {resolvedDoc} = resolveLyricsHierarchyForDisplay(result.document, effectiveMode);
      const canonical = result.document
        ? result.document.canonicalSource ?? fromLyricsDocumentToCanonical(result.document, 'downloaded')
        : null;

      pushNativeLyricsPayload(result.document);

      set({
        document: result.document,
        canonicalDocument: canonical,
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
    pushNativeLyricsPayload(null);
    set({
      document: null,
      canonicalDocument: null,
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
