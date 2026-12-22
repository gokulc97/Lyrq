import {LyricLine, LyricSyllable, LyricWord, SyncLevel} from '../models/lyrics';

const LINE_TIME_REGEX = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TIME_REGEX = /<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>([^<\n]*)/g;
const METADATA_TAG_REGEX = /^\[(ar|ti|al|au|by|length|offset|re|ve):([^\]]*)\]$/i;

function toMilliseconds(minStr: string, secStr: string, fracStr?: string): number {
  const min = parseInt(minStr, 10);
  const sec = parseInt(secStr, 10);
  let ms = 0;
  if (fracStr) {
    if (fracStr.length === 1) ms = parseInt(fracStr, 10) * 100;
    else if (fracStr.length === 2) ms = parseInt(fracStr, 10) * 10;
    else ms = parseInt(fracStr.slice(0, 3), 10);
  }
  return min * 60_000 + sec * 1000 + ms;
}

export interface ParsedLrcResult {
  lines: LyricLine[];
  syncLevel: SyncLevel;
  plainLyrics: string;
  offsetMs: number;
}

/**
 * Parses standard LRC ([mm:ss.xx] line) and Enhanced LRC (<mm:ss.xx> word) formats.
 * Automatically detects whether word-level timestamps are genuinely present.
 */
export function parseLrc(
  rawLrc: string,
  fallbackDurationMs = 0,
  _language = 'en',
): ParsedLrcResult {
  const rawLines = rawLrc.split(/\r?\n/);
  let offsetMs = 0;
  let hasSyllableTiming = false;
  let hasWordTiming = false;

  const entries: Array<{startTimeMs: number; rawText: string; shiftMs: number}> = [];

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const metaMatch = trimmed.match(METADATA_TAG_REGEX);
    if (metaMatch) {
      if (metaMatch[1]?.toLowerCase() === 'offset') {
        const parsedOffset = parseInt(metaMatch[2] ?? '0', 10);
        if (Number.isFinite(parsedOffset)) offsetMs = parsedOffset;
      }
      continue;
    }

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    LINE_TIME_REGEX.lastIndex = 0;
    while ((match = LINE_TIME_REGEX.exec(trimmed)) !== null) {
      timestamps.push(toMilliseconds(match[1]!, match[2]!, match[3]));
    }

    if (timestamps.length === 0) continue;
    const textPart = trimmed.replace(LINE_TIME_REGEX, '').trim();

    for (const ts of timestamps) {
      entries.push({
        startTimeMs: ts,
        shiftMs: ts - timestamps[0]!,
        rawText: textPart,
      });
    }
  }

  for (const entry of entries) {
    entry.startTimeMs = Math.max(0, entry.startTimeMs + offsetMs);
    entry.shiftMs += offsetMs;
  }
  entries.sort((a, b) => a.startTimeMs - b.startTimeMs);

  const lines: LyricLine[] = entries.map((entry, idx) => {
    const nextStart = entries[idx + 1]?.startTimeMs;
    const endTimeMs =
      nextStart !== undefined
        ? Math.max(entry.startTimeMs, nextStart)
        : Math.max(entry.startTimeMs + 4000, fallbackDurationMs || entry.startTimeMs + 4000);

    const words = parseWordTimings(entry.rawText, entry.startTimeMs, endTimeMs, entry.shiftMs);
    if (words && words.length > 0) {
      hasWordTiming = true;
      if (words.some((w) => (w.syllables?.length ?? 0) > 1)) hasSyllableTiming = true;
    }

    const cleanText = entry.rawText
      .replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const isInstrumental =
      cleanText === '' || /^(\u266a|\u266b|\.{3}|instrumental)$/i.test(cleanText);

    return {
      index: idx,
      text: isInstrumental && cleanText === '' ? '♪' : cleanText,
      startTimeMs: entry.startTimeMs,
      endTimeMs: words?.[words.length - 1]?.endTimeMs ?? endTimeMs,
      isInstrumental,
      words: words ?? undefined,
    };
  });

  const plainLyrics = lines.map((l) => l.text).join('\n');
  const syncLevel: SyncLevel = hasSyllableTiming
    ? 'syllable'
    : hasWordTiming
      ? 'word'
      : lines.length > 0
        ? 'line'
        : 'plain';

  if (!hasSyllableTiming) {
    for (const line of lines)
      line.words?.forEach((w) => {
        delete w.syllables;
      });
  }
  return {lines, syncLevel, plainLyrics, offsetMs};
}

function parseWordTimings(
  rawText: string,
  lineStart: number,
  lineEnd: number,
  shift: number,
): LyricWord[] | null {
  const matches = [...rawText.matchAll(WORD_TIME_REGEX)];
  if (!matches.length) return null;
  const tokens = matches.map((m) => ({
    start: Math.min(lineEnd, Math.max(lineStart, toMilliseconds(m[1]!, m[2]!, m[3]) + shift)),
    value: m[4] ?? '',
  }));
  const prefix = rawText.slice(0, matches[0]!.index);
  if (prefix.trim()) tokens.unshift({start: lineStart, value: prefix});
  const words: LyricWord[] = [];
  let parts: LyricSyllable[] = [];
  const finish = () => {
    if (!parts.length) return;
    words.push({
      text: parts.map((p) => p.text).join(''),
      startTimeMs: parts[0]!.startTimeMs,
      endTimeMs: parts[parts.length - 1]!.endTimeMs,
      timingOrigin: 'provider',
      syllables: parts,
    });
    parts = [];
  };
  for (let i = 0; i < tokens.length; i++) {
    const {start, value} = tokens[i]!;
    const end = tokens[i + 1]?.start ?? lineEnd;
    if (end < start || (value.trim() && end === start)) return null;
    if (/^\s/.test(value)) finish();
    if (value.trim())
      parts.push({
        text: value.trim(),
        startTimeMs: start,
        endTimeMs: end,
        confidence: 1,
        source: 'native',
        timingOrigin: 'provider',
      });
    if (/\s$/.test(value)) finish();
  }
  finish();
  return words.length ? words : null;
}

export function parsePlainLyrics(plainText: string): LyricLine[] {
  return plainText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((text, index) => ({
      index,
      text,
      startTimeMs: 0,
      endTimeMs: 0,
      isInstrumental: false,
    }));
}
