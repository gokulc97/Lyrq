import {syllabifyWord} from '@/core/utils/syllabifier';
import {LyricsDocument} from '@/features/lyrics/models/lyrics';
import {computeSyncState} from '@/features/lyrics/synchronization/syncEngine';

describe('syllabifier & syncEngine', () => {
  it('syllabifies words in a language-aware manner', () => {
    expect(syllabifyWord('really', 'en')).toEqual(['real', 'ly']);
    expect(syllabifyWord('music', 'en')).toEqual(['mu', 'sic']);
  });

  it('tracks active line, word, and syllable progress accurately', () => {
    const doc: LyricsDocument = {
      id: 'test-1',
      title: 'Test Song',
      artist: 'Test Artist',
      durationMs: 10_000,
      provider: 'custom',
      syncLevel: 'syllable',
      language: 'en',
      confidence: 0.98,
      plainLyrics: 'I really love this music',
      retrievedAt: Date.now(),
      lines: [
        {
          index: 0,
          text: 'I really love this music',
          startTimeMs: 1000,
          endTimeMs: 4000,
          words: [
            {
              text: 'I',
              startTimeMs: 1000,
              endTimeMs: 1300,
              syllables: [{text: 'I', startTimeMs: 1000, endTimeMs: 1300, confidence: 0.99}],
            },
            {
              text: 'really',
              startTimeMs: 1300,
              endTimeMs: 2100,
              syllables: [
                {text: 'real', startTimeMs: 1300, endTimeMs: 1700, confidence: 0.95},
                {text: 'ly', startTimeMs: 1700, endTimeMs: 2100, confidence: 0.95},
              ],
            },
          ],
        },
      ],
    };

    const s1 = computeSyncState(doc, 1500);
    expect(s1.lineIndex).toBe(0);
    expect(s1.wordIndex).toBe(1);
    expect(s1.syllableIndex).toBe(0);
    expect(s1.syllableProgress).toBeCloseTo(0.5, 1);

    const s2 = computeSyncState(doc, 1900);
    expect(s2.syllableIndex).toBe(1);
    expect(s2.syllableProgress).toBeCloseTo(0.5, 1);
  });
});
