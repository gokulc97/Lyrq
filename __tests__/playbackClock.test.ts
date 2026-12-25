import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {fromLyricsDocumentToCanonical} from '@/features/lyrics/canonical/lyricsJsonParser';
import {lyricsDiscoveryEngine} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {LyricsDocument} from '@/features/lyrics/models/lyrics';
import {lyricsDownloadService} from '@/features/lyrics/services/lyricsDownloadService';
import {lyricsLocalStorageService} from '@/features/lyrics/services/lyricsLocalStorageService';
import {startLyricsPlaybackClock} from '@/features/music/services/lyricsPlaybackClock';
import * as bridge from '@/native/android/LyrqNative';
import {NativeMusicSession} from '@/native/android/types';

const song = {artist: 'Studio', title: 'Marker', album: 'Tests', durationMs: 12000};
function sample(positionMs: number, patch: Partial<NativeMusicSession> = {}): NativeMusicSession {
  return {
    ...song, positionMs, updatedAt: Date.now(), playbackSpeed: 1, isPlaying: true,
    playbackState: 'playing', sessionId: 'one', appName: 'Player', packageName: 'player',
    canPlay: true, canPause: true, canSkipNext: true, canSkipPrevious: true, canSeek: true,
    artworkUri: null, ...patch,
  };
}

function lyrics(title = song.title): LyricsDocument {
  return {
    ...song, title, id: title, language: 'en', provider: 'custom', syncLevel: 'line',
    confidence: 1, retrievedAt: Date.now(), timingSource: 'native',
    plainLyrics: 'Marker 0\nMarker 1\nMarker 2\nMarker 3',
    lines: [0, 1037, 2050, 4500].map((startTimeMs, index) => ({
      text: 'Marker ' + index, index, startTimeMs, endTimeMs: startTimeMs + 900,
    })),
  };
}

let stop: (() => void) | undefined;
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(100000);
  jest.spyOn(bridge, 'readPlaybackSnapshot').mockResolvedValue(null);
  useSettingsStore.getState().updateSettings({
    lyricsSyncOffsetMs: 0, lyricsDisplayMode: 'line', preferredSyncMode: 'line',
  });
});

