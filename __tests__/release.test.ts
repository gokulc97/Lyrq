import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {restoreLyricsStyle, restorePresentation} from '@/core/utils/lyricsSettingsMigration';
import {nativeLyricsLines} from '@/features/lyrics/synchronization/nativeLyricsLines';
import {buildTrackKey} from '@/core/utils/textNormalize';
import {buildChatConversation} from '@/features/lyrics/components/chatConversationModel';
import {parseLrc} from '@/features/lyrics/engine/lrcParser';
import {parseTtml} from '@/features/lyrics/engine/ttmlParser';
import {parseYrc} from '@/features/lyrics/engine/yrcParser';
import {
  lyricsDiscoveryEngine,
  DiscoveryResult,
} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {LyricsDocument} from '@/features/lyrics/models/lyrics';
import {LiriQoProvider} from '@/features/lyrics/providers/LiriQoProvider';
import {LrclibProvider} from '@/features/lyrics/providers/LrclibProvider';
import {resolveLyricsHierarchyForDisplay} from '@/features/lyrics/synchronization/lyricsHierarchyResolver';
import {startPreview, stopPreview} from '@/features/lyrics/services/previewTrack';
import {LyrqNative} from '@/native/android/LyrqNative';

const song = {artist: 'North', title: 'River', durationMs: 210000};
const elrc = '[00:01.00]<00:01.00>Ri<00:01.40>ver <00:02.00>side<00:02.80>';
const doc: LyricsDocument = {
  ...song,
  ...parseLrc(elrc),
  id: 'track1',
  language: 'en',
  provider: 'embedded',
  timingSource: 'native',
  confidence: 1,
  retrievedAt: Date.now(),
};

afterEach(() => {
  jest.restoreAllMocks();
  stopPreview();
  useLyricsStore.getState().clear();
});

it('retains ELRC syllables and the end marker across global offsets and repeated timestamps', () => {
  const result = parseLrc(elrc.replace(']<', '][00:10.00]<') + '\n[offset:+120]');
  expect(result.syncLevel).toBe('syllable');
  const repeat = result.lines[1]!;
  expect(repeat.text).toBe('River side');
  expect(repeat.words![0]!.syllables!.map((s) => s.startTimeMs)).toEqual([10120, 10520]);
  expect(repeat.endTimeMs).toBe(11920);
  expect(resolveLyricsHierarchyForDisplay(doc, 'syllable').hasEstimatedTimings).toBe(false);
  expect(parseLrc('[00:04.00]<00:04.50>a<00:04.25>b').syncLevel).toBe('line');
});

it('preserves TTML millisecond spans and punctuation around YRC text', () => {
  const parsed = parseTtml(
    '<p><span begin="800ms" end="1s">Ri</span><span begin="1s" end="1400ms">ver</span></p>',
  );
  expect(parsed.lines[0]).toMatchObject({text: 'River', startTimeMs: 800, endTimeMs: 1400});
  expect(parseYrc('[1000,2000](1000,500,0)(Hey)(1600,500,0) you').plainLyrics).toBe('(Hey) you');
});

it('matches video metadata and preserves Tamil vowel signs', () => {
  expect(buildTrackKey('North - Topic', 'River (Official Music Video)')).toBe('north::river');
  expect(buildTrackKey('North', 'With You')).toBe('north::with you');
  expect(buildTrackKey('North', 'காலம்')).not.toBe(buildTrackKey('North', 'கலம்'));
});

it('upgrades an LRCLIB word hit with a richer response under the same ID', async () => {
  const item = {id: 10, artistName: song.artist, trackName: song.title, duration: 210};
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(
    async (input) =>
      ({
        ok: true,
        json: async () =>
          String(input).includes('/get?')
            ? {...item, syncedLyrics: '[00:01.00]<00:01.00>River <00:02.00>side'}
            : [{...item, syncedLyrics: elrc}],
      }) as Response,
  );
  const results = await new LrclibProvider().search(song);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(results[0]?.syncLevel).toBe('syllable');
});

it('skips NetEase credit headers without shifting the first sung line', () => {
  const result = lyricsDiscoveryEngine.materializeAndValidate({
    ...song, id: 'netease:77', provider: 'netease', syncLevel: 'line',
    syncedLyrics: '[00:00.00]作词 : North\n[00:01.00]作曲：North\n[00:36.00]River side\n[00:41.00]On my way',
  }, 1, song.durationMs);
  expect(result?.lines[0]).toMatchObject({text: 'River side', startTimeMs: 36000});
});

it('keeps multiword LiriQo timings within the first ten seconds intact', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      primary: {
        lines: [
          {
            text: 'River side',
            speakerId: 'v2',
            textAlign: 'right',
            startTime: 1000,
            endTime: 2800,
            syllables: [
              {text: 'Ri', startTime: 1000, endTime: 1410},
              {text: 'ver', startTime: 1410, endTime: 2000},
              {text: 'side', startTime: 2000, endTime: 2800},
            ],
          },
        ],
      },
    }),
  } as Response);
  const provider = new LiriQoProvider();
  provider.configure('https://example.test');
  const result = (await provider.search(song))[0]!;
  expect(result.syllableLines![0]).toMatchObject({speakerId: 'v2', textAlign: 'right'});
  expect(result.syllableLines![0]!.words!.map((w) => w.text)).toEqual(['River', 'side']);
  expect(result.syllableLines![0]!.words![0]!.syllables![1]!.startTimeMs).toBe(1410);
});

