export type LyricsPresentationStyle =
  | 'classic_karaoke'
  | 'poster'
  | 'apple_music'
  | 'orbit'
  | 'fisheye'
  | 'fisheye_visual'
  | 'minimal_centered'
  | 'floating'
  | 'fullscreen_immersive'
  | 'active_word'
  | 'chat_messages';

export type LyricsDisplayMode = 'line' | 'word' | 'syllable' | 'phoneme';

export type CanvasPresentation = 'orbit' | 'fisheye' | 'fisheye_visual';

export function isCanvasPresentation(style: LyricsPresentationStyle): style is CanvasPresentation {
  return style === 'orbit' || style === 'fisheye' || style === 'fisheye_visual';
}

export type SyncPreferenceMode = 'auto_best' | LyricsDisplayMode;

export type SurfaceBackgroundMode = 'transparent' | 'with_bg' | 'solid_color';

export interface ColorPair {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  isCustom?: boolean;
}

export interface CustomFontEntry {
  id: string;
  name: string;
  nativeFontName: string;
  filePath: string;
  extension: 'ttf' | 'otf';
  addedAt: number;
}

export type BuiltInLyricsFontFamily =
  | 'poppins'
  | 'raybees'
  | 'system'
  | 'serif'
  | 'mono'
  | 'condensed'
  | 'casual';

export type LyricsFontFamily = BuiltInLyricsFontFamily | (string & {});

export interface AppFontSettings {
  fontFamily: LyricsFontFamily;
  fontSizeScale: number; // 0.85 .. 1.35
  lineSpacingScale: number; // 0.9 .. 1.4
  previewOnLyricsPage: boolean;
}

export interface ModeLyricsColors {
  activeColor?: string;
  completedColor?: string;
}

export interface LyricsStyleSettings {
  fontSize: number;
  lineSpacing: number;
  fontFamily: LyricsFontFamily;
  activeSyllableColor: string;
  activeWordColor: string;
  completedSyllableColor: string;
  modeColors?: Partial<Record<LyricsDisplayMode, ModeLyricsColors>>;
  inactiveOpacity: number;
  textAlign: 'left' | 'center' | 'right';
  showTranslation: boolean;
  showRomanized: boolean;
  scrollSpeedMs: number;
  backgroundOpacity: number;
}

export type VisualEffectType =
  | 'none'
  | 'reference_gradient'
  | 'album_art_generated'
  | 'random'
  | 'solid_color';

export interface GeneratedBackgroundPalette {
  id: string;
  primary: string;
  secondary: string;
  generatedAt: number;
}

export interface VisualEffectsSettings {
  enabled: boolean;
  effectType: VisualEffectType;
  randomPalette: GeneratedBackgroundPalette;
  grainIntensity: number;
  transitionDurationMs: number;
}

export interface BaseSurfaceConfig {
  enabled: boolean;
  onlyWhilePlaying: boolean;
  backgroundMode: SurfaceBackgroundMode;
  backgroundOpacity: number;
  fontSize: number;
}

export interface LockscreenSurfaceConfig extends BaseSurfaceConfig {
  followPlayerStyle?: boolean;
  presentation: LyricsPresentationStyle;
  displayMode: SyncPreferenceMode;
  autoShowOnLock: boolean;
  showTrackHeader: boolean;
  visualEffect: VisualEffectType;
}

export interface WidgetSurfaceConfig extends BaseSurfaceConfig {
  showTrackHeader: boolean;
  linesCount: 1 | 2 | 3 | 5;
}

export interface NotificationSurfaceConfig extends BaseSurfaceConfig {
  showNextLine: boolean;
  showPlaybackControls: boolean;
}

export interface FloatingOverlaySurfaceConfig extends BaseSurfaceConfig {
  compactPill: boolean;
  linesCount: 1 | 2 | 3;
}

export interface SurfacesSettings {
  inAppAutoRotate: boolean;
  inAppKeepScreenAwake: boolean;
  widget: WidgetSurfaceConfig;
  lockscreen: LockscreenSurfaceConfig;
  notification: NotificationSurfaceConfig;
  floatingOverlay: FloatingOverlaySurfaceConfig;
}

export interface SearchHistoryEntry {
  id: string;
  title: string;
  artist: string;
  album?: string;
  searchedAt: number;
  bestProvider?: string;
  bestSyncLevel?: string;
  resultCount: number;
}

export interface DownloadHistoryEntry {
  id: string;
  title: string;
  artist: string;
  album?: string;
  provider: string;
  syncLevel: string;
  originalFormat: string;
  filePath: string;
  filename: string;
  downloadedAt: number;
  isPhonemeJson?: boolean;
}
