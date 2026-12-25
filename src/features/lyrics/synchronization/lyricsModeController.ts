import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {LyricsDisplayMode, LyricsPresentationStyle} from '@/core/types';
import {lyricsPlaybackSynchronizer} from './lyricsPlaybackSynchronizer';

export const SYNC_MODE_CYCLE: readonly LyricsDisplayMode[] = [
  'line',
  'word',
  'syllable',
];

export type PresentationSyncMode = 'line' | 'word' | 'syllable';

/**
 * Presentation sync display is strictly Line / Word / Syllable.
 * Legacy or background 'phoneme' values coerce to 'syllable' for rendering.
 */
export function normalizePresentationDisplayMode(
  mode?: LyricsDisplayMode | null,
): PresentationSyncMode {
  if (mode === 'line' || mode === 'word' || mode === 'syllable') {
    return mode;
  }
  if (mode === 'phoneme') {
    return 'syllable';
  }
  return 'word';
}

const FULLSCREEN_STYLE_LABELS: Record<LyricsPresentationStyle, string> = {
  poster: 'POSTER',
  apple_music: 'APPLE',
  orbit: 'ORBIT',
  fisheye: 'FISHEYE',
  fisheye_visual: 'FISHEYE VISUAL',
  minimal_centered: 'MINIMAL',
  fullscreen_immersive: 'IMMERSIVE',
  active_word: 'FOCUS',
  chat_messages: 'CHAT',
};

export function getFullScreenStyleLabel(current: LyricsPresentationStyle): string {
  return FULLSCREEN_STYLE_LABELS[current];
}

export function cycleNextSyncMode(current: LyricsDisplayMode): LyricsDisplayMode {
  const normalized = normalizePresentationDisplayMode(current);
  const idx = SYNC_MODE_CYCLE.indexOf(normalized);
  const nextIdx = (idx + 1) % SYNC_MODE_CYCLE.length;
  return SYNC_MODE_CYCLE[nextIdx]!;
}

/**
 * Shared mode switcher used across the home player and expanded lyrics.
 * Persists user preference, reads the latest underlying playback position, and immediately
 * recomputes highlighting without interrupting or resetting audio playback.
 */
export function switchLyricsDisplayMode(nextMode: LyricsDisplayMode): void {
  const safeMode = normalizePresentationDisplayMode(nextMode);
  useSettingsStore.getState().updateSettings({
    lyricsDisplayMode: safeMode,
    preferredSyncMode: safeMode,
  });

  const session = useMusicStore.getState().session;
  const syncOffsetMs = useSettingsStore.getState().lyricsSyncOffsetMs;
  const livePositionMs = session
    ? lyricsPlaybackSynchronizer.computeCurrentPositionMs({
        positionMs: session.positionMs,
        isPlaying: session.isPlaying,
        playbackSpeed: session.playbackSpeed,
        updatedAt: session.updatedAt,
        syncOffsetMs,
      })
    : undefined;

  useLyricsStore.getState().recomputeForMode(safeMode, livePositionMs);
}
