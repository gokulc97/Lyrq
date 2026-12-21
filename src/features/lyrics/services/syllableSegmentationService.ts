import {syllabifyWord} from '@/core/utils/syllabifier';
import {CanonicalSyllable, CanonicalWord, createStableId} from '../canonical/canonicalSchema';
import {allocateProportionalTimings} from '../synchronization/timingAllocator';

/**
 * Stage 4: Language-aware syllable segmentation + proportional weight estimation
 * within the parent word's [startMs, endMs] window.
 * Never claims character-weighted boundaries are acoustically verified.
 */
export function generateEstimatedSyllableTimings(
  word: CanonicalWord,
  language: string,
): CanonicalSyllable[] {
  const parts = syllabifyWord(word.text, language);
  const effectiveParts = parts.length > 0 ? parts : [word.text];

  const wordStart = Math.max(0, Math.round(word.startMs));
  const wordEnd = Math.max(wordStart + effectiveParts.length, Math.round(word.endMs));
  const weights = effectiveParts.map(p => Math.max(1, p.length));
  const intervals = allocateProportionalTimings(weights, wordStart, wordEnd);

  return effectiveParts.map((textPart, i) => {
    const slot = intervals[i]!;
    return {
      id: createStableId('syl'),
      sequence: i + 1,
      text: textPart,
      startMs: slot.startTimeMs,
      endMs: slot.endTimeMs,
      stress: i === 0 ? 'primary' : 'unstressed',
      timingOrigin: 'estimated',
      confidence: null,
      phonemes: [],
    };
  });
}

export function resequenceSyllables(syllables: CanonicalSyllable[]): CanonicalSyllable[] {
  return syllables.map((s, idx) => ({...s, sequence: idx + 1}));
}

export function mergeTwoSyllables(
  syllables: CanonicalSyllable[],
  firstIndex: number,
): CanonicalSyllable[] {
  if (firstIndex < 0 || firstIndex >= syllables.length - 1) return syllables;
  const a = syllables[firstIndex]!;
  const b = syllables[firstIndex + 1]!;
  const merged: CanonicalSyllable = {
    ...a,
    text: `${a.text}${b.text}`,
    startMs: Math.min(a.startMs, b.startMs),
    endMs: Math.max(a.endMs, b.endMs),
    timingOrigin: 'manually_verified',
  };
  const next = [...syllables.slice(0, firstIndex), merged, ...syllables.slice(firstIndex + 2)];
  return resequenceSyllables(next);
}

export function splitSyllableAtMidpoint(
  syllables: CanonicalSyllable[],
  index: number,
): CanonicalSyllable[] {
  const target = syllables[index];
  if (!target || target.text.length < 2 || target.endMs - target.startMs < 2) return syllables;
  const charMid = Math.max(1, Math.floor(target.text.length / 2));
  const timeMid = Math.round((target.startMs + target.endMs) / 2);

  const left: CanonicalSyllable = {
    id: createStableId('syl'),
    sequence: index + 1,
    text: target.text.slice(0, charMid),
    startMs: target.startMs,
    endMs: timeMid,
    stress: target.stress,
    timingOrigin: 'manually_verified',
    confidence: null,
    phonemes: [],
  };
  const right: CanonicalSyllable = {
    id: createStableId('syl'),
    sequence: index + 2,
    text: target.text.slice(charMid),
    startMs: timeMid,
    endMs: target.endMs,
    stress: 'unstressed',
    timingOrigin: 'manually_verified',
    confidence: null,
    phonemes: [],
  };

  const next = [...syllables.slice(0, index), left, right, ...syllables.slice(index + 1)];
  return resequenceSyllables(next);
}
