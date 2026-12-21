import {identifyMusicApp} from '@/core/constants/musicApps';
import {LyrqNative} from '@/native/android/LyrqNative';
import {MediaTransportAction, NativeMusicSession} from '@/native/android/types';
import {create} from 'zustand';

export interface MusicSession extends NativeMusicSession {
  brandColor: string;
  displayAppName: string;
}

interface MusicStore {
  session: MusicSession | null;
  interpolatedPositionMs: number;
  setSession: (raw: NativeMusicSession | null) => void;
  tickPosition: () => void;
  sendAction: (action: MediaTransportAction, seekPositionMs?: number) => Promise<boolean>;
}

export const useMusicStore = create<MusicStore>((set, get) => ({
  session: null,
  interpolatedPositionMs: 0,

  setSession: raw => {
    if (!raw || (!raw.title && !raw.artist)) {
      set({session: null, interpolatedPositionMs: 0});
      return;
    }

    const prev = get().session;
    const appInfo = identifyMusicApp(raw.packageName, raw.appName);

    let stabilizedPositionMs = raw.positionMs;
    let stabilizedUpdatedAt = raw.updatedAt;
    let stabilizedInterpolatedMs = raw.positionMs;

    const isSamePlayingTrack =
      Boolean(prev) &&
      prev!.packageName === raw.packageName &&
      prev!.title === raw.title &&
      prev!.artist === raw.artist &&
      prev!.isPlaying &&
      raw.isPlaying &&
      Math.abs((raw.playbackSpeed || 1) - (prev!.playbackSpeed || 1)) < 0.05;

    if (isSamePlayingTrack && prev) {
      const nowMs = Date.now();
      const predictedMs = Math.max(
        0,
        prev.positionMs +
          Math.max(0, nowMs - prev.updatedAt) * (prev.playbackSpeed || 1),
      );
      const clampedPredicted =
        raw.durationMs > 0 ? Math.min(raw.durationMs, predictedMs) : predictedMs;
      const driftMs = raw.positionMs - clampedPredicted;

      if (driftMs >= -1400 && driftMs <= 500) {
        stabilizedPositionMs = prev.positionMs;
        stabilizedUpdatedAt = prev.updatedAt;
        stabilizedInterpolatedMs = Math.max(
          get().interpolatedPositionMs,
          clampedPredicted,
        );
      }
    }

    set({
      session: {
        ...raw,
        positionMs: stabilizedPositionMs,
        updatedAt: stabilizedUpdatedAt,
        brandColor: appInfo.brandColor,
        displayAppName: appInfo.displayName,
      },
      interpolatedPositionMs: stabilizedInterpolatedMs,
    });
  },

  tickPosition: () => {
    const s = get().session;
    if (!s || !s.isPlaying) return;
    const elapsed = Math.max(0, Date.now() - s.updatedAt);
    const nextPos = s.positionMs + elapsed * (s.playbackSpeed || 1);
    const clamped = s.durationMs > 0 ? Math.min(s.durationMs, nextPos) : nextPos;
    const prevInterpolated = get().interpolatedPositionMs;
    set({
      interpolatedPositionMs:
        clamped >= prevInterpolated || prevInterpolated - clamped > 1400
          ? clamped
          : prevInterpolated,
    });
  },

  sendAction: async (action, seekPositionMs = 0) => {
    return LyrqNative.dispatchMediaAction(action, seekPositionMs);
  },
}));
