import {detectLyricsLanguage, syllabifyWord} from '@/core/utils/syllabifier';
import {validateLyricsAlignment} from '@/features/lyrics/engine/lyricsAlignmentValidator';
import {parseTtml} from '@/features/lyrics/engine/ttmlParser';
import {parseYrc} from '@/features/lyrics/engine/yrcParser';
import {LyricsPlaybackSynchronizer} from '@/features/lyrics/synchronization/lyricsPlaybackSynchronizer';

describe('Multilingual Syllabifier, TTML/YRC Parsers, Validator & PlaybackSynchronizer', () => {
  it('segments Tamil and Hindi words using Indic akshara rules (never English rules)', () => {
    expect(detectLyricsLanguage('தமிழ் காதல்')).toBe('ta');
    expect(syllabifyWord('தமிழ்', 'ta')).toEqual(['த', 'மிழ்']);
    expect(syllabifyWord('காதல்', 'ta')).toEqual(['கா', 'தல்']);
    expect(syllabifyWord('வணக்கம்', 'ta')).toEqual(['வ', 'ணக்', 'கம்']);

    expect(detectLyricsLanguage('प्यार')).toBe('hi');
    expect(syllabifyWord('नमक', 'hi')).toEqual(['न', 'म', 'क']);
  });

  it('segments Japanese morae keeping small kana attached', () => {
    expect(detectLyricsLanguage('きょうは')).toBe('ja');
    expect(syllabifyWord('きょうは', 'ja')).toEqual(['きょ', 'う', 'は']);
  });

  it('parses Apple/LiriQo TTML syllable timing accurately', () => {
    const ttml = `
      <tt xml:lang="en" itunes:timing="Syllable">
        <body><div>
          <p begin="00:01.000" end="00:03.500">
            <span begin="00:01.000" end="00:01.400">Rea</span><span begin="00:01.400" end="00:01.900">lly</span>
            <span begin="00:02.000" end="00:02.600">love</span>
          </p>
        </div></body>
      </tt>
    `;
    const parsed = parseTtml(ttml);
    expect(parsed.syncLevel).toBe('syllable');
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.lines[0]?.words).toHaveLength(2);
    expect(parsed.lines[0]?.words?.[0]?.text).toBe('Really');
    expect(parsed.lines[0]?.words?.[0]?.syllables?.map(s => s.text)).toEqual(['Rea', 'lly']);
  });

  it('parses NetEase YRC syllable karaoke timing', () => {
    const yrc = '[1000,2500](1000,400,0)Mu(1400,600,0)sic (2000,500,0)plays';
    const parsed = parseYrc(yrc);
    expect(parsed.syncLevel).toBe('syllable');
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.lines[0]?.words?.[0]?.text).toBe('Music');
    expect(parsed.lines[0]?.words?.[0]?.syllables).toHaveLength(2);
  });

  it('downgrades corrupted/overlapping syllable timing via LyricsAlignmentValidator', () => {
    const res = validateLyricsAlignment({
      id: 'bad-1',
      title: 'Bad Track',
      artist: 'Artist',
      durationMs: 10_000,
      provider: 'custom',
      syncLevel: 'syllable',
      timingSource: 'aligned',
      language: 'en',
      confidence: 0.8,
      plainLyrics: 'Hello world',
      retrievedAt: Date.now(),
      lines: [
        {
          index: 0,
          text: 'Hello world',
          startTimeMs: 1000,
          endTimeMs: 4000,
          words: [
            {
              text: 'Hello',
              startTimeMs: 1000,
              endTimeMs: 2500,
              syllables: [
                {text: 'Hel', startTimeMs: 1500, endTimeMs: 2400, confidence: 0.7, source: 'aligned'},
                {text: 'lo', startTimeMs: 1100, endTimeMs: 2000, confidence: 0.7, source: 'aligned'},
              ],
            },
          ],
        },
      ],
    });
    expect(res.validatedSyncLevel).toBe('word');
    expect(res.issues.length).toBeGreaterThan(0);
  });

  it('computes live playback position with playbackSpeed and syncOffsetMs', () => {
    const sync = new LyricsPlaybackSynchronizer();
    const pos = sync.computeCurrentPositionMs(
      {
        positionMs: 10_000,
        isPlaying: true,
        playbackSpeed: 1.5,
        updatedAt: 1000,
        syncOffsetMs: -200,
      },
      3000,
    );
    // 10000 + (2000 * 1.5) - 200 = 12800
    expect(pos).toBe(12800);
  });
});
