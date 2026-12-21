import {syllabifyWord} from '@/core/utils/syllabifier';
import {LyricLine, LyricSyllable, LyricWord, SyncLevel} from '../models/lyrics';

const LINE_TIME_REGEX = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TIME_REGEX = /<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>\s*([^<\n]*)/g;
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
export function parseLrc(rawLrc: string, fallbackDurationMs = 0, language = 'en'): ParsedLrcResult {
  const rawLines = rawLrc.split(/\r?\n/);
  let offsetMs = 0;
  let hasWordTiming = false;

  const entries: Array<{startTimeMs: number; rawText: string}> = [];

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
        startTimeMs: Math.max(0, ts + offsetMs),
        rawText: textPart,
      });
    }
  }

  entries.sort((a, b) => a.startTimeMs - b.startTimeMs);

  const lines: LyricLine[] = entries.map((entry, idx) => {
    const nextStart = entries[idx + 1]?.startTimeMs;
    const endTimeMs =
      nextStart !== undefined
        ? Math.max(entry.startTimeMs, nextStart)
        : Math.max(entry.startTimeMs + 4000, fallbackDurationMs || entry.startTimeMs + 4000);

    const words = parseWordTimings(entry.rawText, endTimeMs, language);
    if (words && words.length > 0) {
      hasWordTiming = true;
    }

    const cleanText = entry.rawText.replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, '').replace(/\s+/g, ' ').trim();
    const isInstrumental = cleanText === '' || /^(\u266a|\u266b|\.{3}|instrumental)$/i.test(cleanText);

    return {
      index: idx,
      text: isInstrumental && cleanText === '' ? '♪' : cleanText,
      startTimeMs: entry.startTimeMs,
      endTimeMs,
      isInstrumental,
      words: words ?? undefined,
    };
  });

  const plainLyrics = lines.map(l => l.text).join('\n');
  const syncLevel: SyncLevel = hasWordTiming ? 'word' : lines.length > 0 ? 'line' : 'plain';

  return {lines, syncLevel, plainLyrics, offsetMs};
}

function parseWordTimings(rawText: string, lineEndMs: number, language: string): LyricWord[] | null {
  WORD_TIME_REGEX.lastIndex = 0;
  const matches = [...rawText.matchAll(WORD_TIME_REGEX)];
  if (matches.length === 0) return null;

  const words: LyricWord[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]!;
    const startMs = toMilliseconds(m[1]!, m[2]!, m[3]);
    const text = (m[4] ?? '').trim();
    if (!text) continue;

    const nextM = matches[i + 1];
    const endMs = nextM ? toMilliseconds(nextM[1]!, nextM[2]!, nextM[3]) : lineEndMs;

    // Attach structural syllables (without fabricating fake timestamps)
    const syllableParts = syllabifyWord(text, language);
    const syllables: LyricSyllable[] | undefined =
      syllableParts.length > 1
        ? undefined // Do not fabricate syllable timestamps when provider only gave word timestamps
        : undefined;

    words.push({
      text,
      startTimeMs: startMs,
      endTimeMs: Math.max(startMs, endMs),
      syllables,
    });
  }

  return words.length > 0 ? words : null;
}

export function parsePlainLyrics(plainText: string): LyricLine[] {
  return plainText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map((text, index) => ({
      index,
      text,
      startTimeMs: 0,
      endTimeMs: 0,
      isInstrumental: false,
    }));
}
