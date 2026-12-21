import {detectLyricsLanguage} from '@/core/utils/syllabifier';
import {LyricLine, LyricSyllable, LyricWord, SyncLevel} from '../models/lyrics';

interface RawYamlSyllable {
  text: string;
  startMs?: number;
  endMs?: number;
}

interface RawYamlWord {
  text: string;
  startMs?: number;
  endMs?: number;
  syllables: RawYamlSyllable[];
}

interface RawYamlLine {
  text: string;
  startMs?: number;
  endMs?: number;
  words: RawYamlWord[];
  syllables: RawYamlSyllable[];
}

export interface ParsedLyricsfileYamlResult {
  lines: LyricLine[];
  syncLevel: SyncLevel;
  plainLyrics: string;
  language?: string;
  title?: string;
  artist?: string;
  album?: string;
  durationMs?: number;
  isInstrumental?: boolean;
}

function unquoteYamlScalar(rawValue: string): string {
  const trimmed = rawValue.trim();
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  return trimmed;
}

function parseOptionalNumber(rawValue: string): number | undefined {
  const num = Number(unquoteYamlScalar(rawValue));
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : undefined;
}

function parseKeyValue(content: string): {key: string; value: string} | null {
  const colonIdx = content.indexOf(':');
  if (colonIdx <= 0) return null;
  const key = content.slice(0, colonIdx).trim();
  if (!/^[A-Za-z0-9_]+$/.test(key)) return null;
  const value = content.slice(colonIdx + 1).trim();
  return {key, value};
}

/**
 * Parses LRCLIB's Lyricsfile v1.0 YAML format (`lyricsfile` field) into DashLock LyricLine[].
 * Supports line-level, word-level (`words:`), and syllable-level (`syllables:`) timestamps.
 */
