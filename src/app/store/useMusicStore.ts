import {identifyMusicApp} from '@/core/constants/musicApps';
import {isPlaybackAdvancing, playbackPositionMs} from '@/features/lyrics/synchronization/lyricsPlaybackSynchronizer';
import {LyrqNative} from '@/native/android/LyrqNative';
import {MediaTransportAction, NativeMusicSession} from '@/native/android/types';
import {create} from 'zustand';

export const PREVIEW_ID = 'lyrq:preview';

interface CachedArtworkColors {
  primary: string;
  secondary: string;
  accent?: string | null;
}

const MAX_COLOR_CACHE = 32;
const artworkColorCache = new Map<string, CachedArtworkColors>();

function rememberArtworkColors(key: string, colors: CachedArtworkColors) {
  if (artworkColorCache.has(key)) artworkColorCache.delete(key);
  artworkColorCache.set(key, colors);
  if (artworkColorCache.size > MAX_COLOR_CACHE) {
    const oldest = artworkColorCache.keys().next().value;
    if (oldest) artworkColorCache.delete(oldest);
  }
}

export interface MusicSession extends NativeMusicSession {
  brandColor: string;
  displayAppName: string;
}

export function samePlaybackTrack(prev: NativeMusicSession, next: NativeMusicSession): boolean {
  return prev.packageName === next.packageName && prev.sessionId === next.sessionId &&
    prev.title === next.title && prev.artist === next.artist && (prev.album ?? '') === (next.album ?? '') &&
    (!prev.durationMs || !next.durationMs || Math.abs(prev.durationMs - next.durationMs) <= 5000);
}

interface MusicStore {
  session: MusicSession | null;
  trackRevision: number;
  interpolatedPositionMs: number;
  setSession: (raw: NativeMusicSession | null) => void;
  tickPosition: () => void;
  sendAction: (action: MediaTransportAction, seekPositionMs?: number) => Promise<boolean>;
}

export const useMusicStore = create<MusicStore>((set, get) => ({
  session: null,
  trackRevision: 0,
  interpolatedPositionMs: 0,

  setSession: raw => {
    if (!raw || (!raw.title && !raw.artist)) {
      set(state => ({
        session: null,
        trackRevision: state.trackRevision + (state.session ? 1 : 0),
        interpolatedPositionMs: 0,
      }));
      return;
    }

    const prev = get().session;
    const appInfo = identifyMusicApp(raw.packageName, raw.appName);
    const sameTrack = prev !== null && samePlaybackTrack(prev, raw);
    if (sameTrack && raw.updatedAt < prev.updatedAt) return;

    const effectiveUri = raw.artworkUri || (sameTrack ? prev?.artworkUri ?? null : null);
    const trackKey = `${raw.packageName}::${raw.artist.trim().toLowerCase()}::${raw.title.trim().toLowerCase()}`;
    const cacheKey = effectiveUri ? `${trackKey}::${effectiveUri}` : trackKey;

    if (raw.artworkPrimaryColor && raw.artworkSecondaryColor) {
      rememberArtworkColors(cacheKey, {
        primary: raw.artworkPrimaryColor,
        secondary: raw.artworkSecondaryColor,
        accent: raw.artworkAccentColor,
      });
    }

    const cachedColors =
      !raw.artworkPrimaryColor || !raw.artworkSecondaryColor
        ? artworkColorCache.get(cacheKey) ??
          (sameTrack && prev?.artworkPrimaryColor && prev?.artworkSecondaryColor
            ? {
                primary: prev.artworkPrimaryColor,
                secondary: prev.artworkSecondaryColor,
                accent: prev.artworkAccentColor,
              }
            : undefined)
        : undefined;

    // Compare both snapshots at the same instant. Bridge latency is not clock drift.
    // Retain the anchor only for sub-frame noise, never across seeks, stalls or rate changes.
    const now = Date.now();
    const received = playbackPositionMs(raw, now);
    const keepClock = sameTrack && isPlaybackAdvancing(prev) && isPlaybackAdvancing(raw) &&
      prev.playbackSpeed === raw.playbackSpeed &&
      Math.abs(received - playbackPositionMs(prev, now)) <= 16;
    const clock = keepClock ? prev : raw;

    set({
      trackRevision: get().trackRevision + (sameTrack ? 0 : 1),
      session: {
        ...raw,
        appIconUri:
          raw.appIconUri ??
          (prev && prev.packageName === raw.packageName ? prev.appIconUri ?? null : null),
        artworkUri: effectiveUri,
        artworkPrimaryColor: raw.artworkPrimaryColor ?? cachedColors?.primary ?? null,
        artworkSecondaryColor: raw.artworkSecondaryColor ?? cachedColors?.secondary ?? null,
        artworkAccentColor: raw.artworkAccentColor ?? cachedColors?.accent ?? null,
        positionMs: clock.positionMs,
        updatedAt: clock.updatedAt,
        brandColor: appInfo.brandColor,
        displayAppName: appInfo.displayName,
      },
      interpolatedPositionMs: keepClock ? playbackPositionMs(clock, now) : received,
    });
  },

  tickPosition: () => {
    const s = get().session;
    if (!s || !isPlaybackAdvancing(s)) return;
    const clamped = playbackPositionMs(s);
    if (s.sessionId === PREVIEW_ID && clamped >= s.durationMs) {
      get().setSession({...s, positionMs: 0, updatedAt: Date.now()});
      return;
    }
    set({interpolatedPositionMs: clamped});
  },

  sendAction: async (action, seekPositionMs = 0) => {
    const {session, interpolatedPositionMs} = get();
    if (session?.sessionId === PREVIEW_ID) {
      const isPlaying = action === 'seekTo' ? session.isPlaying : action === 'play';
      const positionMs = action === 'seekTo' ? seekPositionMs : interpolatedPositionMs;
      set({
        session: {...session, positionMs, updatedAt: Date.now(), isPlaying,
          playbackState: isPlaying ? 'playing' : 'paused'},
        interpolatedPositionMs: positionMs,
      });
      return true;
    }
    return LyrqNative.dispatchMediaAction(action, seekPositionMs);
  },
}));

// A title check alone cannot detect switching away and back during an await.
export function capturePlayback(): () => boolean {
  const revision = useMusicStore.getState().trackRevision;
  return () => useMusicStore.getState().trackRevision === revision;
}
