import {AppFontSettings, ColorPair, CustomFontEntry} from '@/core/types';
import {resolveAppFontFamily} from '@/features/lyrics/synchronization/lyricsFontResolver';

export interface AppTheme {
  pairId: string;
  pairName: string;
  isLight: boolean;
  mode: 'light' | 'dark';
  primaryColor: string;
  secondaryColor: string;
  swapped: boolean;
  background: string;
  surface: string;
  surfaceElevated: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  onAccent: string;
  success: string;
  warning: string;
  danger: string;
  appFontFamily: string | undefined;
  appFontSizeScale: number;
  appLineSpacingScale: number;
}

export function parseHexRgb(hex: string): {r: number; g: number; b: number} | null {
  const clean = hex.trim().replace(/^#/, '');
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map(ch => ch + ch)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return null;
  return {
    r: parseInt(expanded.slice(0, 2), 16),
    g: parseInt(expanded.slice(2, 4), 16),
    b: parseInt(expanded.slice(4, 6), 16),
  };
}

export function isValidHexColor(hex: string): boolean {
  return parseHexRgb(hex) !== null;
}

export function normalizeHexColor(hex: string, fallback = '#000000'): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return fallback;
  const toHex = (v: number) => v.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

export function computeRelativeLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0;
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const l1 = computeRelativeLuminance(hexA);
  const l2 = computeRelativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export function blendHexColors(baseHex: string, targetHex: string, amount: number): string {
  const a = parseHexRgb(baseHex);
  const b = parseHexRgb(targetHex);
  if (!a || !b) return baseHex;
  const t = Math.max(0, Math.min(1, amount));
  const mix = (x: number, y: number) => Math.round(x + (y - x) * t);
  const toHex = (v: number) => v.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(mix(a.r, b.r))}${toHex(mix(a.g, b.g))}${toHex(mix(a.b, b.b))}`;
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${a})`;
}

/**
 * Builds the app-wide theme from the active Primary/Secondary ColorPair.
 * - Normal (swapColors = false): Primary = background, Secondary = text & accent
 * - Swapped (swapColors = true): Secondary = background, Primary = text & accent
 */
export function createThemeFromColorPair(
  pair: ColorPair,
  swapColors: boolean,
  appFont?: AppFontSettings,
  customFonts: CustomFontEntry[] = [],
): AppTheme {
  const primary = normalizeHexColor(pair.primary, '#09090E');
  const secondary = normalizeHexColor(pair.secondary, '#FF5E7E');

  const background = swapColors ? secondary : primary;
  const foreground = swapColors ? primary : secondary;

  const bgLuminance = computeRelativeLuminance(background);
  const isLight = bgLuminance > 0.42;

  const surface = isLight
    ? blendHexColors(background, '#0F172A', 0.06)
    : blendHexColors(background, '#FFFFFF', 0.065);
  const surfaceElevated = isLight
    ? blendHexColors(background, '#0F172A', 0.115)
    : blendHexColors(background, '#FFFFFF', 0.12);

  const ink = pair.id === 'signal_green' && !swapColors ? '#F5F6F3' : foreground;
  const cardBorder = hexWithAlpha(ink, isLight ? 0.15 : 0.16);
  const textSecondary = blendHexColors(ink, background, 0.22);
  const textMuted = blendHexColors(ink, background, 0.48);

  const accentLuminance = computeRelativeLuminance(foreground);
  const onAccent = accentLuminance > 0.18 ? '#0B0C10' : '#FFFFFF';

  return {
    pairId: pair.id,
    pairName: pair.name,
    isLight,
    mode: isLight ? 'light' : 'dark',
    primaryColor: primary,
    secondaryColor: secondary,
    swapped: swapColors,
    background,
    surface,
    surfaceElevated,
    cardBorder,
    textPrimary: ink,
    textSecondary,
    textMuted,
    accent: foreground,
    onAccent,
    success: isLight ? '#15803D' : '#22C55E',
    warning: isLight ? '#B45309' : '#F59E0B',
    danger: isLight ? '#B91C1C' : '#EF4444',
    appFontFamily: resolveAppFontFamily(appFont?.fontFamily, customFonts),
    appFontSizeScale: appFont?.fontSizeScale ?? 1.0,
    appLineSpacingScale: appFont?.lineSpacingScale ?? 1.0,
  };
}
