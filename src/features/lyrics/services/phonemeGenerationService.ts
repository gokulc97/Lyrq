import {
  CanonicalPhoneme,
  CanonicalSyllable,
  createStableId,
  PhonemeType,
} from '../canonical/canonicalSchema';
import {allocateProportionalTimings} from '../synchronization/timingAllocator';

export interface PhonemeUnit {
  symbol: string;
  ipa: string;
  type: PhonemeType;
}

const EN_DIGRAPHS: Array<[string, PhonemeUnit]> = [
  ['sh', {symbol: 'ʃ', ipa: 'ʃ', type: 'consonant'}],
  ['ch', {symbol: 'tʃ', ipa: 'tʃ', type: 'consonant'}],
  ['th', {symbol: 'θ', ipa: 'θ', type: 'consonant'}],
  ['ng', {symbol: 'ŋ', ipa: 'ŋ', type: 'consonant'}],
  ['ph', {symbol: 'f', ipa: 'f', type: 'consonant'}],
  ['wh', {symbol: 'w', ipa: 'w', type: 'consonant'}],
  ['qu', {symbol: 'kw', ipa: 'kw', type: 'consonant'}],
  ['ee', {symbol: 'iː', ipa: 'iː', type: 'long_vowel'}],
  ['oo', {symbol: 'uː', ipa: 'uː', type: 'long_vowel'}],
  ['ea', {symbol: 'iː', ipa: 'iː', type: 'long_vowel'}],
  ['ai', {symbol: 'eɪ', ipa: 'eɪ', type: 'diphthong'}],
  ['ay', {symbol: 'eɪ', ipa: 'eɪ', type: 'diphthong'}],
  ['oi', {symbol: 'ɔɪ', ipa: 'ɔɪ', type: 'diphthong'}],
  ['oy', {symbol: 'ɔɪ', ipa: 'ɔɪ', type: 'diphthong'}],
  ['ou', {symbol: 'aʊ', ipa: 'aʊ', type: 'diphthong'}],
  ['ow', {symbol: 'aʊ', ipa: 'aʊ', type: 'diphthong'}],
];

const EN_CHAR_MAP: Record<string, PhonemeUnit> = {
  a: {symbol: 'æ', ipa: 'æ', type: 'vowel'},
  b: {symbol: 'b', ipa: 'b', type: 'consonant'},
  c: {symbol: 'k', ipa: 'k', type: 'consonant'},
  d: {symbol: 'd', ipa: 'd', type: 'consonant'},
  e: {symbol: 'ɛ', ipa: 'ɛ', type: 'vowel'},
  f: {symbol: 'f', ipa: 'f', type: 'consonant'},
  g: {symbol: 'ɡ', ipa: 'ɡ', type: 'consonant'},
  h: {symbol: 'h', ipa: 'h', type: 'consonant'},
  i: {symbol: 'ɪ', ipa: 'ɪ', type: 'vowel'},
  j: {symbol: 'dʒ', ipa: 'dʒ', type: 'consonant'},
  k: {symbol: 'k', ipa: 'k', type: 'consonant'},
  l: {symbol: 'l', ipa: 'l', type: 'consonant'},
  m: {symbol: 'm', ipa: 'm', type: 'consonant'},
  n: {symbol: 'n', ipa: 'n', type: 'consonant'},
  o: {symbol: 'ɒ', ipa: 'ɒ', type: 'vowel'},
  p: {symbol: 'p', ipa: 'p', type: 'consonant'},
  q: {symbol: 'k', ipa: 'k', type: 'consonant'},
  r: {symbol: 'ɹ', ipa: 'ɹ', type: 'consonant'},
  s: {symbol: 's', ipa: 's', type: 'consonant'},
  t: {symbol: 't', ipa: 't', type: 'consonant'},
  u: {symbol: 'ʌ', ipa: 'ʌ', type: 'vowel'},
  v: {symbol: 'v', ipa: 'v', type: 'consonant'},
  w: {symbol: 'w', ipa: 'w', type: 'consonant'},
  x: {symbol: 'ks', ipa: 'ks', type: 'consonant'},
  y: {symbol: 'j', ipa: 'j', type: 'consonant'},
  z: {symbol: 'z', ipa: 'z', type: 'consonant'},
};

