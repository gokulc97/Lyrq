import {CustomFontEntry} from '@/core/types';

export type PlaybackStateType = 'playing' | 'paused' | 'buffering' | 'stopped' | 'none';

export interface NativeMusicSession {
  sessionId: string;
  packageName: string;
  appName: string;
  appIconUri?: string | null;
  title: string;
  artist: string;
  album: string;
  artworkUri: string | null;
  artworkPrimaryColor?: string | null;
  artworkSecondaryColor?: string | null;
  artworkAccentColor?: string | null;
  durationMs: number;
  positionMs: number;
  isPlaying: boolean;
  playbackState: PlaybackStateType;
  playbackSpeed: number;
  canPlay: boolean;
  canPause: boolean;
  canSkipNext: boolean;
  canSkipPrevious: boolean;
  canSeek: boolean;
  updatedAt: number;
}

export type AudioOutputCategory =
  | 'phone_speaker'
  | 'wired_headphones'
  | 'bluetooth_headphones'
  | 'bluetooth_speaker'
  | 'usb_dac'
  | 'external'
  | 'unavailable';

export interface NativeAudioOutput {
  category: AudioOutputCategory;
  deviceName: string;
  isExternal: boolean;
  connectionType?: string;
  bluetoothCodec?: string | null;
  codecStateLabel?: string;
  sampleRateHz?: number | null;
  bitsPerSample?: number | null;
  channelMode?: string | null;
  maxSupportedSampleRateHz?: number | null;
  isLossyBluetooth?: boolean;
  transferBitrateNote?: string;
}

export interface NativePermissionStatus {
  notificationListener: boolean;
  listenerConnected: boolean;
  postNotifications: boolean;
  bluetoothConnect: boolean;
  batteryOptimizationExempt: boolean;
  overlayPermission: boolean;
  fullScreenIntent: boolean;
}

export interface NativeServiceDiagnostics {
  isBackgroundServiceRunning: boolean;
  isFloatingOverlayRunning: boolean;
  activeWidgetCount: number;
  isScreenLocked: boolean;
  isScreenOn: boolean;
  activeMediaApp: string;
  recentLogs: string[];
}

export type MediaTransportAction =
  | 'play'
  | 'pause'
  | 'next'
  | 'previous'
  | 'seekTo'
  | 'seekForward'
  | 'seekBackward';

export interface LocalLyricsFileResult {
  filePath: string;
  filename: string;
  category?: string;
}

export interface LocalLyricsIndexNative {
  durationMs?: number;
  userProtected?: boolean;
  documentId: string;
  filePath: string;
  category: 'Downloads' | 'Created' | 'Exports';
  filename: string;
  title: string;
  artist: string;
  album: string;
  provider: string;
  syncStatus: string;
  sourceSyncLevel?: string;
  language?: string;
  originalFormat?: string;
  sourceTrackId?: string;
  sourceType?: string;
  autoDownloaded?: boolean;
  sourceFilePath?: string | null;
  hasEstimatedTiming: boolean;
  hasVerifiedTiming: boolean;
  updatedAt: string;
}

export interface LocalAudioLoadedPayload {
  uri: string;
  durationMs: number;
  peaks: number[];
}

export interface LocalAudioStatePayload {
  loaded: boolean;
  uri: string | null;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  speed: number;
}

export interface LyrqNativeInterface {
  startMonitoring(): Promise<boolean>;
  stopMonitoring(): Promise<boolean>;
  getCurrentMusicSession(): Promise<NativeMusicSession | null>;
  getAudioOutput(): Promise<NativeAudioOutput>;
  getPermissionStatus(): Promise<NativePermissionStatus>;
  getServiceDiagnostics(): Promise<NativeServiceDiagnostics>;
  dispatchMediaAction(action: MediaTransportAction, seekPositionMs?: number): Promise<boolean>;
  openMusicSourceApp(packageName?: string | null): Promise<boolean>;
  openNotificationListenerSettings(): Promise<boolean>;
  openBatteryOptimizationSettings(): Promise<boolean>;
  openOverlaySettings(): Promise<boolean>;
  setKeepScreenAwake(keepAwake: boolean): Promise<boolean>;
  setAutoRotate(autoRotate: boolean): Promise<boolean>;
  setForegroundServiceEnabled(enabled: boolean): Promise<boolean>;
  setActiveLyricsPayload(payloadJson: string | null): Promise<boolean>;
  syncSurfaceConfig(configJson: string): Promise<boolean>;
  openLockscreenLyricsPreview(): Promise<boolean>;
  refreshWidgets(): Promise<boolean>;
  importCustomFontWithSaf(displayName: string): Promise<CustomFontEntry | null>;
  listCustomFonts(): Promise<CustomFontEntry[]>;
  deleteCustomFont(fontId: string): Promise<boolean>;
  saveLyricsJson(
    category: 'Downloads' | 'Created' | 'Exports',
    artist: string,
    songTitle: string,
    customFilename: string | null,
    jsonContent: string,
  ): Promise<LocalLyricsFileResult>;
  saveSourceFile(
    category: 'Downloads' | 'Created' | 'Exports',
    artist: string,
    songTitle: string,
    sourceFilename: string,
    rawContent: string,
  ): Promise<LocalLyricsFileResult>;
  checkLyricsFileExists(
    category: 'Downloads' | 'Created' | 'Exports',
    artist: string,
    songTitle: string,
    customFilename: string | null,
  ): Promise<boolean>;
  listLocalLyrics(): Promise<LocalLyricsIndexNative[]>;
  readLyricsJson(filePath: string): Promise<string | null>;
  deleteLyricsJson(filePath: string): Promise<boolean>;
  renameLyricsJson(filePath: string, newFilename: string): Promise<LocalLyricsFileResult | null>;
  exportLyricsWithSaf(suggestedFilename: string, jsonContent: string): Promise<string | null>;
  exportFileWithSaf(suggestedFilename: string, content: string, mimeType: string): Promise<string | null>;
  importLyricsWithSaf(): Promise<string | null>;
  pickLocalAudioWithSaf(): Promise<LocalAudioLoadedPayload | null>;
  localAudioControl(
    action: 'play' | 'pause' | 'seekTo' | 'speed' | 'release',
    value?: number,
  ): Promise<LocalAudioStatePayload>;
  getLocalAudioState(): Promise<LocalAudioStatePayload>;
}
