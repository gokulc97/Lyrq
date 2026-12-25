import {NativeEventEmitter, NativeModules, Platform} from 'react-native';
import {MockLyrqNativeBridge} from './mockNativeBridge';
import {
  LyrqNativeInterface,
  MediaTransportAction,
  NativeAudioOutput,
  NativeMusicSession,
} from './types';

export interface PlayerCutout {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const nativeModule = NativeModules.LyrqNative as
  | (LyrqNativeInterface & {
      readPlaybackSnapshot?: () => Promise<NativeMusicSession | null>;
      consumeLyricsRequest?: () => Promise<boolean>;
      getPlayerCutout?: () => Promise<PlayerCutout | null>;
      addListener: (eventName: string) => void;
      removeListeners: (count: number) => void;
    })
  | undefined;

const isNativeAvailable = Platform.OS === 'android' && Boolean(nativeModule);
const emitter = isNativeAvailable && nativeModule ? new NativeEventEmitter(nativeModule) : null;

export function readPlaybackSnapshot(): Promise<NativeMusicSession | null> {
  return nativeModule?.readPlaybackSnapshot?.() ?? Promise.resolve(null);
}

export function getPlayerCutout(): Promise<PlayerCutout | null> {
  return nativeModule?.getPlayerCutout?.() ?? Promise.resolve(null);
}

// Install the listener before checking for a pending cold-start request.
// The activity consumes each request once even if resume and new-intent both fire.
export function onOpenExpandedLyrics(open: () => void): () => void {
  if (!emitter || !nativeModule?.consumeLyricsRequest) return () => {};
  let mounted = true;
  const check = () => {
    nativeModule.consumeLyricsRequest!().then(pending => {
      if (mounted && pending) open();
    }).catch(() => {});
  };
  const subscription = emitter.addListener('OpenExpandedLyrics', check);
  check();
  return () => {
    mounted = false;
    subscription.remove();
  };
}

export const mockBridge = new MockLyrqNativeBridge();

export const LyrqNative: LyrqNativeInterface & {
  isNativeAvailable: boolean;
  onMusicSessionChanged(cb: (session: NativeMusicSession | null) => void): () => void;
  onAudioOutputChanged(cb: (output: NativeAudioOutput) => void): () => void;
} = {
  isNativeAvailable,

  startMonitoring: () =>
    isNativeAvailable && nativeModule ? nativeModule.startMonitoring() : mockBridge.startMonitoring(),

  stopMonitoring: () =>
    isNativeAvailable && nativeModule ? nativeModule.stopMonitoring() : mockBridge.stopMonitoring(),

  getCurrentMusicSession: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.getCurrentMusicSession()
      : mockBridge.getCurrentMusicSession(),

  getAudioOutput: () =>
    isNativeAvailable && nativeModule ? nativeModule.getAudioOutput() : mockBridge.getAudioOutput(),

  getPermissionStatus: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.getPermissionStatus()
      : mockBridge.getPermissionStatus(),

  getServiceDiagnostics: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.getServiceDiagnostics()
      : mockBridge.getServiceDiagnostics(),

  dispatchMediaAction: (action: MediaTransportAction, seekPositionMs = 0) =>
    isNativeAvailable && nativeModule
      ? nativeModule.dispatchMediaAction(action, seekPositionMs)
      : mockBridge.dispatchMediaAction(action, seekPositionMs),

  openMusicSourceApp: (packageName = null) =>
    isNativeAvailable && nativeModule && typeof nativeModule.openMusicSourceApp === 'function'
      ? nativeModule.openMusicSourceApp(packageName)
      : mockBridge.openMusicSourceApp(packageName),

  openNotificationListenerSettings: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.openNotificationListenerSettings()
      : mockBridge.openNotificationListenerSettings(),

  openBatteryOptimizationSettings: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.openBatteryOptimizationSettings()
      : mockBridge.openBatteryOptimizationSettings(),

  openOverlaySettings: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.openOverlaySettings()
      : mockBridge.openOverlaySettings(),

  setKeepScreenAwake: keepAwake =>
    isNativeAvailable && nativeModule
      ? nativeModule.setKeepScreenAwake(keepAwake)
      : mockBridge.setKeepScreenAwake(),

  setAutoRotate: autoRotate =>
    isNativeAvailable && nativeModule
      ? nativeModule.setAutoRotate(autoRotate)
      : mockBridge.setAutoRotate(),

  setForegroundServiceEnabled: enabled =>
    isNativeAvailable && nativeModule
      ? nativeModule.setForegroundServiceEnabled(enabled)
      : mockBridge.setForegroundServiceEnabled(),

  setActiveLyricsPayload: payloadJson =>
    isNativeAvailable && nativeModule
      ? nativeModule.setActiveLyricsPayload(payloadJson)
      : mockBridge.setActiveLyricsPayload(),

  syncSurfaceConfig: configJson =>
    isNativeAvailable && nativeModule
      ? nativeModule.syncSurfaceConfig(configJson)
      : mockBridge.syncSurfaceConfig(),

  openLockscreenLyricsPreview: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.openLockscreenLyricsPreview()
      : mockBridge.openLockscreenLyricsPreview(),

  refreshWidgets: () =>
    isNativeAvailable && nativeModule ? nativeModule.refreshWidgets() : mockBridge.refreshWidgets(),

  importCustomFontWithSaf: displayName =>
    isNativeAvailable && nativeModule
      ? nativeModule.importCustomFontWithSaf(displayName)
      : mockBridge.importCustomFontWithSaf(displayName),

  listCustomFonts: () =>
    isNativeAvailable && nativeModule ? nativeModule.listCustomFonts() : mockBridge.listCustomFonts(),

  deleteCustomFont: fontId =>
    isNativeAvailable && nativeModule
      ? nativeModule.deleteCustomFont(fontId)
      : mockBridge.deleteCustomFont(fontId),

  saveLyricsJson: (category, artist, songTitle, customFilename, jsonContent) =>
    isNativeAvailable && nativeModule
      ? nativeModule.saveLyricsJson(category, artist, songTitle, customFilename, jsonContent)
      : mockBridge.saveLyricsJson(category, artist, songTitle, customFilename, jsonContent),

  saveSourceFile: (category, artist, songTitle, sourceFilename, rawContent) =>
    isNativeAvailable && nativeModule && typeof nativeModule.saveSourceFile === 'function'
      ? nativeModule.saveSourceFile(category, artist, songTitle, sourceFilename, rawContent)
      : mockBridge.saveSourceFile(category, artist, songTitle, sourceFilename, rawContent),

  checkLyricsFileExists: (category, artist, songTitle, customFilename) =>
    isNativeAvailable && nativeModule
      ? nativeModule.checkLyricsFileExists(category, artist, songTitle, customFilename)
      : mockBridge.checkLyricsFileExists(category, artist, songTitle, customFilename),

  listLocalLyrics: () =>
    isNativeAvailable && nativeModule ? nativeModule.listLocalLyrics() : mockBridge.listLocalLyrics(),

  readLyricsJson: filePath =>
    isNativeAvailable && nativeModule
      ? nativeModule.readLyricsJson(filePath)
      : mockBridge.readLyricsJson(filePath),

  deleteLyricsJson: filePath =>
    isNativeAvailable && nativeModule
      ? nativeModule.deleteLyricsJson(filePath)
      : mockBridge.deleteLyricsJson(filePath),

  renameLyricsJson: (filePath, newFilename) =>
    isNativeAvailable && nativeModule
      ? nativeModule.renameLyricsJson(filePath, newFilename)
      : mockBridge.renameLyricsJson(filePath, newFilename),

  exportLyricsWithSaf: (suggestedFilename, jsonContent) =>
    isNativeAvailable && nativeModule
      ? nativeModule.exportLyricsWithSaf(suggestedFilename, jsonContent)
      : mockBridge.exportLyricsWithSaf(suggestedFilename, jsonContent),

  exportFileWithSaf: (suggestedFilename, content, mimeType) =>
    isNativeAvailable && nativeModule && typeof nativeModule.exportFileWithSaf === 'function'
      ? nativeModule.exportFileWithSaf(suggestedFilename, content, mimeType)
      : isNativeAvailable && nativeModule && mimeType === 'application/json'
      ? nativeModule.exportLyricsWithSaf(suggestedFilename, content)
      : mockBridge.exportFileWithSaf(suggestedFilename, content, mimeType),

  importLyricsWithSaf: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.importLyricsWithSaf()
      : mockBridge.importLyricsWithSaf(),

  pickLocalAudioWithSaf: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.pickLocalAudioWithSaf()
      : mockBridge.pickLocalAudioWithSaf(),

  localAudioControl: (action, value = 0) =>
    isNativeAvailable && nativeModule
      ? nativeModule.localAudioControl(action, value)
      : mockBridge.localAudioControl(action, value),

  getLocalAudioState: () =>
    isNativeAvailable && nativeModule
      ? nativeModule.getLocalAudioState()
      : mockBridge.getLocalAudioState(),

  onMusicSessionChanged(cb) {
    if (emitter) {
      const sub = emitter.addListener('MusicSessionChanged', cb);
      return () => sub.remove();
    }
    return mockBridge.onMusicSessionChanged(cb);
  },

  onAudioOutputChanged(cb) {
    if (emitter) {
      const sub = emitter.addListener('AudioOutputChanged', cb);
      return () => sub.remove();
    }
    return mockBridge.onAudioOutputChanged(cb);
  },
};
