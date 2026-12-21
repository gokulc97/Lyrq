import {LyricsDisplayMode, LyricsStyleSettings} from '@/core/types';

export interface ResolvedLyricsColors {
  activeColor: string;
  completedColor: string;
  upcomingColor: string;
  glowColor: string;
  selectedActiveSwatch: string;
  selectedCompletedSwatch: string;
}

export const DEFAULT_COMPLETED_COLOR_TOKEN = 'default';

export const MODE_COLOR_LABELS: Record<
  LyricsDisplayMode,
  {
    activeHeading: string;
    activeHint: string;
    completedHeading: string;
    completedHint: string;
  }
> = {
  line: {
    activeHeading: 'ACTIVE LINE COLOR',
    activeHint: 'Highlights the entire current active line',
    completedHeading: 'COMPLETED LINE COLOR',
    completedHint: 'Color applied after the line finishes',
  },
  word: {
    activeHeading: 'ACTIVE WORD COLOR',
    activeHint: 'Applies to active & completed words until the line completes',
    completedHeading: 'COMPLETED WORD LINE COLOR',
    completedHint: 'Color applied once the entire line completes',
  },
  syllable: {
    activeHeading: 'ACTIVE SYLLABLE COLOR',
    activeHint: 'Applies to active & completed syllables until the line completes',
    completedHeading: 'COMPLETED SYLLABLE LINE COLOR',
    completedHint: 'Color applied once the entire line completes',
  },
  phoneme: {
    activeHeading: 'ACTIVE PHONEME COLOR',
    activeHint: 'Applies to active & completed phonemes until the line completes',
    completedHeading: 'COMPLETED PHONEME LINE COLOR',
    completedHint: 'Color applied once the entire line completes',
  },
};

function hexToRgba(hex: string, alpha: number): string | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function withColorAlpha(color: string, alpha: number): string {
  const fromHex = hexToRgba(color, alpha);
  if (fromHex) return fromHex;
  if (color.startsWith('rgba(') || color.startsWith('rgb(')) {
    const inner = color.slice(color.indexOf('(') + 1, color.lastIndexOf(')'));
    const parts = inner.split(',').map(p => p.trim());
    if (parts.length >= 3) {
      return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${alpha})`;
    }
  }
  return color;
}

/**
 * Resolves cumulative active highlight color, completed (past-line) color,
 * upcoming dimmed color, and glow color strictly for the current displayMode
 * and theme brightness.
 */
export function resolveLyricsColorsForMode(
  styleSettings: LyricsStyleSettings,
  displayMode: LyricsDisplayMode,
  isLightTheme: boolean,
  enableGlow: boolean,
): ResolvedLyricsColors {
  const defaultActive = isLightTheme ? '#0F172A' : '#FFFFFF';
  const defaultCompleted = isLightTheme
    ? 'rgba(15, 23, 42, 0.44)'
    : 'rgba(255, 255, 255, 0.44)';
  const upcomingColor = isLightTheme
    ? 'rgba(15, 23, 42, 0.28)'
    : 'rgba(255, 255, 255, 0.30)';

  const override = styleSettings.modeColors?.[displayMode];
  const rawActive = override?.activeColor?.trim();
  const rawCompleted = override?.completedColor?.trim();

  const activeColor =
    rawActive && !(isLightTheme && rawActive.toUpperCase() === '#FFFFFF')
      ? rawActive
      : defaultActive;

  let completedColor = defaultCompleted;
  if (rawCompleted && rawCompleted !== DEFAULT_COMPLETED_COLOR_TOKEN) {
    // Keep completed past lines slightly softer when a solid hex color is picked
    completedColor = rawCompleted.startsWith('#')
      ? withColorAlpha(rawCompleted, 0.65)
      : rawCompleted;
  }

  const glowAlpha = isLightTheme ? 0.2 : 0.72;
  const zeroGlow = isLightTheme ? 'rgba(15, 23, 42, 0.0)' : 'rgba(255, 255, 255, 0.0)';
  const glowColor = enableGlow ? withColorAlpha(activeColor, glowAlpha) : zeroGlow;

  return {
    activeColor,
    completedColor,
    upcomingColor,
    glowColor,
    selectedActiveSwatch: rawActive || '#FFFFFF',
    selectedCompletedSwatch: rawCompleted || DEFAULT_COMPLETED_COLOR_TOKEN,
  };
}
