import {detectLyricsLanguage} from '@/core/utils/syllabifier';
import {LyricLine, LyricSyllable, LyricWord, SyncLevel} from '../models/lyrics';

const YRC_LINE_REGEX = /^\[(\d+),(\d+)\](.*)$/;
const YRC_TOKEN_REGEX = /\((\d+),(\d+),\d+\)(.*?)(?=\(\d+,\d+,\d+\)|$)/g;

export interface ParsedYrcResult {
  lines: LyricLine[];
  syncLevel: SyncLevel;
  language: string;
  plainLyrics: string;
}

/**
 * Parses NetEase YRC / Klyric syllable & character-level karaoke format:
 * [lineStartMs,lineDurationMs](sylStartMs,sylDurationMs,0)Syl(nextStartMs,dur,0)la...
 */
export function parseYrc(rawYrc: string): ParsedYrcResult {
  const rawLines = rawYrc.split(/\r?\n/);
  const lines: LyricLine[] = [];
  let hasMultiSylWords = false;
  let hasTokens = false;

  let lineIdx = 0;
  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('{')) continue;

    const lineMatch = trimmed.match(YRC_LINE_REGEX);
    if (!lineMatch) continue;

    const lineStart = parseInt(lineMatch[1]!, 10);
    const lineDur = parseInt(lineMatch[2]!, 10);
    const body = lineMatch[3] ?? '';

    const tokens: Array<{text: string; startMs: number; endMs: number; endsWithSpace: boolean}> = [];
    let tMatch: RegExpExecArray | null;
    YRC_TOKEN_REGEX.lastIndex = 0;

    while ((tMatch = YRC_TOKEN_REGEX.exec(body)) !== null) {
      const startMs = parseInt(tMatch[1]!, 10);
      const durMs = parseInt(tMatch[2]!, 10);
      const rawTxt = tMatch[3] ?? '';
      if (!rawTxt) continue;
      if (/^\s/.test(rawTxt) && tokens.length) tokens[tokens.length - 1]!.endsWithSpace = true;
      hasTokens = true;
      tokens.push({
        text: rawTxt.trim(),
        startMs,
        endMs: startMs + Math.max(0, durMs),
        endsWithSpace: /\s$/.test(rawTxt),
      });
    }

    const words: LyricWord[] = [];
    if (tokens.length > 0) {
      let currentSyls: LyricSyllable[] = [];
      let wIdx = 0;

      const flush = () => {
        if (currentSyls.length === 0) return;
        if (currentSyls.length > 1) hasMultiSylWords = true;
        const first = currentSyls[0]!;
        const last = currentSyls[currentSyls.length - 1]!;
        words.push({
          id: `yw_${lineIdx}_${wIdx++}`,
          text: currentSyls.map(s => s.text).join(''),
          startTimeMs: first.startTimeMs,
          endTimeMs: last.endTimeMs,
          syllables: currentSyls,
        });
        currentSyls = [];
      };

      tokens.forEach((tk, idx) => {
        if (tk.text) {
          currentSyls.push({
            id: `ys_${lineIdx}_${idx}`,
            text: tk.text,
            startTimeMs: tk.startMs,
            endTimeMs: tk.endMs,
            confidence: 0.96,
            source: 'native',
          });
        }
        if (tk.endsWithSpace) flush();
      });
      flush();
    }

    const text = words.map(w => w.text).join(' ').trim();
    if (!text) continue;

    lines.push({
      id: `yl_${lineIdx}`,
      index: lineIdx,
      text,
      startTimeMs: lineStart,
      endTimeMs: lineStart + Math.max(0, lineDur),
      confidence: 0.96,
      words: words.length > 0 ? words : undefined,
    });
    lineIdx++;
  }

  const plainLyrics = lines.map(l => l.text).join('\n');
  const language = detectLyricsLanguage(plainLyrics);
  const syncLevel: SyncLevel = hasMultiSylWords
    ? 'syllable'
    : hasTokens
    ? /[\u3040-\u9FFF\uAC00-\uD7AF]/.test(plainLyrics)
      ? 'character'
      : 'word'
    : lines.length > 0
    ? 'line'
    : 'plain';

  if (syncLevel === 'word') {
    for (const line of lines) line.words?.forEach(w => { delete w.syllables; });
  }
  return {lines, syncLevel, language, plainLyrics};
}
