import type {NativeMusicSession} from '@/native/android/types';

type PlaybackClock = Pick<NativeMusicSession, 'positionMs' | 'updatedAt' | 'isPlaying' | 'playbackSpeed'> &
  Partial<Pick<NativeMusicSession, 'durationMs' | 'playbackState'>>;

export interface PlaybackClockSnapshot extends PlaybackClock {
  syncOffsetMs: number;
}

// A buffering session still owns the transport controls, but its audio clock is stopped.
export function isPlaybackAdvancing(session: PlaybackClock | null): boolean {
  return !!session?.isPlaying && session.playbackState !== 'buffering' && session.playbackSpeed > 0;
}

export function playbackPositionMs(session: PlaybackClock, nowMs = Date.now()): number {
  const elapsed = isPlaybackAdvancing(session) ? Math.max(0, nowMs - session.updatedAt) : 0;
  const position = Math.max(0, session.positionMs + elapsed * session.playbackSpeed);
  return session.durationMs && session.durationMs > 0 ? Math.min(position, session.durationMs) : position;
}

export class LyricsPlaybackSynchronizer {
  computeCurrentPositionMs(snapshot: PlaybackClockSnapshot, nowMs = Date.now()): number {
    // Keep negative lyric time during a delay, even if the first cue starts at zero.
    return playbackPositionMs(snapshot, nowMs) + snapshot.syncOffsetMs;
  }
}

export const lyricsPlaybackSynchronizer = new LyricsPlaybackSynchronizer();
