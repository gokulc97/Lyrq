import {CustomFontEntry, LyricsFontFamily} from '@/core/types';

export interface LyricsFontOption {
  id: string;
  label: string;
  shortLabel: string;
  nativeFontName?: string;
  englishOnly: boolean;
  isCustom?: boolean;
  filePath?: string;
  description: string;
}

export const BUILTIN_FONT_OPTIONS: readonly LyricsFontOption[] = [
  {
    id: 'poppins',
    label: 'Poppins (Default)',
    shortLabel: 'Poppins',
    nativeFontName: 'Poppins-Bold',
    englishOnly: true,
    description: 'Clean bold geometric typeface (bundled OTF)',
  },
  {
    id: 'raybees',
    label: 'Raybees',
    shortLabel: 'Raybees',
    nativeFontName: 'Raybees-Regular',
    englishOnly: true,
    description: 'Stylized display font for English lyrics (bundled OTF)',
  },
  {
    id: 'system',
    label: 'System Sans',
    shortLabel: 'System',
    nativeFontName: undefined,
    englishOnly: false,
    description: 'Android default sans-serif typeface',
  },
  {
    id: 'serif',
    label: 'Editorial Serif',
    shortLabel: 'Serif',
    nativeFontName: 'serif',
    englishOnly: false,
    description: 'Classic high-contrast serif typography',
  },
  {
    id: 'mono',
    label: 'Studio Mono',
    shortLabel: 'Mono',
    nativeFontName: 'monospace',
    englishOnly: false,
    description: 'Fixed-width monospace typography',
  },
  {
    id: 'condensed',
    label: 'Condensed',
    shortLabel: 'Condensed',
    nativeFontName: 'sans-serif-condensed',
    englishOnly: false,
    description: 'Compact condensed sans-serif for multi-line clarity',
  },
  {
    id: 'casual',
    label: 'Casual Handwritten',
    shortLabel: 'Casual',
    nativeFontName: 'casual',
    englishOnly: false,
    description: 'Expressive handwritten-style Android system font',
  },
];

export const LYRICS_FONT_OPTIONS = BUILTIN_FONT_OPTIONS;

const EXPLICIT_NON_ENGLISH_LATIN_LANGS = new Set([
  'es',
  'fr',
  'de',
  'pt',
  'it',
  'nl',
  'sv',
  'no',
  'da',
  'fi',
  'pl',
  'tr',
  'vi',
  'id',
  'ms',
  'tl',
  'ro',
  'cs',
  'hu',
]);

const NON_LATIN_SCRIPT_REGEX =
  /[\u0370-\u1DFF\u2C00-\uD7FF\uF900-\uFAFF\uFB00-\uFDFF\uFE70-\uFEFF]/;
const NON_ENGLISH_LATIN_DIACRITIC_REGEX = /[\u00C0-\u024F]/;
const ASCII_LETTER_REGEX = /[A-Za-z]/;

export function getAllFontOptions(customFonts: CustomFontEntry[] = []): LyricsFontOption[] {
  const customOptions: LyricsFontOption[] = customFonts.map(cf => ({
    id: cf.id,
    label: `${cf.name} (.${cf.extension.toUpperCase()})`,
    shortLabel: cf.name,
    nativeFontName: cf.nativeFontName,
    englishOnly: false,
    isCustom: true,
    filePath: cf.filePath,
    description: `Uploaded custom ${cf.extension.toUpperCase()} font`,
  }));
  return [...BUILTIN_FONT_OPTIONS, ...customOptions];
}

export function normalizeLyricsFontFamily(
  raw?: string | null,
  customFonts: CustomFontEntry[] = [],
): LyricsFontFamily {
  const trimmed = (raw ?? '').trim();
  const lower = trimmed.toLowerCase();
  switch (lower) {
    case 'raybees':
    case 'raybees-regular':
      return 'raybees';
    case 'poppins':
    case 'poppins-bold':
      return 'poppins';
    case 'system':
      return 'system';
    case 'serif':
      return 'serif';
    case 'mono':
    case 'monospace':
      return 'mono';
    case 'condensed':
    case 'sans-serif-condensed':
      return 'condensed';
    case 'casual':
      return 'casual';
    default: {
      const matchedCustom = customFonts.find(
        c => c.id === trimmed || c.nativeFontName === trimmed,
      );
      if (matchedCustom) return matchedCustom.id;
      if (trimmed.startsWith('custom_')) return trimmed;
      return 'poppins';
    }
  }
}

export function isEnglishLanguageCode(language?: string | null): boolean {
  const normalized = (language ?? '').trim().toLowerCase();
  if (!normalized || normalized === 'und' || normalized === 'unknown') return true;
  const base = normalized.split(/[-_]/)[0] ?? '';
  if (!base || base === 'und' || base === 'unknown' || base === 'en' || base === 'eng' || base === 'english') {
    return true;
  }
  return !EXPLICIT_NON_ENGLISH_LATIN_LANGS.has(base);
}

export function isEnglishLyricsText(
  text?: string | null,
  language?: string | null,
): boolean {
  if (!text) return false;
  if (!isEnglishLanguageCode(language)) return false;
  if (NON_LATIN_SCRIPT_REGEX.test(text)) return false;
  if (NON_ENGLISH_LATIN_DIACRITIC_REGEX.test(text)) return false;
  return ASCII_LETTER_REGEX.test(text);
}

export function isCustomBundledLyricsFont(fontFamily?: string | null): boolean {
  return (
    fontFamily === 'Poppins-Bold' ||
    fontFamily === 'Raybees-Regular' ||
    Boolean(fontFamily && fontFamily.startsWith('custom_'))
  );
}

/**
 * Resolves the effective React Native & native Android typeface name for a lyric segment.
 * Supports built-ins (Poppins default, Raybees, Serif, Mono, Condensed, Casual, System)
 * AND user-uploaded .ttf/.otf custom fonts.
 */
export function resolveLyricsFontFamily(
  selectedFont: LyricsFontFamily | undefined,
  text?: string | null,
  language?: string | null,
  customFonts: CustomFontEntry[] = [],
): string | undefined {
  const effective = normalizeLyricsFontFamily(selectedFont, customFonts);
  const custom = customFonts.find(c => c.id === effective || c.nativeFontName === effective);
  if (custom) {
    return custom.nativeFontName;
  }

  switch (effective) {
    case 'poppins':
      return !text || isEnglishLyricsText(text, language) ? 'Poppins-Bold' : undefined;
    case 'raybees':
      return !text || isEnglishLyricsText(text, language) ? 'Raybees-Regular' : undefined;
    case 'serif':
      return 'serif';
    case 'mono':
      return 'monospace';
    case 'condensed':
      return 'sans-serif-condensed';
    case 'casual':
      return 'casual';
    case 'system':
    default:
      return undefined;
  }
}

/**
 * Resolves the app-wide UI font family (Settings -> Font).
 */
export function resolveAppFontFamily(
  selectedFont: LyricsFontFamily | undefined,
  customFonts: CustomFontEntry[] = [],
): string | undefined {
  const effective = normalizeLyricsFontFamily(selectedFont, customFonts);
  const custom = customFonts.find(c => c.id === effective || c.nativeFontName === effective);
  if (custom) return custom.nativeFontName;

  switch (effective) {
    case 'poppins':
      return 'Poppins-Bold';
    case 'raybees':
      return 'Raybees-Regular';
    case 'serif':
      return 'serif';
    case 'mono':
      return 'monospace';
    case 'condensed':
      return 'sans-serif-condensed';
    case 'casual':
      return 'casual';
    case 'system':
    default:
      return undefined;
  }
}
