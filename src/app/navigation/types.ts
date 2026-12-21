import type {CanonicalLyricsDocument} from '@/features/lyrics/canonical/canonicalSchema';

export type LyricsSurfaceType = 'widget' | 'lockscreen' | 'notification' | 'floatingOverlay';

export type RootStackParamList = {
  Splash: undefined;
  PermissionSetup: undefined;
  HomeLyrics: undefined;
  FullScreenLyrics: undefined;
  FullScreenMusicPlayer: undefined;
  LyricsSearch: {initialQuery?: string} | undefined;
  LyricsLibrary: undefined;
  CreateLyrics: undefined;
  LyricsSyncEditor: {filePath?: string} | undefined;
  LyricsDetails: {filePath?: string; canonicalDocument?: CanonicalLyricsDocument} | undefined;
  LyricsAnimationStudio: undefined;
  SettingsHub: undefined;
  FontSettings: undefined;
  ColorSettings: undefined;
  LyricsSettings: undefined;
  SurfaceCustomization: {surface: LyricsSurfaceType};
  LyricsSyncSettings: undefined;
  MusicSources: undefined;
  AboutDiagnostics: undefined;
};
