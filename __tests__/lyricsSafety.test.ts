import {useLyricsStore} from '@/app/store/useLyricsStore';
import {capturePlayback, useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {computeContrastRatio} from '@/core/theme/themes';
import {lyricsCacheRepository} from '@/database/repositories/LyricsCacheRepository';
import {fromCanonicalToLyricsDocument} from '@/features/lyrics/canonical/lyricsJsonParser';
import {lyricInks} from '@/features/lyrics/components/LyricColors';
import {lyricsDiscoveryEngine} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {lyricsDocumentService} from '@/features/lyrics/services/lyricsDocumentService';
import {lyricsDownloadService} from '@/features/lyrics/services/lyricsDownloadService';
import {lyricsLocalStorageService as library} from '@/features/lyrics/services/lyricsLocalStorageService';
import {lyricsSearchService} from '@/features/lyrics/services/lyricsSearchService';
import {sameRecording} from '@/features/lyrics/services/trackSessionMatcher';
import {LyrqNative} from '@/native/android/LyrqNative';
import {NativeMusicSession} from '@/native/android/types';

const artist = 'Demo Singer';
function documentFor(title: string, language = 'en', durationMs = 95000, album = 'Studio') {
  return lyricsDocumentService.createManualDocument({
    artist, title, durationMs, language, album,
    lyricsText: language === 'ta' ? 'தமிழ்' : 'Sample text',
  });
}

function session(title: string): NativeMusicSession {
  return {
    artist, title, sessionId: 'one-player', packageName: 'player', appName: 'Player',
    album: 'Studio', durationMs: 95000, positionMs: 1000, updatedAt: Date.now(),
    artworkUri: null, isPlaying: true, playbackState: 'playing', playbackSpeed: 1,
    canPlay: true, canPause: true, canSkipNext: true, canSkipPrevious: true, canSeek: true,
  };
}

afterEach(() => {
  jest.restoreAllMocks();
  useLyricsStore.getState().clear();
  useMusicStore.getState().setSession(null);
});

it('shares the cold scan, reads matching JSON once and never deletes during lookup', async () => {
  const files = [
    documentFor('Orbit'), documentFor('Orbit'), documentFor('Orbit Again'),
    documentFor('Orbit (Live)'), documentFor('Orbit', 'en', 214000),
    documentFor('Orbit', 'en', 95000, 'Acoustic'),
    documentFor('Untitled', 'ta'), documentFor('Untitled', 'en'),
  ];
  for (const [i, doc] of files.entries()) {
    if (doc.metadata.title === 'Untitled') doc.metadata.language = 'und';
    await LyrqNative.saveLyricsJson('Created', artist, doc.metadata.title, 'legacy' + i + '.json', JSON.stringify(doc));
  }
  const scan = jest.spyOn(LyrqNative, 'listLocalLyrics');
  const read = jest.spyOn(LyrqNative, 'readLyricsJson');
  const remove = jest.spyOn(LyrqNative, 'deleteLyricsJson');
  const [, rows] = await Promise.all([library.warmCache(), library.listAll(), library.warmCache()]);
  expect(rows).toHaveLength(7);
  expect(rows.filter(row => row.title === 'Untitled')).toHaveLength(2);
  expect(read).not.toHaveBeenCalled();
  const match = () => library.findAllForTrack(artist, 'Orbit', 'Studio', 95000);
  const [matches] = await Promise.all([match(), match()]);
  expect(matches.map(m => m.indexItem.filename).sort()).toEqual(['legacy0.json', 'legacy1.json']);
  await match();
  await library.listAll();
  expect(scan).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledTimes(2);
  expect(remove).not.toHaveBeenCalled();
  expect(await LyrqNative.listLocalLyrics()).toHaveLength(files.length);
});

it('recognizes equivalent featured credits without discarding version tags', () => {
  const player = {title: 'Orbit (feat. Guest)', artist};
  const provider = {title: 'Orbit', artist: artist + ', Guest'};
  expect(sameRecording(player, provider)).toBe(true);
  expect(sameRecording(player, {...provider, artist: artist + ', Another'})).toBe(false);
  expect(sameRecording(player, {...provider, title: 'Orbit (Live)'})).toBe(false);
});

it('keeps both languages and sources when renaming or removing a shorter stem', async () => {
  const a = await library.saveDocument(documentFor('Leo', 'ta'), 'Downloads', 'Leo.json');
  const b = await library.saveDocument(documentFor('Leo'), 'Downloads', 'Leo_EN.json');
  const src = await library.saveSourceFile('Downloads', artist, 'Leo', 'Leo_EN.lrc', 'English');
  await library.saveSourceFile('Downloads', artist, 'Leo', 'Leo.ttml', 'Tamil');
  expect(await library.renameDocument(a.filePath, 'Leo_EN')).toBeNull();
  const renamed = await library.renameDocument(a.filePath, 'Leo_TA');
  expect(renamed).toBeTruthy();
  expect((await LyrqNative.listLocalLyrics()).find(row => row.filePath === renamed!.filePath)?.sourceFilePath)
    .toContain('Leo_TA.ttml');
  await library.renameDocument(renamed!.filePath, 'Leo');
  expect(await library.deleteDocument(a.filePath)).toBe(true);
  expect((await LyrqNative.listLocalLyrics()).find(row => row.filePath === b.filePath)?.sourceFilePath)
    .toBe(src.filePath);
  expect((await library.findAllForTrack(artist, 'Leo')).map(m => m.canonical.metadata.language)).toEqual(['en']);
});

it('does not overwrite another recording or trust a stale language path on simultaneous saves', async () => {
  const old = await library.saveUniqueForTrackLanguage(documentFor('Again', 'en', 214000));
  const raw = await LyrqNative.readLyricsJson(old.filePath);
  const save = (lang: string) => library.saveUniqueForTrackLanguage(
    documentFor('Again', lang), 'Downloads', {existingFilePath: old.filePath},
  );
  const [ta, en] = await Promise.all([save('ta'), save('en')]);
  expect(new Set([old.filePath, ta.filePath, en.filePath]).size).toBe(3);
  expect(await LyrqNative.readLyricsJson(old.filePath)).toBe(raw);
  const replacement = await library.saveUniqueForTrackLanguage(
    documentFor('Again'), 'Downloads', {existingFilePath: ta.filePath},
  );
  expect(replacement.filePath).toBe(en.filePath);
  expect((await library.loadDocument(ta.filePath))?.metadata.language).toBe('ta');
});

it('keeps manual edits even if discovery began before the manual save', async () => {
  const edited = documentFor('Edited');
  edited.processing.manualCorrectionsCount = 2;
  const saved = await library.saveUniqueForTrackLanguage(edited, 'Created');
  const online = fromCanonicalToLyricsDocument(documentFor('Edited'));
  const result = await lyricsDownloadService.downloadProviderDocument(online, {autoDownloaded: true});
  expect(result.filePath).toBe(saved.filePath);
  expect(result.canonical.documentId).toBe(edited.documentId);
  expect(await library.findAllForTrack(artist, 'Edited')).toHaveLength(1);
});

it('ignores late provider progress and results even after switching away and back', async () => {
  const original = session('Late');
  useMusicStore.getState().setSession(original);
  const current = capturePlayback();
  useMusicStore.getState().setSession({...original, positionMs: 2000});
  expect(current()).toBe(true);
  const late = fromCanonicalToLyricsDocument(documentFor(original.title));
  const payload = jest.spyOn(LyrqNative, 'setActiveLyricsPayload');
  jest.spyOn(lyricsDiscoveryEngine, 'discover').mockImplementationOnce(async (_, options) => {
    useMusicStore.getState().setSession(session('Different'));
    useMusicStore.getState().setSession(original);
    options?.onProgress?.(late);
    return {document: late, candidatesChecked: 1, fromCache: false};
  });
  await useLyricsStore.getState().fetchForTrack(original);
  expect(current()).toBe(false);
  expect(useLyricsStore.getState().document).toBeNull();
  expect(payload.mock.calls.filter(([value]) => value !== null)).toHaveLength(0);
});

it('keeps a language selected while a background download is saving', async () => {
  const title = 'Background';
  for (const lang of ['en', 'ta']) {
    const disk = documentFor(title, lang);
    disk.metadata.sourceType = 'downloaded';
    disk.metadata.autoDownloaded = true;
    await library.saveUniqueForTrackLanguage(disk);
  }
  useSettingsStore.getState().updateSettings({defaultLyricsLanguage: 'en'});
  useMusicStore.getState().setSession(session(title));
  const extra = documentFor(title, 'fr');
  const online = fromCanonicalToLyricsDocument(extra);
  jest.spyOn(lyricsDiscoveryEngine, 'discover').mockResolvedValueOnce({
    document: online, documentsByLanguage: {fr: online}, candidatesChecked: 1, fromCache: false,
  });
  jest.spyOn(lyricsCacheRepository, 'save').mockImplementation(() => {});
  let finish!: () => void;
  const pause = new Promise<void>(resolve => { finish = resolve; });
  const save = jest.spyOn(lyricsDownloadService, 'downloadProviderDocument').mockImplementationOnce(async () => {
    await pause;
    return {canonical: extra, filename: 'fr.json', filePath: '/fr.json'};
  });
  await useLyricsStore.getState().fetchForTrack(session(title));
  expect(save).toHaveBeenCalled();
  expect(useLyricsStore.getState().activeLanguage).toBe('en');
  useLyricsStore.getState().switchActiveLanguage('ta');
  finish();
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  const state = useLyricsStore.getState();
  expect(state.documentsByLanguage.fr).toBeDefined();
  expect(state.activeLanguage).toBe('ta');
  expect(state.document?.language).toBe('ta');
  expect(state.libraryFilePath).toBe(state.libraryFilePathsByLanguage.ta);
});

it.each(['#FFFFFF', '#101114', '#0A84FF', '#18DD72'])('keeps color words readable without glow on %s', bg => {
  const hits = lyricInks('White black yellow red வெள்ளை மஞ்சள்', bg);
  expect(hits).toHaveLength(6);
  for (const {ink} of hits) {
    expect(computeContrastRatio(String(ink.color), bg)).toBeGreaterThanOrEqual(4.5);
    expect(ink.textShadowRadius).toBe(0);
    expect(ink.textShadowColor).toBe('transparent');
  }
});

it('finds saved languages through manual search offline without downloading or rewriting them', async () => {
  const title = 'OfflineSearch';
  const ta = await library.saveUniqueForTrackLanguage(documentFor(title, 'ta'), 'Created');
  const en = await library.saveUniqueForTrackLanguage(documentFor(title), 'Downloads');
  jest.spyOn(lyricsSearchService, 'getAllProviders').mockReturnValue([]);
  const save = jest.spyOn(LyrqNative, 'saveLyricsJson');
  const download = jest.spyOn(lyricsDownloadService, 'downloadProviderDocument');
  const [card] = await lyricsSearchService.searchAllProviders({
    artist, title, album: 'Studio', durationMs: 95000,
  }, jest.fn());
  expect(card).toMatchObject({providerId: 'library', status: 'found'});
  expect(card!.items.map(item => item.libraryFilePath).sort()).toEqual([ta.filePath, en.filePath].sort());
  expect(save).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
});
