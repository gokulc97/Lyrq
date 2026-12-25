export interface PlaybackClockSnapshot {
  positionMs: number;
  isPlaying: boolean;
  playbackSpeed: number;
  updatedAt: number;
  syncOffsetMs: number;
}

/**
 * Computes the authoritative playback timestamp from MediaSession metadata,
 * accounting for playbackSpeed, pause/resume, seeking, and user syncOffsetMs.
 * Uses playback timestamp as the sole source of truth for active syllable lookup.
 */
export class LyricsPlaybackSynchronizer {
  computeCurrentPositionMs(snapshot: PlaybackClockSnapshot, nowMs = Date.now()): number {
    if (!snapshot.isPlaying) {
      return Math.max(0, snapshot.positionMs + snapshot.syncOffsetMs);
    }
    const elapsed = Math.max(0, nowMs - snapshot.updatedAt);
    const livePos = snapshot.positionMs + elapsed * (snapshot.playbackSpeed || 1);
    return Math.max(0, livePos + snapshot.syncOffsetMs);
  }
}

export const lyricsPlaybackSynchronizer = new LyricsPlaybackSynchronizer();
