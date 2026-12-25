import {DEFAULT_LYRICS_STYLE} from '@/core/constants/defaults';
import {LYRICS_PRESENTATIONS, LyricsPresentationStyle, LyricsStyleSettings} from '@/core/types';

export function restorePresentation(saved: unknown): LyricsPresentationStyle {
  if (saved == null) {
    return 'poster';
  }
  // Classic karaoke and floating used the Apple renderer before their retirement.
  return LYRICS_PRESENTATIONS.find(style => style === saved) ?? 'apple_music';
}

type SavedStyle = Partial<LyricsStyleSettings> & {
  activeWordColor?: string;
  activeSyllableColor?: string;
  completedSyllableColor?: string;
  inactiveOpacity?: number;
  backgroundOpacity?: number;
};

export function restoreLyricsStyle(saved: SavedStyle = {}): LyricsStyleSettings {
  const next = {...DEFAULT_LYRICS_STYLE, ...saved};
  const colors = {...next.modeColors};
  // Old versions saved defaults even when the user never chose a color.
  const migrate = (
    mode: 'word' | 'syllable',
    key: 'activeColor' | 'completedColor',
    color: string | undefined,
    oldDefault: string,
  ) => {
    if (typeof color === 'string' && /^#[\da-f]{6}$/i.test(color) &&
        color.toUpperCase() !== oldDefault && !colors[mode]?.[key]) {
      colors[mode] = {...colors[mode], [key]: color};
      next.modeColors = colors;
    }
  };
  migrate('word', 'activeColor', next.activeWordColor, '#FFFFFF');
  migrate('syllable', 'activeColor', next.activeSyllableColor, '#FF5E7E');
  migrate('syllable', 'completedColor', next.completedSyllableColor, '#E2E8F0');
  delete next.activeWordColor;
  delete next.activeSyllableColor;
  delete next.completedSyllableColor;
  delete next.inactiveOpacity;
  delete next.backgroundOpacity;
  return next;
}
