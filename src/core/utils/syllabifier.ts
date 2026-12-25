/**
 * Multilingual, script-aware syllable segmentation utility.
 * Supports:
 * - Tamil, Hindi (Devanagari), Malayalam, Telugu, Kannada (Akshara / Pulli-Virama phonological units)
 * - Japanese (Mora-aware kana + kanji), Korean (Hangul blocks), Chinese (Hanzi)
 * - English, Spanish, French, German, Portuguese (Latin onset/nucleus/coda)
 *
 * Used for structural syllable representation and forced-alignment mapping.
 * Never fabricates timestamps.
 */

export function detectLyricsLanguage(text: string): string {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  if (/[\u3040-\u30FF]/.test(text)) return 'ja';
  if (/[\uAC00-\uD7AF]/.test(text)) return 'ko';
  if (/[\u4E00-\u9FFF]/.test(text)) return 'zh';
  return 'en';
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  ta: 'Tamil',
  hi: 'Hindi',
  ml: 'Malayalam',
  te: 'Telugu',
  kn: 'Kannada',
  ja: 'Japanese',
  ko: 'Korean',
  zh: 'Chinese',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  it: 'Italian',
  ar: 'Arabic',
  ru: 'Russian',
  id: 'Indonesian',
  tr: 'Turkish',
  und: 'Unknown',
};

export const SUPPORTED_LYRICS_LANGUAGES: ReadonlyArray<{
  code: string;
  name: string;
}> = [
  {code: 'en', name: 'English'},
  {code: 'ta', name: 'Tamil'},
  {code: 'hi', name: 'Hindi'},
  {code: 'ml', name: 'Malayalam'},
  {code: 'te', name: 'Telugu'},
  {code: 'kn', name: 'Kannada'},
  {code: 'ja', name: 'Japanese'},
  {code: 'ko', name: 'Korean'},
  {code: 'zh', name: 'Chinese'},
  {code: 'es', name: 'Spanish'},
  {code: 'fr', name: 'French'},
  {code: 'de', name: 'German'},
  {code: 'pt', name: 'Portuguese'},
];

export function normalizeLanguageCode(code?: string | null): string {
  const raw = (code ?? '').trim();
  if (!raw) return 'und';
  return raw.split(/[-_]/)[0]!.toLowerCase() || 'und';
}

export function getEffectiveDocumentLanguage(doc: {
  language?: string | null;
  plainLyrics?: string;
}): string {
  const normalized = normalizeLanguageCode(doc.language);
  if (normalized && normalized !== 'und') return normalized;
  if (doc.plainLyrics?.trim()) {
    return detectLyricsLanguage(doc.plainLyrics);
  }
  return 'en';
}

export function formatLyricsLanguageLabel(code?: string | null): string {
  const raw = (code ?? '').trim();
  if (!raw) return 'UND (Unknown)';
  const base = raw.split(/[-_]/)[0]!.toLowerCase();
  const fullName = LANGUAGE_NAMES[base];
  return fullName ? `${raw.toUpperCase()} (${fullName})` : raw.toUpperCase();
}

// Indic script ranges & virama/pulli codepoints
interface IndicConfig {
  range: RegExp;
  virama: string;
  vowelSignOrMod: RegExp;
  consonant: RegExp;
}

const INDIC_CONFIGS: IndicConfig[] = [
  {
    // Tamil
    range: /[\u0B80-\u0BFF]/,
    virama: '\u0BCD',
    vowelSignOrMod: /[\u0BBE-\u0BCC\u0B82\u0BD7]/,
    consonant: /[\u0B95-\u0BB9]/,
  },
  {
    // Devanagari (Hindi / Marathi)
    range: /[\u0900-\u097F]/,
    virama: '\u094D',
    vowelSignOrMod: /[\u0901-\u0903\u093A-\u094C\u094E-\u094F\u0951-\u0957\u0962-\u0963]/,
    consonant: /[\u0915-\u0939\u0958-\u095F]/,
  },
  {
    // Malayalam
    range: /[\u0D00-\u0D7F]/,
    virama: '\u0D4D',
    vowelSignOrMod: /[\u0D02-\u0D03\u0D3E-\u0D4C\u0D57]/,
    consonant: /[\u0D15-\u0D39]/,
  },
  {
    // Telugu
    range: /[\u0C00-\u0C7F]/,
    virama: '\u0C4D',
    vowelSignOrMod: /[\u0C01-\u0C03\u0C3E-\u0C4C\u0C55-\u0C56]/,
    consonant: /[\u0C15-\u0C39]/,
  },
  {
    // Kannada
    range: /[\u0C80-\u0CFF]/,
    virama: '\u0CCD',
    vowelSignOrMod: /[\u0C82-\u0C83\u0CBE-\u0CCC\u0CD5-\u0CD6]/,
    consonant: /[\u0C95-\u0CB9]/,
  },
];

/**
 * Segments an Indic word into phonological syllables (Aksharas),
 * attaching coda pulli/halant consonants (e.g., ழ் in தமிழ், க் in வணக்கம்)
 * to the preceding syllable when appropriate, and keeping consonant clusters intact.
 */
