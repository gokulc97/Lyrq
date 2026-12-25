import {CustomFontEntry} from '@/core/types';
import {
  LocalAudioLoadedPayload,
  LocalAudioStatePayload,
  LocalLyricsFileResult,
  LocalLyricsIndexNative,
  LyrqNativeInterface,
  MediaTransportAction,
  NativeAudioOutput,
  NativeMusicSession,
  NativePermissionStatus,
  NativeServiceDiagnostics,
} from './types';

export class MockLyrqNativeBridge implements LyrqNativeInterface {
  private musicListeners = new Set<(s: NativeMusicSession | null) => void>();
  private audioListeners = new Set<(o: NativeAudioOutput) => void>();
  private currentSession: NativeMusicSession | null = null;
  private currentAudioOutput: NativeAudioOutput = {
    category: 'phone_speaker',
    deviceName: 'Phone Speaker',
    isExternal: false,
    connectionType: 'Built-in Speaker',
  };
  private localFiles = new Map<string, {category: 'Downloads' | 'Created' | 'Exports'; json: string}>();
  private localSourceFiles = new Map<string, string>();
  private customFonts = new Map<string, CustomFontEntry>();
  private localAudioState: LocalAudioStatePayload = {
    loaded: false,
    uri: null,
    isPlaying: false,
    positionMs: 0,
    durationMs: 0,
    speed: 1,
  };

  async startMonitoring(): Promise<boolean> {
    return true;
  }

  async stopMonitoring(): Promise<boolean> {
    return true;
  }

  async getCurrentMusicSession(): Promise<NativeMusicSession | null> {
    return this.currentSession;
  }

  async getAudioOutput(): Promise<NativeAudioOutput> {
    return this.currentAudioOutput;
  }

  async getPermissionStatus(): Promise<NativePermissionStatus> {
    return {
      notificationListener: false,
      listenerConnected: false,
      postNotifications: true,
      bluetoothConnect: true,
      batteryOptimizationExempt: false,
      overlayPermission: false,
      fullScreenIntent: true,
    };
  }

  async getServiceDiagnostics(): Promise<NativeServiceDiagnostics> {
    return {
      isBackgroundServiceRunning: false,
      isFloatingOverlayRunning: false,
      activeWidgetCount: 0,
      isScreenLocked: false,
      isScreenOn: true,
      activeMediaApp: this.currentSession?.appName ?? 'None',
      recentLogs: [],
    };
  }

  async dispatchMediaAction(action: MediaTransportAction, seekPositionMs = 0): Promise<boolean> {
    if (!this.currentSession) return false;
    if (action === 'play') {
      this.emitMusicSession({...this.currentSession, isPlaying: true, playbackState: 'playing', updatedAt: Date.now()});
    } else if (action === 'pause') {
      this.emitMusicSession({...this.currentSession, isPlaying: false, playbackState: 'paused', updatedAt: Date.now()});
    } else if (action === 'seekTo') {
      this.emitMusicSession({...this.currentSession, positionMs: seekPositionMs, updatedAt: Date.now()});
    }
    return true;
  }

  async openMusicSourceApp(packageName?: string | null): Promise<boolean> {
    return Boolean(packageName || this.currentSession?.packageName);
  }

  async openNotificationListenerSettings(): Promise<boolean> {
    return true;
  }

  async openBatteryOptimizationSettings(): Promise<boolean> {
    return true;
  }

  async openOverlaySettings(): Promise<boolean> {
    return true;
  }

  async setKeepScreenAwake(): Promise<boolean> {
    return true;
  }

  async setAutoRotate(): Promise<boolean> {
    return true;
  }

  async setForegroundServiceEnabled(): Promise<boolean> {
    return true;
  }

  async setActiveLyricsPayload(): Promise<boolean> {
    return true;
  }

  async syncSurfaceConfig(): Promise<boolean> {
    return true;
  }

  async openLockscreenLyricsPreview(): Promise<boolean> {
    return true;
  }

  async refreshWidgets(): Promise<boolean> {
    return true;
  }

  async importCustomFontWithSaf(displayName: string): Promise<CustomFontEntry | null> {
    const id = `custom_${Date.now()}`;
    const entry: CustomFontEntry = {
      id,
      name: displayName.trim() || 'Custom Font',
      nativeFontName: id,
      filePath: `mock://fonts/${id}.ttf`,
      extension: 'ttf',
      addedAt: Date.now(),
    };
    this.customFonts.set(id, entry);
    return entry;
  }