it('ignores old searches after a skip or manual choice', async () => {
  let finish!: (r: DiscoveryResult) => void;
  jest
    .spyOn(lyricsDiscoveryEngine, 'discover')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({document: doc, candidatesChecked: 1, fromCache: false});
  const old = useLyricsStore.getState().fetchForTrack({...song, title: 'Old'});
  await useLyricsStore.getState().fetchForTrack(song);
  finish({document: null, candidatesChecked: 0, fromCache: false});
  await old;
  expect(useLyricsStore.getState().document?.title).toBe('River');
});

it('shares the selected presentation and deterministic chat sides with Android', () => {
  const config = jest.spyOn(LyrqNative, 'syncSurfaceConfig');
  const payload = jest.spyOn(LyrqNative, 'setActiveLyricsPayload');
  useSettingsStore.getState().updateSettings({lyricsPresentation: 'chat_messages'});
  const data = JSON.parse(config.mock.calls[0]![0]);
  expect(data.presentation).toBe('chat_messages');
  expect(data.lockscreen.presentation).toBe('chat_messages');
  startPreview();
  const preview = useLyricsStore.getState().document!;
  expect(preview.syncLevel).toBe('syllable');
  const lines = JSON.parse(payload.mock.calls[0]![0]!).lines;
  const orbit = JSON.parse(payload.mock.calls[0]![0]!).orbitWords;
  expect(orbit.slice(0, 4).map((word: {text: string}) => word.text)).toEqual(['Down', 'by', 'the', 'water']);
  expect(orbit[0].phraseStart).toBe(true);
  expect(orbit[3]).toEqual({text: 'water', startMs: 1750, endMs: 3800, beatsMs: [2400]});
  expect(lines.map((l: {outgoing: boolean}) => l.outgoing)).toEqual(
    buildChatConversation(preview).map((b) => b.side === 'right'),
  );
  useSettingsStore.getState().updateSettings({lyricsPresentation: 'poster'});
  expect(useSettingsStore.getState().surfaces.lockscreen.presentation).toBe('poster');
});

it('migrates retired style IDs and keeps current colors ahead of old overrides', () => {
  expect(restorePresentation('classic_karaoke')).toBe('apple_music');
  expect(restorePresentation('floating')).toBe('apple_music');
  expect(restorePresentation('fisheye_visual')).toBe('fisheye_visual');
  expect(restorePresentation('chat_motion')).toBe('chat_motion');
  expect(restorePresentation('chat_messages')).toBe('chat_messages');
  expect(restorePresentation(undefined)).toBe('poster');
  const saved = {
    fontSize: 32, inactiveOpacity: 0.36, backgroundOpacity: 0.8,
    activeWordColor: '#FF1122', activeSyllableColor: '#225588', completedSyllableColor: '#558899',
    modeColors: {word: {activeColor: '#112233'}},
  };
  const style = restoreLyricsStyle(saved);
  expect(style.modeColors).toEqual({
    word: {activeColor: '#112233'},
    syllable: {activeColor: '#225588', completedColor: '#558899'},
  });
  expect(style.fontSize).toBe(32);
  expect(style).not.toHaveProperty('backgroundOpacity');
  expect(style).not.toHaveProperty('inactiveOpacity');
  expect(style).not.toHaveProperty('activeWordColor');
  expect(restoreLyricsStyle(style)).toEqual(style);
  expect(restoreLyricsStyle({activeWordColor: '#FFFFFF', activeSyllableColor: '#ff5e7e',
    completedSyllableColor: '#E2E8F0'}).modeColors).toBeUndefined();
});

it('preserves exact word and syllable boundaries and singer sides for Android', () => {
  const first = doc.lines[0]!;
  const [line, pause] = nativeLyricsLines({...doc, lines: [
    {...first, textAlign: 'right'},
    {...first, text: '♪', startTimeMs: 3000, endTimeMs: 5000},
  ]});
  expect(line?.appleRight).toBe(true);
  expect(line?.wordTiming).toEqual([0, 5, 1000, 2000, 6, 10, 2000, 2800]);
  expect(line?.syllableTiming).toEqual([0, 2, 1000, 1400, 2, 5, 1400, 2000, 6, 10, 2000, 2800]);
  expect(pause?.wordTiming).toBeUndefined();
  expect(nativeLyricsLines({...doc, syncLevel: 'plain'})[0]?.syllableTiming).toBeUndefined();
});

it('maps repeated Tamil words back onto the original spacing using UTF-16 offsets', () => {
  const [line] = nativeLyricsLines({...doc, language: 'ta', syncLevel: 'word', lines: [{
    ...doc.lines[0]!, text: '  தமிழ்   தமிழ்  ',
    words: doc.lines[0]!.words!.map(word => ({...word, text: 'தமிழ்', syllables: undefined})),
  }]});
  expect(line?.text).toBe('தமிழ்   தமிழ்');
  expect(line?.wordTiming).toEqual([0, 5, 1000, 2000, 8, 13, 2000, 2800]);
});
