import {detectLyricsLanguage} from '@/core/utils/syllabifier';
import {LyricLine, LyricSyllable, LyricWord, SyncLevel} from '../models/lyrics';

function parseTtmlTimestamp(ts: string): number {
  const clean = ts.trim();
  if (!clean) return 0;
  if (/^\d+(\.\d+)?ms$/i.test(clean)) return Math.round(parseFloat(clean));
  if (/^\d+(\.\d+)?s$/i.test(clean)) {
    return Math.round(parseFloat(clean.slice(0, -1)) * 1000);
  }
  const parts = clean.split(':');
  if (parts.length === 3) {
    const h = parseInt(parts[0]!, 10) || 0;
    const m = parseInt(parts[1]!, 10) || 0;
    const s = parseFloat(parts[2]!) || 0;
    return Math.round((h * 3600 + m * 60 + s) * 1000);
  }
  if (parts.length === 2) {
    const m = parseInt(parts[0]!, 10) || 0;
    const s = parseFloat(parts[1]!) || 0;
    return Math.round((m * 60 + s) * 1000);
  }
  const num = parseFloat(clean);
  return Number.isFinite(num) ? Math.round(num * 1000) : 0;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export interface ParsedTtmlResult {
  lines: LyricLine[];
  syncLevel: SyncLevel;
  language: string;
  plainLyrics: string;
}

/**
 * Parses Apple Music / LiriQo TTML XML with <p> lines and <span> syllable/word nodes.
 * Supports multi-span syllable grouping inside words and ttm:role="x-bg" background vocals.
 */
export function parseTtml(ttmlXml: string): ParsedTtmlResult {
  const langMatch = ttmlXml.match(/xml:lang=["']([^"']+)["']/i);
  const timingModeMatch = ttmlXml.match(/itunes:timing=["']([^"']+)["']/i);
  const timingMode = timingModeMatch?.[1]?.toLowerCase() ?? '';

  const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  const spanRegex = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;

  const lines: LyricLine[] = [];
  let hasSyllables = timingMode === 'syllable';
  let hasWords = timingMode === 'word';

  let pMatch: RegExpExecArray | null;
  let lineIdx = 0;

  while ((pMatch = pRegex.exec(ttmlXml)) !== null) {
    const attrs = pMatch[1] ?? '';
    const inner = pMatch[2] ?? '';

    const beginAttr = attrs.match(/\bbegin=["']([^"']+)["']/i)?.[1];
    const endAttr = attrs.match(/\bend=["']([^"']+)["']/i)?.[1];
    const isBg = /ttm:role=["']x-bg["']/i.test(attrs);
    const speakerId = attrs.match(/\bttm:agent\s*=\s*["']#?([^"']+)["']/i)?.[1]?.trim();
    const align = attrs.match(/\b(?:tts:)?textAlign\s*=\s*["'](left|right|start|end)["']/i)?.[1]?.toLowerCase();

    const lineStart = beginAttr ? parseTtmlTimestamp(beginAttr) : 0;
    const lineEnd = endAttr ? parseTtmlTimestamp(endAttr) : lineStart + 3000;

    // Extract spans with trailing space awareness to group syllable spans into words
    const spans: Array<{text: string; startMs: number; endMs: number; hasTrailingSpace: boolean}> = [];
    let sMatch: RegExpExecArray | null;
    spanRegex.lastIndex = 0;

    while ((sMatch = spanRegex.exec(inner)) !== null) {
      const sAttrs = sMatch[1] ?? '';
      if (/ttm:role=["']x-bg["']/i.test(sAttrs)) continue;
      const sb = sAttrs.match(/\bbegin=["']([^"']+)["']/i)?.[1];
      const se = sAttrs.match(/\bend=["']([^"']+)["']/i)?.[1];
      if (!sb || !se) continue;

      const rawText = decodeXmlEntities(sMatch[2]!.replace(/<[^>]+>/g, ''));
      const afterSpanChar = inner.charAt(sMatch.index + sMatch[0].length);
      const hasTrailingSpace = /\s$/.test(rawText) || /\s/.test(afterSpanChar);
      if (/^\s/.test(rawText) && spans.length) spans[spans.length - 1]!.hasTrailingSpace = true;
      const clean = rawText.trim();
      if (!clean) continue;

      spans.push({
        text: clean,
        startMs: parseTtmlTimestamp(sb),
        endMs: parseTtmlTimestamp(se),
        hasTrailingSpace,
      });
    }

    const words: LyricWord[] = [];
    if (spans.length > 0) {
      hasWords = true;
      let currentWordSyllables: LyricSyllable[] = [];
      let wordIdx = 0;

      const flushWord = () => {
        if (currentWordSyllables.length === 0) return;
        const first = currentWordSyllables[0]!;
        const last = currentWordSyllables[currentWordSyllables.length - 1]!;
        if (currentWordSyllables.length > 1) hasSyllables = true;

        words.push({
          id: `w_${lineIdx}_${wordIdx++}`,
          text: currentWordSyllables.map(s => s.text).join(''),
          startTimeMs: first.startTimeMs,
          endTimeMs: last.endTimeMs,
          syllables: currentWordSyllables,
        });
        currentWordSyllables = [];
      };

      spans.forEach((sp, sIdx) => {
        currentWordSyllables.push({
          id: `s_${lineIdx}_${sIdx}`,
          text: sp.text,
          startTimeMs: sp.startMs,
          endTimeMs: sp.endMs,
          confidence: 0.98,
          source: 'native',
        });
        if (sp.hasTrailingSpace) {
          flushWord();
        }
      });
      flushWord();
    }

    const plainText =
      words.length > 0
        ? words.map(w => w.text).join(' ')
        : decodeXmlEntities(inner.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

    if (!plainText) continue;

    lines.push({
      id: `l_${lineIdx}`,
      index: lineIdx,
      text: plainText,
      startTimeMs: beginAttr ? lineStart : words[0]?.startTimeMs ?? lineStart,
      endTimeMs: endAttr ? Math.max(lineStart, lineEnd) : words[words.length - 1]?.endTimeMs ?? lineEnd,
      confidence: 0.98,
      isBackgroundVocal: isBg,
      speakerId,
      textAlign: align === 'left' || align === 'start' ? 'left' : align ? 'right' : undefined,
      words: words.length > 0 ? words : undefined,
    });
    lineIdx++;
  }

  const plainLyrics = lines.map(l => l.text).join('\n');
  const language = langMatch?.[1] || detectLyricsLanguage(plainLyrics);
  const syncLevel: SyncLevel = hasSyllables
    ? 'syllable'
    : hasWords
    ? 'word'
    : lines.length > 0
    ? 'line'
    : 'plain';

  if (syncLevel === 'word') {
    for (const line of lines) line.words?.forEach(w => { delete w.syllables; });
  }
  return {lines, syncLevel, language, plainLyrics};
}