  async listCustomFonts(): Promise<CustomFontEntry[]> {
    return Array.from(this.customFonts.values());
  }

  async deleteCustomFont(fontId: string): Promise<boolean> {
    return this.customFonts.delete(fontId);
  }

  async saveLyricsJson(
    category: 'Downloads' | 'Created' | 'Exports',
    artist: string,
    songTitle: string,
    customFilename: string | null,
    jsonContent: string,
  ): Promise<LocalLyricsFileResult> {
    const rawName = customFilename || songTitle || 'Untitled';
    const name = rawName.toLowerCase().endsWith('.json') ? rawName : `${rawName}.json`;
    const filePath = `mock://Lyrq/Lyrics/${category}/${artist}/${name}`;
    this.localFiles.set(filePath, {category, json: jsonContent});
    return {filePath, filename: name, category};
  }

  async saveSourceFile(
    category: 'Downloads' | 'Created' | 'Exports',
    artist: string,
    songTitle: string,
    sourceFilename: string,
    rawContent: string,
  ): Promise<LocalLyricsFileResult> {
    const name = sourceFilename || `${songTitle || 'Untitled'}.lrc`;
    const filePath = `mock://Lyrq/Lyrics/${category}/${artist}/${name}`;
    const stem = filePath.replace(/\.[^.]+$/, '');
    for (const path of this.localSourceFiles.keys()) {
      if (path.replace(/\.[^.]+$/, '') === stem) this.localSourceFiles.delete(path);
    }
    this.localSourceFiles.set(filePath, rawContent);
    return {filePath, filename: name, category};
  }

  async checkLyricsFileExists(
    category: 'Downloads' | 'Created' | 'Exports',
    artist: string,
    songTitle: string,
    customFilename: string | null,
  ): Promise<boolean> {
    const name = (customFilename || songTitle || 'Untitled').replace(/\.json$/i, '') + '.json';
    const filePath = `mock://Lyrq/Lyrics/${category}/${artist}/${name}`;
    return this.localFiles.has(filePath) || this.findMockSourceForJson(filePath) !== null;
  }

  async listLocalLyrics(): Promise<LocalLyricsIndexNative[]> {
    const list: LocalLyricsIndexNative[] = [];
    this.localFiles.forEach((entry, filePath) => {
      try {
        const parsed = JSON.parse(entry.json);
        list.push({
          durationMs: parsed.metadata?.durationMs,
          userProtected: Boolean(parsed.metadata?.userSelected ||
            parsed.sync?.timingSource === 'manually_verified' || parsed.processing?.manualCorrectionsCount > 0),
          documentId: parsed.documentId ?? filePath,
          filePath,
          category: entry.category,
          filename: filePath.split('/').pop() ?? 'lyrics.json',
          title: parsed.metadata?.title ?? 'Untitled',
          artist: parsed.metadata?.artist ?? 'Unknown',
          album: parsed.metadata?.album ?? '',
          provider: parsed.metadata?.provider ?? 'manual',
          syncStatus: parsed.sync?.status ?? 'not_synchronized',
          sourceSyncLevel:
            parsed.processing?.conversionSummary?.analyzedSourceLevel ??
            parsed.processing?.originalImportedSnapshot?.syncLevel ??
            undefined,
          language: parsed.metadata?.language ?? 'und',
          originalFormat: parsed.metadata?.originalFormat ?? '',
          sourceTrackId: parsed.metadata?.sourceTrackId ?? undefined,
          sourceType: parsed.metadata?.sourceType ?? 'downloaded',
          autoDownloaded: Boolean(parsed.metadata?.autoDownloaded),
          sourceFilePath: this.findMockSourceForJson(filePath),
          hasEstimatedTiming: parsed.sync?.timingSource === 'estimated',
          hasVerifiedTiming:
            parsed.sync?.timingSource === 'manually_verified' ||
            parsed.sync?.timingSource === 'provider',
          updatedAt: parsed.metadata?.updatedAt ?? '',
        });
      } catch {
        // Ignore malformed mock entry
      }
    });
    return list;
  }

