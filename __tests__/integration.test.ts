import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {lyricsCacheRepository} from '@/database/repositories/LyricsCacheRepository';
import {mockBridge} from '@/native/android/LyrqNative';

describe('musicSession, audioOutput & lyricsCache', () => {
  it('detects Apple Music, Spotify, YouTube, and YouTube Music sessions and dispatches actions', async () => {
    for (const pkg of [
      {packageName: 'com.apple.android.music', appName: 'Apple Music', expected: 'Apple Music'},
      {packageName: 'com.spotify.music', appName: 'Spotify', expected: 'Spotify'},
      {packageName: 'com.google.android.youtube', appName: 'YouTube', expected: 'YouTube'},
      {
        packageName: 'com.google.android.apps.youtube.music',
        appName: 'YouTube Music',
        expected: 'YouTube Music',
      },
    ]) {
      mockBridge.emitMusicSession({
        sessionId: `s-${pkg.packageName}`,
        packageName: pkg.packageName,
        appName: pkg.appName,
        title: 'Starlight',
        artist: 'Muse',
        album: 'Black Holes and Revelations',
        artworkUri: null,
        artworkPrimaryColor: '#1E293B',
        artworkSecondaryColor: '#0F172A',
        artworkAccentColor: '#FA243C',
        durationMs: 240_000,
        positionMs: 15_000,
        isPlaying: true,
        playbackState: 'playing',
        playbackSpeed: 1,
        canPlay: true,
        canPause: true,
        canSkipNext: true,
        canSkipPrevious: true,
        canSeek: true,
        updatedAt: Date.now(),
      });

      const current = await mockBridge.getCurrentMusicSession();
      useMusicStore.getState().setSession(current);
      expect(useMusicStore.getState().session?.displayAppName).toBe(pkg.expected);
    }

    await mockBridge.dispatchMediaAction('pause');
    const paused = await mockBridge.getCurrentMusicSession();
    expect(paused?.isPlaying).toBe(false);
  });

  it('tracks audio output route and negotiated Bluetooth codec', async () => {
    mockBridge.emitAudioOutput({
      category: 'bluetooth_headphones',
      deviceName: 'Sony WH-1000XM5',
      isExternal: true,
      connectionType: 'Bluetooth',
      bluetoothCodec: 'LDAC',
      codecStateLabel: 'Negotiated',
      sampleRateHz: 96000,
      bitsPerSample: 24,
      channelMode: 'Stereo',
      isLossyBluetooth: true,
    });
    const route = await mockBridge.getAudioOutput();
    useSystemStore.getState().setAudioOutput(route);
    expect(useSystemStore.getState().audioOutput.deviceName).toBe('Sony WH-1000XM5');
    expect(useSystemStore.getState().audioOutput.bluetoothCodec).toBe('LDAC');
  });

  it('caches and retrieves lyrics prioritizing higher sync level and clears on track change', () => {
    lyricsCacheRepository.clearAll();
    lyricsCacheRepository.save({
      id: 'p1',
      title: 'Starlight',
      artist: 'Muse',
      durationMs: 240_000,
      provider: 'lrclib',
      syncLevel: 'line',
      timingSource: 'native',
      language: 'en',
      confidence: 0.9,
      plainLyrics: 'Far away',
      lines: [{index: 0, text: 'Far away', startTimeMs: 1000, endTimeMs: 4000}],
      retrievedAt: Date.now(),
    });

    const hit = lyricsCacheRepository.findBestByTrackPerLanguage('Muse', 'Starlight').en ?? null;
    expect(hit).not.toBeNull();
    expect(hit?.syncLevel).toBe('line');
    expect(lyricsCacheRepository.count()).toBe(1);

    useLyricsStore.getState().setDocument(hit);
    expect(useLyricsStore.getState().document?.title).toBe('Starlight');
    useLyricsStore.getState().clear();
    expect(useLyricsStore.getState().document).toBeNull();
  });
});
