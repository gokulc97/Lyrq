import {LyricLine} from '../models/lyrics';

export type KaraokeGranularity = 'line' | 'word' | 'syllable' | 'phoneme';

export interface KaraokeRangeSpec {
  id: string;
  text: string;
  startChar: number;
  endChar: number;
  startMs: number;
  endMs: number;
  isEstimated: boolean;
  // Consecutive [start, end] pairs. Phonemes need not map one-to-one to letters.
  phonemeTimes?: number[];
}

export interface KaraokeLineSpec {
  fullText: string;
  ranges: KaraokeRangeSpec[];
}

export interface SegmentHighlightFrame {
  state: 'active' | 'completed' | 'upcoming';
  /** Progress 0..1 across the active segment (1 when completed, 0 when upcoming). */
  progress: number;
}

/**
 * Reconstructs natural unbroken line text (zero hyphens, punctuation & spaces intact)
 * and maps every word or syllable segment to its exact character offset slice inside `fullText`.
 */
export function buildKaraokeLineSpec(
  line: LyricLine,
  granularity: KaraokeGranularity = 'syllable',
  preserveText = false,
): KaraokeLineSpec {
  // The active line flag controls the entire color in Line mode. A timed
  // character range here would start a sweep across the whole verse.
  if (granularity === 'line' || !line.words || line.words.length === 0) {
    return {
      fullText: line.text,
      ranges: [],
    };
  }

  let fullText = '';
  const ranges: KaraokeRangeSpec[] = [];
  const lineKey = line.id ?? `l_${line.index}`;

  line.words.forEach((word, wIdx) => {
    if (wIdx > 0) {
      fullText += ' ';
    }

    if (granularity !== 'word' && word.syllables && word.syllables.length > 0) {
      word.syllables.forEach((syl, sIdx) => {
        const startChar = fullText.length;
        fullText += syl.text;
        const endChar = fullText.length;
        ranges.push({
          id: syl.id ?? `${lineKey}_s_${wIdx}_${sIdx}`,
          text: syl.text,
          startChar,
          endChar,
          startMs: syl.startTimeMs,
          endMs: syl.endTimeMs,
          phonemeTimes: granularity === 'phoneme' && syl.phonemes?.length
            ? syl.phonemes.filter(p => p.endTimeMs > p.startTimeMs)
                .flatMap(p => [p.startTimeMs, p.endTimeMs])
            : undefined,
          isEstimated:
            syl.source === 'estimated' || syl.timingOrigin === 'estimated',
        });
      });
    } else {
      const startChar = fullText.length;
      fullText += word.text;
      const endChar = fullText.length;
      ranges.push({
        id: word.id ?? `${lineKey}_w_${wIdx}`,
        text: word.text,
        startChar,
        endChar,
        startMs: word.startTimeMs,
        endMs: word.endTimeMs,
        isEstimated: word.timingOrigin === 'estimated',
      });
    }
  });

  if (preserveText && fullText !== line.text) {
    let cursor = 0;
    const original: KaraokeRangeSpec[] = [];
    for (const range of ranges) {
      const startChar = line.text.indexOf(range.text, cursor);
      if (startChar < 0) {
        // If a provider's tokens differ from its written text, keep a
        // continuous timed fill in the progressive modes only.
        return {
          fullText: line.text,
          ranges: line.endTimeMs > line.startTimeMs && !line.isInstrumental ? [{
            id: lineKey, text: line.text, startChar: 0, endChar: line.text.length,
            startMs: line.startTimeMs, endMs: line.endTimeMs, isEstimated: true,
          }] : [],
        };
      }
      cursor = startChar + range.text.length;
      original.push({...range, startChar, endChar: cursor});
    }
    return {fullText: line.text, ranges: original};
  }
  return {fullText, ranges};
}

/**
 * Pure timestamp evaluation supporting cumulative intra-line brightness,
 * active 0..1 sweep progress, and exact recalculation on forward/backward seek.
 */
export function computeSyllableHighlightFrame(
  range: Pick<KaraokeRangeSpec, 'startMs' | 'endMs' | 'phonemeTimes'>,
  positionMs: number,
): SegmentHighlightFrame {
  if (positionMs < range.startMs) {
    return {state: 'upcoming', progress: 0};
  }

  if (positionMs >= range.endMs) {
    return {state: 'completed', progress: 1};
  }

  const times = range.phonemeTimes;
  if (times?.length) {
    for (let i = 0; i < times.length; i += 2) {
      const start = times[i]!;
      const end = times[i + 1]!;
      if (positionMs < end) {
        const fraction = Math.max(0, (positionMs - start) / Math.max(1, end - start));
        return {state: 'active', progress: (i + 2 * fraction) / times.length};
      }
    }
    return {state: 'completed', progress: 1};
  }
  const dur = Math.max(1, range.endMs - range.startMs);
  const progress = Math.max(0, Math.min(1, (positionMs - range.startMs) / dur));
  return {state: 'active', progress};
}
