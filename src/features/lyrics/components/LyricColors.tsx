import React from 'react';
import {Text, TextStyle} from 'react-native';

import {blendHexColors, computeContrastRatio, computeRelativeLuminance} from '@/core/theme/themes';

const palette: Record<string, string> = require('../../../../android/app/src/main/assets/lyric_colors.json');
const colors = new Map<string, string>();
for (const [color, words] of Object.entries(palette)) {
  for (const word of words.split(' ')) colors.set(word, color);
}

// Match Android LyricInk. Retain the named hue when readable, otherwise
// shift its lightness against the actual plate. Never draw a halo or stroke.
const styles = new Map<string, TextStyle>();
function inkOn(color: string, background: string): TextStyle {
  const key = color + background;
  const cached = styles.get(key);
  if (cached) return cached;
  const target = computeRelativeLuminance(background) > 0.179 ? '#000000' : '#FFFFFF';
  let rgb = color;
  for (let i = 1; i <= 16 && computeContrastRatio(rgb, background) < 4.5; i++) {
    rgb = blendHexColors(color, target, i / 16);
  }
  const style = {color: rgb, textShadowColor: 'transparent', textShadowRadius: 0};
  if (styles.size >= 512) styles.clear();
  styles.set(key, style);
  return style;
}

// Include dependent vowel signs and viramas in Tamil. Use UTF-16 offsets
// throughout so the result can also be applied to partial karaoke syllables.
export function lyricInks(text: string, background = '#101114') {
  const hits: {start: number; end: number; ink: TextStyle}[] = [];
  const tokens = /[\p{L}\p{M}\p{N}]+/gu;
  let token;
  while ((token = tokens.exec(text))) {
    const color = colors.get(token[0].toLowerCase().normalize());
    if (color) hits.push({start: token.index, end: tokens.lastIndex, ink: inkOn(color, background)});
  }
  return hits;
}

export function lyricTextOn(text: string, background: string) {
  return coloredLyricText(text, lyricInks(text, background));
}

export function coloredLyricText(text: string, hits = lyricInks(text), offset = 0) {
  if (!hits.length) return text;
  const children: React.ReactNode[] = [];
  let cursor = 0;
  for (const hit of hits) {
    const start = Math.max(0, hit.start - offset);
    const end = Math.min(text.length, hit.end - offset);
    if (end <= start) continue;
    if (cursor < start) children.push(text.slice(cursor, start));
    children.push(<Text key={start} style={hit.ink}>{text.slice(start, end)}</Text>);
    cursor = end;
  }
  if (cursor === 0) return text;
  if (cursor < text.length) children.push(text.slice(cursor));
  return children;
}