function syllabifyIndic(word: string, cfg: IndicConfig): string[] {
  const chars = Array.from(word);
  const aksharas: string[] = [];
  let i = 0;

  while (i < chars.length) {
    let unit = chars[i]!;
    i++;

    // Attach all combining vowel signs / anusvara / visarga
    while (i < chars.length && cfg.vowelSignOrMod.test(chars[i]!)) {
      unit += chars[i]!;
      i++;
    }

    // Check if followed by Consonant + Virama/Pulli
    if (chars[i] === cfg.virama) {
      unit += chars[i]!;
      i++;
      // If virama joins a conjunct consonant followed by a vowel sign, merge conjunct only in non-Tamil or mid-conjunct
      // For Tamil pure consonant (மெய்யெழுத்து like ழ் / க் / ம்), attach it as coda to previous akshara!
      if (aksharas.length > 0 && unit.length === 2) {
        aksharas[aksharas.length - 1] += unit;
        continue;
      }
    }

    aksharas.push(unit);
  }

  // Merge trailing coda consonant + virama if present as a standalone unit
  const merged: string[] = [];
  for (const unit of aksharas) {
    if (
      merged.length > 0 &&
      unit.endsWith(cfg.virama) &&
      Array.from(unit).length === 2
    ) {
      merged[merged.length - 1] += unit;
    } else {
      merged.push(unit);
    }
  }

  return merged.length > 0 ? merged : [word];
}

function syllabifyJapanese(word: string): string[] {
  const chars = Array.from(word);
  const smallKanaOrLong = /^[ぁぃぅぇぉゃゅょゎっァィゥェォヵヶャュョヮッー]$/;
  const morae: string[] = [];
  for (const ch of chars) {
    if (morae.length > 0 && smallKanaOrLong.test(ch)) {
      morae[morae.length - 1] += ch;
    } else {
      morae.push(ch);
    }
  }
  return morae;
}

const VOWELS = /[aeiouyáéíóúàèìòùâêîôûäëïöüãõñ]/i;
const VOWEL_GROUP_REGEX = /[aeiouyáéíóúàèìòùâêîôûäëïöüãõ]+/gi;

const EN_EXCEPTIONS: Record<string, string[]> = {
  really: ['real', 'ly'],
  music: ['mu', 'sic'],
  every: ['ev', 'ery'],
  different: ['dif', 'fer', 'ent'],
  beautiful: ['beau', 'ti', 'ful'],
  fire: ['fire'],
  love: ['love'],
  this: ['this'],
  i: ['I'],
};

export function syllabifyWord(word: string, language?: string): string[] {
  const clean = word.trim();
  if (!clean) return [];

  const leading = clean.match(/^[^\p{L}\p{M}\p{N}']+/u)?.[0] ?? '';
  const trailing = clean.match(/[^\p{L}\p{M}\p{N}']+$/u)?.[0] ?? '';
  const core = clean.slice(leading.length, clean.length - trailing.length);
  if (!core) return [clean];

  const lang = language || detectLyricsLanguage(core);

  // 1. Indic Abugidas (Tamil, Hindi, Malayalam, Telugu, Kannada)
  for (const cfg of INDIC_CONFIGS) {
    if (cfg.range.test(core)) {
      const parts = syllabifyIndic(core, cfg);
      if (leading) parts[0] = leading + parts[0];
      if (trailing) parts[parts.length - 1] += trailing;
      return parts;
    }
  }

  // 2. Japanese Morae
  if (/[\u3040-\u30FF]/.test(core)) {
    const parts = syllabifyJapanese(core);
    if (leading) parts[0] = leading + parts[0];
    if (trailing) parts[parts.length - 1] += trailing;
    return parts;
  }

  // 3. Korean Hangul / Chinese Hanzi
  if (/[\u4E00-\u9FFF\uAC00-\uD7AF]/.test(core)) {
    const parts = Array.from(core);
    if (leading && parts[0]) parts[0] = leading + parts[0];
    if (trailing && parts.length > 0) parts[parts.length - 1] += trailing;
    return parts;
  }

  // 4. Latin-script (English, Spanish, French, German, Portuguese)
  const lower = core.toLowerCase();
  if (lang.startsWith('en') && EN_EXCEPTIONS[lower]) {
    const mapped = EN_EXCEPTIONS[lower]!.map((part, idx) => {
      if (idx === 0 && core[0] === core[0]?.toUpperCase()) {
        return part.charAt(0).toUpperCase() + part.slice(1);
      }
      return part;
    });
    if (leading) mapped[0] = leading + mapped[0];
    if (trailing) mapped[mapped.length - 1] += trailing;
    return mapped;
  }

  if (core.length <= 3 || !VOWELS.test(core)) {
    return [clean];
  }

  const matches = [...core.matchAll(VOWEL_GROUP_REGEX)];
  if (matches.length <= 1) return [clean];

  // English / French silent trailing 'e'
  let effectiveMatches = matches;
  const lastMatch = matches[matches.length - 1];
  if (
    (lang.startsWith('en') || lang.startsWith('fr')) &&
    lastMatch &&
    lastMatch[0].toLowerCase() === 'e' &&
    lastMatch.index !== undefined &&
    lastMatch.index + 1 === core.length &&
    matches.length > 1 &&
    !/[bcdfghjklmnpqrstvwxz]le$/i.test(core)
  ) {
    effectiveMatches = matches.slice(0, -1);
  }

  if (effectiveMatches.length <= 1) return [clean];

  const syllables: string[] = [];
  let cursor = 0;

  for (let i = 0; i < effectiveMatches.length - 1; i++) {
    const curr = effectiveMatches[i]!;
    const next = effectiveMatches[i + 1]!;
    const currEnd = (curr.index ?? 0) + curr[0].length;
    const nextStart = next.index ?? currEnd;
    const consonantSpan = nextStart - currEnd;

    const splitAt = consonantSpan <= 1 ? currEnd : currEnd + Math.floor(consonantSpan / 2);
    syllables.push(core.slice(cursor, splitAt));
    cursor = splitAt;
  }

  syllables.push(core.slice(cursor));
  const filtered = syllables.filter(Boolean);
  if (filtered.length === 0) return [clean];
  if (leading) filtered[0] = leading + filtered[0];
  if (trailing) filtered[filtered.length - 1] += trailing;
  return filtered;
}
