import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {CanvasPresentation, isCanvasPresentation, LyricsDisplayMode, LyricsPresentationStyle} from '@/core/types';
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

export type FullScreenPresentationStyle =
  | 'poster'
  | 'apple_music'
  | CanvasPresentation
  | 'minimal_centered'
  | 'fullscreen_immersive'
  | 'active_word'
  | 'chat_messages';

export const FULLSCREEN_STYLE_CYCLE: readonly FullScreenPresentationStyle[] = [
  'apple_music',
  'orbit',
  'fisheye',
  'fisheye_visual',
  'minimal_centered',
  'fullscreen_immersive',
  'active_word',
  'chat_messages',
  'poster',
];

const FULLSCREEN_STYLE_LABELS: Record<FullScreenPresentationStyle, string> = {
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

export function normalizeFullScreenStyle(
  current: LyricsPresentationStyle,
): FullScreenPresentationStyle {
  if (
    current === 'poster' ||
    current === 'apple_music' ||
    isCanvasPresentation(current) ||
    current === 'minimal_centered' ||
    current === 'fullscreen_immersive' ||
    current === 'active_word' ||
    current === 'chat_messages'
  ) {
    return current;
  }
  return 'apple_music';
}

export function getFullScreenStyleLabel(current: LyricsPresentationStyle): string {
  return FULLSCREEN_STYLE_LABELS[normalizeFullScreenStyle(current)];
}

export function cycleNextPresentationStyle(
  current: LyricsPresentationStyle,
): FullScreenPresentationStyle {
  const normalized = normalizeFullScreenStyle(current);
  const idx = FULLSCREEN_STYLE_CYCLE.indexOf(normalized);
  const nextIdx = (idx + 1) % FULLSCREEN_STYLE_CYCLE.length;
  return FULLSCREEN_STYLE_CYCLE[nextIdx]!;
}

export function cycleNextSyncMode(current: LyricsDisplayMode): LyricsDisplayMode {
  const normalized = normalizePresentationDisplayMode(current);
  const idx = SYNC_MODE_CYCLE.indexOf(normalized);
  const nextIdx = (idx + 1) % SYNC_MODE_CYCLE.length;
  return SYNC_MODE_CYCLE[nextIdx]!;
}

/**
 * Shared mode switcher used across the home player, expanded lyrics, and full-screen view.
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

  lyricsPlaybackSynchronizer.reset();
  useLyricsStore.getState().recomputeForMode(safeMode, livePositionMs);
}