  private findMockSourceForJson(jsonPath: string): string | null {
    const dir = jsonPath.split('/').slice(0, -1).join('/') + '/';
    const stem = (jsonPath.split('/').pop() ?? '').replace(/\.json$/i, '');
    for (const key of this.localSourceFiles.keys()) {
      if (key.startsWith(dir)) {
        const fname = key.slice(dir.length);
        if (fname.replace(/\.(lrc|ttml|yrc|ya?ml|txt|source-json)$/i, '') === stem) return key;
      }
    }
    return null;
  }

  async readLyricsJson(filePath: string): Promise<string | null> {
    return this.localFiles.get(filePath)?.json ?? null;
  }

  async deleteLyricsJson(filePath: string): Promise<boolean> {
    if (!this.localFiles.has(filePath)) return false;
    const comp = this.findMockSourceForJson(filePath);
    if (comp) this.localSourceFiles.delete(comp);
    return this.localFiles.delete(filePath);
  }

  async renameLyricsJson(filePath: string, newFilename: string): Promise<LocalLyricsFileResult | null> {
    const existing = this.localFiles.get(filePath);
    if (!existing) return null;
    const dir = filePath.split('/').slice(0, -1).join('/');
    const cleanStem = newFilename.replace(/\.json$/i, '');
    const clean = `${cleanStem}.json`;
    const nextPath = `${dir}/${clean}`;
    if (nextPath !== filePath && (this.localFiles.has(nextPath) || this.findMockSourceForJson(nextPath))) return null;
    this.localFiles.delete(filePath);
    this.localFiles.set(nextPath, existing);
    const comp = this.findMockSourceForJson(filePath);
    if (comp) {
      const compContent = this.localSourceFiles.get(comp);
      const ext = comp.split('.').pop();
      this.localSourceFiles.delete(comp);
      if (compContent !== undefined && ext) {
        this.localSourceFiles.set(`${dir}/${cleanStem}.${ext}`, compContent);
      }
    }
    return {filePath: nextPath, filename: clean};
  }

  async exportLyricsWithSaf(suggestedFilename: string, _jsonContent: string): Promise<string | null> {
    return `mock://saf/${suggestedFilename}`;
  }

  async exportFileWithSaf(
    suggestedFilename: string,
    _content: string,
    _mimeType: string,
  ): Promise<string | null> {
    return `mock://saf/${suggestedFilename}`;
  }

  async importLyricsWithSaf(): Promise<string | null> {
    return null;
  }

  async pickLocalAudioWithSaf(): Promise<LocalAudioLoadedPayload | null> {
    const peaks = Array.from({length: 60}, (_, i) => 0.25 + 0.65 * Math.abs(Math.sin(i * 0.45)));
    this.localAudioState = {
      loaded: true,
      uri: 'mock://audio/track.mp3',
      isPlaying: false,
      positionMs: 0,
      durationMs: 180_000,
      speed: 1,
    };
    return {uri: 'mock://audio/track.mp3', durationMs: 180_000, peaks};
  }

  async localAudioControl(
    action: 'play' | 'pause' | 'seekTo' | 'speed' | 'release',
    value = 0,
  ): Promise<LocalAudioStatePayload> {
    if (action === 'play') this.localAudioState = {...this.localAudioState, isPlaying: true};
    if (action === 'pause') this.localAudioState = {...this.localAudioState, isPlaying: false};
    if (action === 'seekTo') this.localAudioState = {...this.localAudioState, positionMs: value};
    if (action === 'speed') this.localAudioState = {...this.localAudioState, speed: value};
    if (action === 'release') this.localAudioState = {...this.localAudioState, loaded: false, isPlaying: false};
    return this.localAudioState;
  }

  async getLocalAudioState(): Promise<LocalAudioStatePayload> {
    return this.localAudioState;
  }

  emitMusicSession(session: NativeMusicSession | null): void {
    this.currentSession = session;
    this.musicListeners.forEach(cb => cb(session));
  }

  emitAudioOutput(output: NativeAudioOutput): void {
    this.currentAudioOutput = output;
    this.audioListeners.forEach(cb => cb(output));
  }

  onMusicSessionChanged(cb: (s: NativeMusicSession | null) => void): () => void {
    this.musicListeners.add(cb);
    return () => this.musicListeners.delete(cb);
  }

  onAudioOutputChanged(cb: (o: NativeAudioOutput) => void): () => void {
    this.audioListeners.add(cb);
    return () => this.audioListeners.delete(cb);
  }
}
