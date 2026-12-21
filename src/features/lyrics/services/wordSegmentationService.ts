import {CanonicalLine, CanonicalWord, createStableId} from '../canonical/canonicalSchema';
import {allocateProportionalTimings} from '../synchronization/timingAllocator';

export interface WordGenerationOptions {
  minWordDurationMs?: number;
}

/**
 * Stage 2: Splits a timed line into words with estimated timings proportional
 * to each word's non-whitespace character length.
 * Always marks timingOrigin = 'estimated' and confidence = null.
 */
export function generateEstimatedWordTimings(
  line: CanonicalLine,
  _options: WordGenerationOptions = {},
): CanonicalWord[] {
  const rawWords = line.text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];

  const lineStart = Math.max(0, Math.round(line.startMs));
  const lineEnd = Math.max(lineStart + rawWords.length, Math.round(line.endMs));
  const weights = rawWords.map(w => Math.max(1, w.replace(/\s+/g, '').length));
  const intervals = allocateProportionalTimings(weights, lineStart, lineEnd);

  return rawWords.map((wordText, i) => {
    const slot = intervals[i]!;
    return {
      id: createStableId('wrd'),
      sequence: i + 1,
      text: wordText,
      startMs: slot.startTimeMs,
      endMs: slot.endTimeMs,
      timingOrigin: 'estimated',
      confidence: null,
      syllables: [],
    };
  });
}
