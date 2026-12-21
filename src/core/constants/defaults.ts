import {
  AppFontSettings,
  LyricsStyleSettings,
  SurfacesSettings,
} from '@/core/types';

export const DEFAULT_APP_FONT: AppFontSettings = {
  fontFamily: 'poppins',
  fontSizeScale: 1.0,
  lineSpacingScale: 1.0,
  previewOnLyricsPage: false,
};

export const DEFAULT_LYRICS_STYLE: LyricsStyleSettings = {
  fontSize: 28,
  lineSpacing: 1.35,
  fontFamily: 'poppins',
  activeSyllableColor: '#FF5E7E',
  activeWordColor: '#FFFFFF',
  completedSyllableColor: '#E2E8F0',
  inactiveOpacity: 0.36,
  textAlign: 'center',
  showTranslation: true,
  showRomanized: false,
  scrollSpeedMs: 320,
  backgroundOpacity: 0.85,
};

export const DEFAULT_SURFACES_SETTINGS: SurfacesSettings = {
  inAppAutoRotate: true,
  inAppKeepScreenAwake: true,
  widget: {
    enabled: true,
    onlyWhilePlaying: true,
    backgroundMode: 'with_bg',
    backgroundOpacity: 0.86,
    fontSize: 16,
    showTrackHeader: true,
    linesCount: 3,
  },
  lockscreen: {
    enabled: true,
    onlyWhilePlaying: true,
    backgroundMode: 'with_bg',
    backgroundOpacity: 0.88,
    fontSize: 24,
    presentation: 'apple_music',
    displayMode: 'auto_best',
    autoShowOnLock: true,
    showTrackHeader: true,
    visualEffect: 'reference_gradient',
  },
  notification: {
    enabled: true,
    onlyWhilePlaying: true,
    backgroundMode: 'solid_color',
    backgroundOpacity: 0.94,
    fontSize: 14,
    showNextLine: true,
    showPlaybackControls: true,
  },
  floatingOverlay: {
    enabled: false,
    onlyWhilePlaying: true,
    backgroundMode: 'transparent',
    backgroundOpacity: 0.8,
    fontSize: 15,
    compactPill: true,
    linesCount: 2,
  },
};
