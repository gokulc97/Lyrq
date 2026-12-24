import React from 'react';
import {Text, TextStyle} from 'react-native';

const palette: Record<string, string> = require('../../../../android/app/src/main/assets/lyric_colors.json');
const inks = new Map<string, TextStyle>();
for (const [color, words] of Object.entries(palette)) {
  const rgb = parseInt(color.slice(1), 16);
  const luma = 299 * (rgb >> 16) + 587 * ((rgb >> 8) & 255) + 114 * (rgb & 255);
  const ink: TextStyle = {
    color,
    textShadowColor: luma > 145000 ? '#101218CC' : '#FFFFFFCC',
    textShadowOffset: {width: 0, height: 0},
    textShadowRadius: 3,
  };
  for (const word of words.split(' ')) inks.set(word, ink);
}

// Include dependent vowel signs and viramas in Tamil. Use UTF-16 offsets
// throughout so the result can also be applied to partial karaoke syllables.
export function lyricInks(text: string) {
  const hits: {start: number; end: number; ink: TextStyle}[] = [];
  const tokens = /[\p{L}\p{M}\p{N}]+/gu;
  let token;
  while ((token = tokens.exec(text))) {
    const ink = inks.get(token[0].toLowerCase().normalize());
    if (ink) hits.push({start: token.index, end: tokens.lastIndex, ink});
  }
  return hits;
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