export function parseLyricsfileYaml(
  rawYaml: string,
  fallbackDurationMs = 0,
): ParsedLyricsfileYamlResult {
  if (!rawYaml || !rawYaml.trim()) {
    return {lines: [], syncLevel: 'plain', plainLyrics: ''};
  }

  const rawLines = rawYaml.split(/\r?\n/);
  let topSection: 'root' | 'metadata' | 'lines' | 'plain' = 'root';
  let lineSubSection: 'line' | 'words' | 'syllables' = 'line';
  let wordSubSection: 'word' | 'syllables' = 'word';

  let title: string | undefined;
  let artist: string | undefined;
  let album: string | undefined;
  let durationMs: number | undefined;
  let language: string | undefined;
  let isInstrumental: boolean | undefined;
  const plainBlockLines: string[] = [];

  const rawLineEntries: RawYamlLine[] = [];
  let currentLine: RawYamlLine | null = null;
  let currentWord: RawYamlWord | null = null;
  let currentSyllable: RawYamlSyllable | null = null;

  let linesListIndent = -1;
  let wordsListIndent = -1;
  let lineSyllablesIndent = -1;
  let wordSyllablesIndent = -1;

  for (const raw of rawLines) {
    if (topSection === 'plain') {
      if (raw.length > 0 && !raw.startsWith(' ') && !raw.startsWith('\t')) {
        topSection = 'root';
      } else {
        plainBlockLines.push(raw.replace(/^  /, ''));
        continue;
      }
    }

    if (!raw.trim()) continue;
    const indent = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (trimmed.startsWith('#')) continue;

    // Top-level keys (indent === 0)
    if (indent === 0 && !trimmed.startsWith('-')) {
      const kv = parseKeyValue(trimmed);
      if (!kv) continue;
      if (kv.key === 'metadata') {
        topSection = 'metadata';
        continue;
      }
      if (kv.key === 'lines') {
        topSection = 'lines';
        continue;
      }
      if (kv.key === 'plain') {
        topSection = 'plain';
        continue;
      }
      topSection = 'root';
      continue;
    }

    if (topSection === 'metadata') {
      const kv = parseKeyValue(trimmed);
      if (!kv) continue;
      if (kv.key === 'title') title = unquoteYamlScalar(kv.value);
      else if (kv.key === 'artist') artist = unquoteYamlScalar(kv.value);
      else if (kv.key === 'album') album = unquoteYamlScalar(kv.value);
      else if (kv.key === 'duration_ms') durationMs = parseOptionalNumber(kv.value);
      else if (kv.key === 'language') language = unquoteYamlScalar(kv.value);
      else if (kv.key === 'instrumental') {
        isInstrumental = unquoteYamlScalar(kv.value).toLowerCase() === 'true';
      }
      continue;
    }

    if (topSection !== 'lines') continue;

    if (trimmed.startsWith('- ') || trimmed === '-') {
      const itemBody = trimmed === '-' ? '' : trimmed.slice(2).trim();

      // Determine which list level this `-` belongs to
      const isNewLineItem =
        linesListIndent === -1 ||
        indent <= linesListIndent ||
        (lineSubSection === 'line' && wordsListIndent === -1 && lineSyllablesIndent === -1);

      if (isNewLineItem) {
        linesListIndent = indent;
        wordsListIndent = -1;
        lineSyllablesIndent = -1;
        wordSyllablesIndent = -1;
        lineSubSection = 'line';
        wordSubSection = 'word';
        currentWord = null;
        currentSyllable = null;

        currentLine = {text: '', words: [], syllables: []};
        rawLineEntries.push(currentLine);

        if (itemBody) {
          const kv = parseKeyValue(itemBody);
          if (kv) applyLineField(currentLine, kv.key, kv.value);
        }
        continue;
      }

      if (lineSubSection === 'words') {
        const isNestedWordSyllable =
          wordSubSection === 'syllables' &&
          (wordSyllablesIndent === -1 || indent >= wordSyllablesIndent);

        if (isNestedWordSyllable && currentWord) {
          if (wordSyllablesIndent === -1) {
            wordSyllablesIndent = indent;
          }
          currentSyllable = {text: ''};
          currentWord.syllables.push(currentSyllable);
          if (itemBody) {
            const kv = parseKeyValue(itemBody);
            if (kv) applySyllableField(currentSyllable, kv.key, kv.value);
          }
          continue;
        }

        if (wordsListIndent === -1 || indent <= wordsListIndent) {
          wordsListIndent = indent;
          wordSubSection = 'word';
          wordSyllablesIndent = -1;
          currentSyllable = null;

          if (currentLine) {
            currentWord = {text: '', syllables: []};
            currentLine.words.push(currentWord);
            if (itemBody) {
              const kv = parseKeyValue(itemBody);
              if (kv) applyWordField(currentWord, kv.key, kv.value);
            }
          }
          continue;
        }
      }

      if (lineSubSection === 'syllables' && currentLine) {
        if (lineSyllablesIndent === -1 || indent <= lineSyllablesIndent) {
          lineSyllablesIndent = indent;
        }
        currentSyllable = {text: ''};
        currentLine.syllables.push(currentSyllable);
        if (itemBody) {
          const kv = parseKeyValue(itemBody);
          if (kv) applySyllableField(currentSyllable, kv.key, kv.value);
        }
        continue;
      }
      continue;
    }

    // Non-dash key: value inside current item
    const kv = parseKeyValue(trimmed);
    if (!kv || !currentLine) continue;

    if (kv.key === 'words' && kv.value === '') {
      lineSubSection = 'words';
      wordSubSection = 'word';
      wordsListIndent = -1;
      currentWord = null;
      currentSyllable = null;
      continue;
    }

    if (kv.key === 'syllables' && kv.value === '') {
      if (lineSubSection === 'words' && currentWord) {
        wordSubSection = 'syllables';
        wordSyllablesIndent = -1;
        currentSyllable = null;
      } else {
        lineSubSection = 'syllables';
        lineSyllablesIndent = -1;
        currentSyllable = null;
      }
      continue;
    }

    if (lineSubSection === 'words' && currentWord) {
      if (wordSubSection === 'syllables' && currentSyllable) {
        applySyllableField(currentSyllable, kv.key, kv.value);
      } else {
        applyWordField(currentWord, kv.key, kv.value);
      }
    } else if (lineSubSection === 'syllables' && currentSyllable) {
      applySyllableField(currentSyllable, kv.key, kv.value);
    } else {
      applyLineField(currentLine, kv.key, kv.value);
    }
  }

  let hasWordTiming = false;
  let hasSyllableTiming = false;

  const lines: LyricLine[] = [];
  for (let i = 0; i < rawLineEntries.length; i += 1) {
    const entry = rawLineEntries[i]!;
    const startMs = entry.startMs ?? 0;
    const nextStart = rawLineEntries[i + 1]?.startMs;
    let endMs =
      entry.endMs !== undefined
        ? Math.max(startMs, entry.endMs)
        : nextStart !== undefined
        ? Math.max(startMs, nextStart)
        : Math.max(startMs + 4000, fallbackDurationMs || startMs + 4000);

    const parsedWords: LyricWord[] = [];
    const timedWords = entry.words.filter(w => w.text.trim().length > 0 && w.startMs !== undefined);

    for (let wIdx = 0; wIdx < timedWords.length; wIdx += 1) {
      const rw = timedWords[wIdx]!;
      const wStart = Math.max(startMs, rw.startMs!);
      const nextWordStart = timedWords[wIdx + 1]?.startMs;
      const rawWEnd =
        rw.endMs !== undefined
          ? Math.max(wStart, rw.endMs)
          : nextWordStart !== undefined
          ? Math.max(wStart, nextWordStart)
          : Math.max(wStart, endMs);

      const timedSyls = rw.syllables.filter(
        s => s.text.trim().length > 0 && s.startMs !== undefined,
      );
      let wordSyllables: LyricSyllable[] | undefined;
      if (timedSyls.length > 0) {
        hasSyllableTiming = true;
        wordSyllables = timedSyls.map((rs, sIdx) => {
          const sStart = Math.max(wStart, rs.startMs!);
          const nextSylStart = timedSyls[sIdx + 1]?.startMs;
          const sEnd =
            rs.endMs !== undefined
              ? Math.max(sStart, rs.endMs)
              : nextSylStart !== undefined
              ? Math.max(sStart, nextSylStart)
              : Math.max(sStart, rawWEnd);
          return {
            id: `lrcyaml_l${i}_w${wIdx}_s${sIdx}`,
            text: rs.text.trim(),
            startTimeMs: sStart,
            endTimeMs: sEnd,
            confidence: 1,
            source: 'native',
            timingOrigin: 'provider',
          };
        });
      }

      const finalWEnd = Math.max(
        rawWEnd,
        wordSyllables && wordSyllables.length > 0
          ? wordSyllables[wordSyllables.length - 1]!.endTimeMs
          : wStart,
      );

      parsedWords.push({
        id: `lrcyaml_l${i}_w${wIdx}`,
        text: rw.text.trim(),
        startTimeMs: wStart,
        endTimeMs: finalWEnd,
        timingOrigin: 'provider',
        confidence: 1,
        syllables: wordSyllables,
      });
    }

    if (parsedWords.length > 0) {
      hasWordTiming = true;
      endMs = Math.max(endMs, parsedWords[parsedWords.length - 1]!.endTimeMs);
    } else if (entry.syllables.length > 0) {
      // Handle rare case where syllables are attached directly under a line without words
      const timedLineSyls = entry.syllables.filter(
        s => s.text.trim().length > 0 && s.startMs !== undefined,
      );
      if (timedLineSyls.length > 0) {
        hasSyllableTiming = true;
        hasWordTiming = true;
        const cleanLineText = entry.text.trim() || timedLineSyls.map(s => s.text.trim()).join('');
        const syls: LyricSyllable[] = timedLineSyls.map((rs, sIdx) => {
          const sStart = Math.max(startMs, rs.startMs!);
          const nextSylStart = timedLineSyls[sIdx + 1]?.startMs;
          const sEnd =
            rs.endMs !== undefined
              ? Math.max(sStart, rs.endMs)
              : nextSylStart !== undefined
              ? Math.max(sStart, nextSylStart)
              : Math.max(sStart, endMs);
          return {
            id: `lrcyaml_l${i}_s${sIdx}`,
            text: rs.text.trim(),
            startTimeMs: sStart,
            endTimeMs: sEnd,
            confidence: 1,
            source: 'native',
            timingOrigin: 'provider',
          };
        });
        endMs = Math.max(endMs, syls[syls.length - 1]!.endTimeMs);
        parsedWords.push({
          id: `lrcyaml_l${i}_w0`,
          text: cleanLineText,
          startTimeMs: startMs,
          endTimeMs: endMs,
          timingOrigin: 'provider',
          confidence: 1,
          syllables: syls,
        });
      }
    }

    const cleanText =
      entry.text.trim() || parsedWords.map(w => w.text).join(' ').trim();
    const lineIsInstrumental =
      cleanText === '' || /^(\u266a|\u266b|\.{3}|instrumental)$/i.test(cleanText);

    lines.push({
      index: i,
      text: lineIsInstrumental && cleanText === '' ? '♪' : cleanText,
      startTimeMs: startMs,
      endTimeMs: endMs,
      timingOrigin: 'provider',
      confidence: 1,
      isInstrumental: lineIsInstrumental,
      words: parsedWords.length > 0 ? parsedWords : undefined,
    });
  }

  const plainLyrics =
    plainBlockLines.join('\n').trim() || lines.map(l => l.text).join('\n');

  const syncLevel: SyncLevel = hasSyllableTiming
    ? 'syllable'
    : hasWordTiming
    ? 'word'
    : lines.length > 0
    ? 'line'
    : 'plain';

  return {
    lines,
    syncLevel,
    plainLyrics,
    language: language || (plainLyrics ? detectLyricsLanguage(plainLyrics) : undefined),
    title,
    artist,
    album,
    durationMs,
    isInstrumental,
  };
}

function applyLineField(line: RawYamlLine, key: string, rawValue: string): void {
  if (key === 'text') line.text = unquoteYamlScalar(rawValue);
  else if (key === 'start_ms') line.startMs = parseOptionalNumber(rawValue);
  else if (key === 'end_ms') line.endMs = parseOptionalNumber(rawValue);
}

function applyWordField(word: RawYamlWord, key: string, rawValue: string): void {
  if (key === 'text') word.text = unquoteYamlScalar(rawValue);
  else if (key === 'start_ms') word.startMs = parseOptionalNumber(rawValue);
  else if (key === 'end_ms') word.endMs = parseOptionalNumber(rawValue);
}

function applySyllableField(syl: RawYamlSyllable, key: string, rawValue: string): void {
  if (key === 'text') syl.text = unquoteYamlScalar(rawValue);
  else if (key === 'start_ms') syl.startMs = parseOptionalNumber(rawValue);
  else if (key === 'end_ms') syl.endMs = parseOptionalNumber(rawValue);
}
