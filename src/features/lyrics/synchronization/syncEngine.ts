import {ActiveSyncState, LyricLine, LyricsDocument} from '../models/lyrics';

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

function binarySearchByTime<T extends {startTimeMs: number; endTimeMs: number}>(
  items: T[],
  positionMs: number,
): number {
  let low = 0;
  let high = items.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const item = items[mid]!;
    if (positionMs >= item.startTimeMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return result;
}

/**
 * Computes active line, word, syllable, and phoneme indices + normalized progress (0..1)
 * from timestamps present in the LyricsDocument.
 */
export function computeSyncState(doc: LyricsDocument | null, positionMs: number): ActiveSyncState {
  if (!doc || doc.lines.length === 0 || doc.syncLevel === 'plain') {
    return {
      lineIndex: -1,
      wordIndex: -1,
      syllableIndex: -1,
      phonemeIndex: -1,
      lineProgress: 0,
      wordProgress: 0,
      syllableProgress: 0,
      phonemeProgress: 0,
    };
  }

  const lineIndex = binarySearchByTime<LyricLine>(doc.lines, positionMs);
  if (lineIndex < 0) {
    return {
      lineIndex: -1,
      wordIndex: -1,
      syllableIndex: -1,
      phonemeIndex: -1,
      lineProgress: 0,
      wordProgress: 0,
      syllableProgress: 0,
      phonemeProgress: 0,
    };
  }

  const line = doc.lines[lineIndex]!;
  const lineDuration = Math.max(1, line.endTimeMs - line.startTimeMs);
  const lineProgress = clamp01((positionMs - line.startTimeMs) / lineDuration);

  if (!line.words || line.words.length === 0) {
    return {
      lineIndex,
      wordIndex: -1,
      syllableIndex: -1,
      phonemeIndex: -1,
      lineProgress,
      wordProgress: 0,
      syllableProgress: 0,
      phonemeProgress: 0,
    };
  }

  // After a line finishes (during an inter-line gap), treat all its words as completed
  if (line.endTimeMs > line.startTimeMs && positionMs >= line.endTimeMs) {
    return {
      lineIndex,
      wordIndex: line.words.length,
      syllableIndex: -1,
      phonemeIndex: -1,
      lineProgress: 1,
      wordProgress: 1,
      syllableProgress: 1,
      phonemeProgress: 1,
    };
  }

  const wordIndex = binarySearchByTime(line.words, positionMs);
  if (wordIndex < 0) {
    return {
      lineIndex,
      wordIndex: -1,
      syllableIndex: -1,
      phonemeIndex: -1,
      lineProgress,
      wordProgress: 0,
      syllableProgress: 0,
      phonemeProgress: 0,
    };
  }

  const word = line.words[wordIndex]!;
  const wordDuration = Math.max(1, word.endTimeMs - word.startTimeMs);
  const wordProgress = clamp01((positionMs - word.startTimeMs) / wordDuration);

  if (!word.syllables || word.syllables.length === 0) {
    return {
      lineIndex,
      wordIndex,
      syllableIndex: -1,
      phonemeIndex: -1,
      lineProgress,
      wordProgress,
      syllableProgress: 0,
      phonemeProgress: 0,
    };
  }

  const syllableIndex = binarySearchByTime(word.syllables, positionMs);
  if (syllableIndex < 0) {
    return {
      lineIndex,
      wordIndex,
      syllableIndex: -1,
      phonemeIndex: -1,
      lineProgress,
      wordProgress,
      syllableProgress: 0,
      phonemeProgress: 0,
    };
  }

  const syllable = word.syllables[syllableIndex]!;
  const sylDuration = Math.max(1, syllable.endTimeMs - syllable.startTimeMs);
  const syllableProgress = clamp01((positionMs - syllable.startTimeMs) / sylDuration);

  if (!syllable.phonemes || syllable.phonemes.length === 0) {
    return {
      lineIndex,
      wordIndex,
      syllableIndex,
      phonemeIndex: -1,
      lineProgress,
      wordProgress,
      syllableProgress,
      phonemeProgress: 0,
    };
  }

  const phonemeIndex = binarySearchByTime(syllable.phonemes, positionMs);
  if (phonemeIndex < 0) {
    return {
      lineIndex,
      wordIndex,
      syllableIndex,
      phonemeIndex: -1,
      lineProgress,
      wordProgress,
      syllableProgress,
      phonemeProgress: 0,
    };
  }

  const phoneme = syllable.phonemes[phonemeIndex]!;
  const phnDuration = Math.max(1, phoneme.endTimeMs - phoneme.startTimeMs);
  const phonemeProgress = clamp01((positionMs - phoneme.startTimeMs) / phnDuration);

  return {
    lineIndex,
    wordIndex,
    syllableIndex,
    phonemeIndex,
    lineProgress,
    wordProgress,
    syllableProgress,
    phonemeProgress,
  };
}