const TAMIL_MAP: Record<string, PhonemeUnit> = {
  '\u0B85': {symbol: 'a', ipa: 'ʌ', type: 'vowel'},
  '\u0B86': {symbol: 'aː', ipa: 'ɑː', type: 'long_vowel'},
  '\u0B87': {symbol: 'i', ipa: 'i', type: 'vowel'},
  '\u0B88': {symbol: 'iː', ipa: 'iː', type: 'long_vowel'},
  '\u0B89': {symbol: 'u', ipa: 'u', type: 'vowel'},
  '\u0B8A': {symbol: 'uː', ipa: 'uː', type: 'long_vowel'},
  '\u0B8E': {symbol: 'e', ipa: 'e', type: 'vowel'},
  '\u0B8F': {symbol: 'eː', ipa: 'eː', type: 'long_vowel'},
  '\u0B90': {symbol: 'aɪ', ipa: 'aɪ', type: 'diphthong'},
  '\u0B92': {symbol: 'o', ipa: 'o', type: 'vowel'},
  '\u0B93': {symbol: 'oː', ipa: 'oː', type: 'long_vowel'},
  '\u0B94': {symbol: 'aʊ', ipa: 'aʊ', type: 'diphthong'},
  '\u0B95': {symbol: 'k', ipa: 'k', type: 'consonant'},
  '\u0B99': {symbol: 'ŋ', ipa: 'ŋ', type: 'consonant'},
  '\u0B9A': {symbol: 'tʃ', ipa: 'tʃ', type: 'consonant'},
  '\u0B9E': {symbol: 'ɲ', ipa: 'ɲ', type: 'consonant'},
  '\u0B9F': {symbol: 'ʈ', ipa: 'ʈ', type: 'consonant'},
  '\u0BA3': {symbol: 'ɳ', ipa: 'ɳ', type: 'consonant'},
  '\u0BA4': {symbol: 't̪', ipa: 't̪', type: 'consonant'},
  '\u0BA8': {symbol: 'n̪', ipa: 'n̪', type: 'consonant'},
  '\u0BA9': {symbol: 'n', ipa: 'n', type: 'consonant'},
  '\u0BAA': {symbol: 'p', ipa: 'p', type: 'consonant'},
  '\u0BAE': {symbol: 'm', ipa: 'm', type: 'consonant'},
  '\u0BAF': {symbol: 'j', ipa: 'j', type: 'consonant'},
  '\u0BB0': {symbol: 'ɾ', ipa: 'ɾ', type: 'consonant'},
  '\u0BB1': {symbol: 'r', ipa: 'r', type: 'consonant'},
  '\u0BB2': {symbol: 'l', ipa: 'l', type: 'consonant'},
  '\u0BB3': {symbol: 'ɭ', ipa: 'ɭ', type: 'consonant'},
  '\u0BB4': {symbol: 'ɻ', ipa: 'ɻ', type: 'consonant'},
  '\u0BB5': {symbol: 'ʋ', ipa: 'ʋ', type: 'consonant'},
  '\u0BBE': {symbol: 'aː', ipa: 'ɑː', type: 'long_vowel'},
  '\u0BBF': {symbol: 'i', ipa: 'i', type: 'vowel'},
  '\u0BC0': {symbol: 'iː', ipa: 'iː', type: 'long_vowel'},
  '\u0BC1': {symbol: 'u', ipa: 'u', type: 'vowel'},
  '\u0BC2': {symbol: 'uː', ipa: 'uː', type: 'long_vowel'},
  '\u0BC6': {symbol: 'e', ipa: 'e', type: 'vowel'},
  '\u0BC7': {symbol: 'eː', ipa: 'eː', type: 'long_vowel'},
  '\u0BC8': {symbol: 'aɪ', ipa: 'aɪ', type: 'diphthong'},
  '\u0BCA': {symbol: 'o', ipa: 'o', type: 'vowel'},
  '\u0BCB': {symbol: 'oː', ipa: 'oː', type: 'long_vowel'},
  '\u0BCC': {symbol: 'aʊ', ipa: 'aʊ', type: 'diphthong'},
};

export function textToPhonemeUnits(text: string, language: string): PhonemeUnit[] {
  const units: PhonemeUnit[] = [];

  // Skip pure punctuation / instrumental tokens without inventing fake IPA phonemes
  if (/^[\p{P}\p{S}\s]+$/u.test(text)) {
    return [];
  }

  // Tamil / Indic script handling
  if (language.startsWith('ta') || /[\u0B80-\u0BFF]/.test(text)) {
    const chars = Array.from(text);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i]!;
      if (ch === '\u0BCD') continue; // pulli cancels inherent vowel
      const mapped = TAMIL_MAP[ch];
      if (mapped) {
        units.push(mapped);
        // Consonant without following pulli or explicit vowel sign carries inherent /ʌ/
        const next = chars[i + 1];
        const isConsonant = ch >= '\u0B95' && ch <= '\u0BB9';
        const nextIsMark =
          next === '\u0BCD' || (next !== undefined && next >= '\u0BBE' && next <= '\u0BCC');
        if (isConsonant && !nextIsMark) {
          units.push({symbol: 'a', ipa: 'ʌ', type: 'vowel'});
        }
      }
    }
    return units.length > 0 ? units : [{symbol: text, ipa: text, type: 'consonant'}];
  }

  // Latin / English / European G2P
  const clean = text.toLowerCase().replace(/[^a-z]/g, '');
  let i = 0;
  while (i < clean.length) {
    const pair = clean.slice(i, i + 2);
    const digraph = EN_DIGRAPHS.find(([k]) => k === pair);
    if (digraph) {
      units.push(digraph[1]);
      i += 2;
      continue;
    }
    const ch = clean[i]!;
    // Handle silent final 'e' when preceded by consonant + vowel (e.g. "love", "shine")
    if (ch === 'e' && i === clean.length - 1 && clean.length >= 3) {
      i++;
      continue;
    }
    const mapped = EN_CHAR_MAP[ch];
    if (mapped) {
      units.push(mapped);
    }
    i++;
  }

  return units.length > 0 ? units : [{symbol: text, ipa: text, type: 'consonant'}];
}

/**
 * Stage 6: Generates estimated IPA phoneme units inside a parent syllable.
 * G2P produces phonetic representations, NOT acoustic verification (confidence = null).
 */
export function generateEstimatedPhonemes(
  syllable: CanonicalSyllable,
  language: string,
): CanonicalPhoneme[] {
  const units = textToPhonemeUnits(syllable.text, language);
  if (units.length === 0) return [];
  const start = Math.max(0, Math.round(syllable.startMs));
  const end = Math.max(start + units.length * 10, Math.round(syllable.endMs));
  const intervals = allocateProportionalTimings(
    units.map(() => 1),
    start,
    end,
  );

  return units.map((u, idx) => {
    const slot = intervals[idx]!;
    return {
      id: createStableId('phn'),
      sequence: idx + 1,
      symbol: u.symbol,
      ipa: u.ipa,
      type: u.type,
      startMs: slot.startTimeMs,
      endMs: slot.endTimeMs,
      timingOrigin: 'estimated',
      confidence: null,
    };
  });
}