afterEach(() => {
  stop?.();
  stop = undefined;
  useLyricsStore.getState().clear();
  useMusicStore.getState().setSession(null);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('compares samples at equal clock times, filters frame jitter and accepts a real correction', () => {
  const {setSession, tickPosition} = useMusicStore.getState();
  const start = Date.now();
  setSession(sample(5000));
  jest.advanceTimersByTime(250);
  // The second event took 200 ms to arrive and is only 8 ms behind prediction.
  setSession(sample(5042, {updatedAt: start + 50}));
  expect(useMusicStore.getState().interpolatedPositionMs).toBe(5250);
  setSession(sample(4950));
  expect(useMusicStore.getState().interpolatedPositionMs).toBe(4950);
  setSession(sample(5100, {updatedAt: start + 100}));
  expect(useMusicStore.getState().interpolatedPositionMs).toBe(4950);
  jest.advanceTimersByTime(100);
  tickPosition();
  expect(useMusicStore.getState().interpolatedPositionMs).toBe(5050);
});

it('holds during buffering and resumes on the exact line boundary at the new speed', () => {
  const {setSession} = useMusicStore.getState();
  stop = startLyricsPlaybackClock();
  setSession(sample(1000, {playbackState: 'buffering'}));
  useLyricsStore.getState().setDocument(lyrics(), 'line');
  jest.advanceTimersByTime(1800);
  expect(useLyricsStore.getState().lastPositionMs).toBe(1000);
  setSession(sample(1000, {playbackSpeed: 1.5}));
  jest.advanceTimersByTime(24);
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(0);
  jest.advanceTimersByTime(1);
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(1);
});

it('applies signed offset once at zero, while paused and after seeking without shifting audio', () => {
  stop = startLyricsPlaybackClock();
  const {setSession} = useMusicStore.getState();
  const {updateSettings} = useSettingsStore.getState();
  updateSettings({lyricsSyncOffsetMs: -25});
  setSession(sample(0));
  useLyricsStore.getState().setDocument(lyrics(), 'line');
  expect(useLyricsStore.getState().lastPositionMs).toBe(-25);
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(-1);
  jest.advanceTimersByTime(25);
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(0);
  setSession(sample(2050, {isPlaying: false, playbackState: 'paused'}));
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(1);
  updateSettings({lyricsSyncOffsetMs: 25});
  expect(useLyricsStore.getState().lastPositionMs).toBe(2075);
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(2);
  jest.advanceTimersByTime(1500);
  expect(useMusicStore.getState().interpolatedPositionMs).toBe(2050);
  updateSettings({lyricsSyncOffsetMs: 0});
  setSession(sample(900));
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(0);
});

it('rechecks Android when lyrics arrive and discards an older read after a seek', async () => {
  const {setSession} = useMusicStore.getState();
  setSession(sample(2120));
  stop = startLyricsPlaybackClock();
  jest.mocked(bridge.readPlaybackSnapshot).mockResolvedValueOnce(sample(1950));
  useLyricsStore.getState().setDocument(lyrics(), 'line');
  await Promise.resolve();
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(1);
  let complete!: (session: NativeMusicSession) => void;
  jest.mocked(bridge.readPlaybackSnapshot).mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
  useLyricsStore.getState().setDocument(lyrics(), 'line');
  setSession(sample(6200));
  complete(sample(1920));
  await Promise.resolve();
  expect(useLyricsStore.getState().lastPositionMs).toBe(6200);
  expect(bridge.readPlaybackSnapshot).toHaveBeenCalledTimes(2);
});

it('ignores a refresh for a different recording and a result received after shutdown', async () => {
  const {setSession} = useMusicStore.getState();
  setSession(sample(4900));
  stop = startLyricsPlaybackClock();
  jest.mocked(bridge.readPlaybackSnapshot).mockResolvedValueOnce(sample(0, {title: 'Other recording'}));
  useLyricsStore.getState().setDocument(lyrics(), 'line');
  await Promise.resolve();
  expect(useMusicStore.getState().session?.title).toBe(song.title);
  jest.mocked(bridge.readPlaybackSnapshot).mockResolvedValueOnce(sample(800));
  useLyricsStore.getState().setDocument(lyrics(), 'line');
  stop();
  await Promise.resolve();
  jest.advanceTimersByTime(1000);
  expect(useLyricsStore.getState().lastPositionMs).toBe(4900);
});

it('uses a live position for provider progress, after saving and again on a Library hit', async () => {
  const title = 'First arrival';
  const doc = lyrics(title);
  const canonical = fromLyricsDocumentToCanonical(doc, 'downloaded');
  useMusicStore.getState().setSession(sample(990, {title}));
  useSettingsStore.getState().updateSettings({lyricsSyncOffsetMs: -50});
  const discover = jest.spyOn(lyricsDiscoveryEngine, 'discover').mockImplementationOnce(async (_, options) => {
    jest.advanceTimersByTime(120);
    options?.onProgress?.(doc);
    return {document: doc, fromCache: false, candidatesChecked: 1};
  });
  let progressPosition: number | undefined;
  jest.spyOn(lyricsDownloadService, 'downloadProviderDocument').mockImplementationOnce(async () => {
    progressPosition = useLyricsStore.getState().lastPositionMs;
    jest.advanceTimersByTime(1050);
    return {canonical, filename: 'test.json', filePath: '/test.json'};
  });
  await useLyricsStore.getState().fetchForTrack({...song, title});
  expect(progressPosition).toBe(1060);
  expect(useLyricsStore.getState().lastPositionMs).toBe(2110);
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(2);
  useLyricsStore.getState().clear();
  canonical.metadata.sourceType = 'created';
  await lyricsLocalStorageService.saveUniqueForTrackLanguage(canonical, 'Created');
  jest.advanceTimersByTime(2500);
  await useLyricsStore.getState().fetchForTrack({...song, title});
  expect(useLyricsStore.getState().fromCache).toBe(true);
  expect(useLyricsStore.getState().lastPositionMs).toBe(4610);
  expect(useLyricsStore.getState().syncState.lineIndex).toBe(3);
  expect(discover).toHaveBeenCalledTimes(1);
});
