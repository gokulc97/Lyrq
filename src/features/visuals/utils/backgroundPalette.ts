import {GeneratedBackgroundPalette, VisualEffectType} from '@/core/types';

export interface CinematicRenderPalette {
  key: string;
  primary: string;
  secondary: string;
  deep: string;
  highlight: string;
}

export const REFERENCE_BACKGROUND_PALETTE: CinematicRenderPalette = {
  key: 'reference-gradient-v1',
  primary: '#07549B',
  secondary: '#2685D2',
  deep: '#06162D',
  highlight: '#A9D7F4',
};

const CURATED_HUES = [
  198, // cyan
  216, // blue
  238, // indigo
  265, // violet
  286, // purple
  320, // magenta
  342, // pink / red
  14, // orange-red
  34, // amber
  52, // yellow
  105, // green
  168, // teal
];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface HslColor {
  h: number;
  s: number;
  l: number;
}

function parseHexColor(value: string | null | undefined): RgbColor | null {
  if (!value) return null;
  const raw = value.trim();
  const short = raw.match(/^#([0-9a-f]{3})$/i);
  const full = raw.match(/^#([0-9a-f]{6})$/i);
  const hex = short
    ? `${short[1]![0]}${short[1]![0]}${short[1]![1]}${short[1]![1]}${short[1]![2]}${short[1]![2]}`
    : full?.[1];
  if (!hex) return null;
  const numeric = Number.parseInt(hex, 16);
  return {
    r: (numeric >> 16) & 0xff,
    g: (numeric >> 8) & 0xff,
    b: numeric & 0xff,
  };
}

function rgbToHsl({r, g, b}: RgbColor): HslColor {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;

  if (delta !== 0) {
    if (max === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (max === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
  }

  return {h: (hue + 360) % 360, s: saturation, l: lightness};
}

function hslToHex({h, s, l}: HslColor): string {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const sector = h / 60;
  const x = chroma * (1 - Math.abs((sector % 2) - 1));
  const [red, green, blue] =
    sector < 1
      ? [chroma, x, 0]
      : sector < 2
        ? [x, chroma, 0]
        : sector < 3
          ? [0, chroma, x]
          : sector < 4
            ? [0, x, chroma]
            : sector < 5
              ? [x, 0, chroma]
              : [chroma, 0, x];
  const match = l - chroma / 2;
  const toChannel = (channel: number): string =>
    Math.round((channel + match) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toChannel(red)}${toChannel(green)}${toChannel(blue)}`.toUpperCase();
}

function colorDistance(first: string, second: string): number {
  const a = parseHexColor(first);
  const b = parseHexColor(second);
  if (!a || !b) return 0;
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

function constrainForLyrics(raw: string | null | undefined, fallbackHue: number): string | null {
  const rgb = parseHexColor(raw);
  if (!rgb) return null;
  const hsl = rgbToHsl(rgb);
  const hue = hsl.s < 0.14 ? fallbackHue : hsl.h;
  return hslToHex({
    h: hue,
    s: clamp(hsl.s < 0.14 ? 0.32 : hsl.s, 0.26, 0.82),
    l: clamp(hsl.l, 0.21, 0.52),
  });
}

function deriveCompanion(color: string): string {
  const rgb = parseHexColor(color);
  if (!rgb) return '#2785D2';
  const hsl = rgbToHsl(rgb);
  return hslToHex({
    h: (hsl.h + 36) % 360,
    s: clamp(hsl.s * 0.9 + 0.05, 0.3, 0.76),
    l: clamp(hsl.l * 0.9, 0.24, 0.48),
  });
}

function darken(color: string): string {
  const rgb = parseHexColor(color);
  if (!rgb) return REFERENCE_BACKGROUND_PALETTE.deep;
  const hsl = rgbToHsl(rgb);
  return hslToHex({h: hsl.h, s: clamp(hsl.s * 0.8, 0.18, 0.66), l: clamp(hsl.l * 0.48, 0.1, 0.24)});
}

function soften(color: string): string {
  const rgb = parseHexColor(color);
  if (!rgb) return REFERENCE_BACKGROUND_PALETTE.highlight;
  const hsl = rgbToHsl(rgb);
  return hslToHex({h: hsl.h, s: clamp(hsl.s * 0.46, 0.18, 0.42), l: clamp(hsl.l + 0.26, 0.58, 0.76)});
}

function nextRandom(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

/** Produces a stable, intentionally harmonious pair rather than arbitrary RGB noise. */
export function generateRandomBackgroundPalette(seed = Date.now()): GeneratedBackgroundPalette {
  const random = nextRandom(seed);
  const baseHue = CURATED_HUES[Math.floor(random() * CURATED_HUES.length)] ?? 216;
  const hue = (baseHue + (random() - 0.5) * 20 + 360) % 360;
  const relation = random();
  const secondaryHue =
    relation < 0.68
      ? (hue + (random() > 0.5 ? 32 : -32) + 360) % 360 // analogous
      : (hue + (random() > 0.5 ? 150 : 210)) % 360; // restrained complementary
  const primary = hslToHex({
    h: hue,
    s: 0.52 + random() * 0.22,
    l: 0.3 + random() * 0.12,
  });
  const secondary = hslToHex({
    h: secondaryHue,
    s: 0.43 + random() * 0.24,
    l: 0.29 + random() * 0.14,
  });
  return {
    id: `random-${seed.toString(36)}`,
    primary,
    secondary,
    generatedAt: seed,
  };
}

export function normalizeRandomBackgroundPalette(
  palette: Partial<GeneratedBackgroundPalette> | null | undefined,
): GeneratedBackgroundPalette {
  const generatedAt = typeof palette?.generatedAt === 'number' ? palette.generatedAt : Date.now();
  const fallback = generateRandomBackgroundPalette(generatedAt);
  const primary = constrainForLyrics(palette?.primary, 216) ?? fallback.primary;
  const candidateSecondary = constrainForLyrics(palette?.secondary, 267) ?? fallback.secondary;
  return {
    id: typeof palette?.id === 'string' && palette.id.length > 0 ? palette.id : fallback.id,
    primary,
    secondary: colorDistance(primary, candidateSecondary) >= 48 ? candidateSecondary : deriveCompanion(primary),
    generatedAt,
  };
}

export function makeAlbumArtPalette(
  primaryRaw: string | null | undefined,
  secondaryRaw: string | null | undefined,
  artworkIdentity: string,
): GeneratedBackgroundPalette | null {
  const primary = constrainForLyrics(primaryRaw, 216);
  if (!primary) return null;
  const candidateSecondary = constrainForLyrics(secondaryRaw, 267);
  return {
    id: `artwork-${artworkIdentity}`,
    primary,
    secondary:
      candidateSecondary && colorDistance(primary, candidateSecondary) >= 48
        ? candidateSecondary
        : deriveCompanion(primary),
    generatedAt: 0,
  };
}

function renderPaletteFromGenerated(palette: GeneratedBackgroundPalette): CinematicRenderPalette {
  return {
    key: palette.id,
    primary: palette.primary,
    secondary: palette.secondary,
    deep: darken(palette.primary),
    highlight: soften(palette.secondary),
  };
}

export function resolveCinematicPalette(
  effectType: VisualEffectType,
  randomPalette: GeneratedBackgroundPalette,
  artworkPrimary: string | null | undefined,
  artworkSecondary: string | null | undefined,
  artworkIdentity: string,
): CinematicRenderPalette {
  if (effectType === 'random') {
    return renderPaletteFromGenerated(normalizeRandomBackgroundPalette(randomPalette));
  }
  if (effectType === 'album_art_generated') {
    const albumPalette = makeAlbumArtPalette(artworkPrimary, artworkSecondary, artworkIdentity);
    return albumPalette ? renderPaletteFromGenerated(albumPalette) : REFERENCE_BACKGROUND_PALETTE;
  }
  return REFERENCE_BACKGROUND_PALETTE;
}

export function isCinematicBackground(effectType: VisualEffectType): boolean {
  return effectType !== 'none';
}
