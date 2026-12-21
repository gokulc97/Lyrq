import {LyricLine} from '../models/lyrics';

export type KaraokeGranularity = 'word' | 'syllable';

export interface KaraokeRangeSpec {
  id: string;
  text: string;
  startChar: number;
  endChar: number;
  startMs: number;
  endMs: number;
  isEstimated: boolean;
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
): KaraokeLineSpec {
  if (!line.words || line.words.length === 0) {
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

    if (granularity === 'syllable' && word.syllables && word.syllables.length > 0) {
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

  return {fullText, ranges};
}

/**
 * Pure timestamp evaluation supporting cumulative intra-line brightness,
 * active 0..1 sweep progress, and exact recalculation on forward/backward seek.
 */
export function computeSyllableHighlightFrame(
  range: Pick<KaraokeRangeSpec, 'startMs' | 'endMs'>,
  positionMs: number,
): SegmentHighlightFrame {
  if (positionMs < range.startMs) {
    return {state: 'upcoming', progress: 0};
  }

  if (positionMs >= range.endMs) {
    return {state: 'completed', progress: 1};
  }

  const dur = Math.max(1, range.endMs - range.startMs);
  const progress = Math.max(0, Math.min(1, (positionMs - range.startMs) / dur));
  return {state: 'active', progress};
}
