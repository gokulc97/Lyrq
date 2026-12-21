import {syllabifyWord} from '@/core/utils/syllabifier';
import {
  CanonicalLine,
  CanonicalLyricsDocument,
  CanonicalPhoneme,
  CanonicalSyllable,
  CanonicalTrack,
  CanonicalWord,
  PhonemeConversionSummary,
  TimingOrigin,
  createStableId,
} from '../canonical/canonicalSchema';
import {
  computeSyncStatus,
  fromLyricsDocumentToCanonical,
} from '../canonical/lyricsJsonParser';
import {validateCanonicalDocument} from '../canonical/lyricsJsonValidator';
import {LyricsDocument, SyncLevel} from '../models/lyrics';
import {
  allocateProportionalTimings,
  AllocatedInterval,
} from '../synchronization/timingAllocator';
import {PhonemeUnit, textToPhonemeUnits} from './phonemeGenerationService';

export interface SourceRawFileDescriptor {
  content: string;
  extension: string;
  formatLabel: string;
  mimeType: string;
  suggestedFilename: string;
  isReconstructed: boolean;
}

const SOURCE_ORIGINS: ReadonlySet<TimingOrigin> = new Set([
  'provider',
  'aligned',
  'manually_verified',
]);

function isTrustedOrigin(origin?: TimingOrigin): boolean {
  return origin !== undefined && SOURCE_ORIGINS.has(origin);
}

function sanitizeFilenamePart(value: string, fallback: string): string {
  return value.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || fallback;
}

/**
 * Guarantees strictly positive intervals (endTimeMs > startTimeMs) inside [startMs, endMs]
 * when capacity permits, falling back to fewer buckets if duration < items.
 */
function allocatePositiveIntervals(
  weights: number[],
  startMs: number,
  endMs: number,
): AllocatedInterval[] {
  const safeStart = Math.max(0, Math.round(startMs));
  const safeEnd = Math.max(safeStart + 1, Math.round(endMs));
  const totalDur = safeEnd - safeStart;

  if (weights.length === 0) return [];
  if (weights.length === 1) {
    return [{startTimeMs: safeStart, endTimeMs: safeEnd}];
  }

  const base = allocateProportionalTimings(weights, safeStart, safeEnd);
  if (base.every(iv => iv.endTimeMs > iv.startTimeMs)) {
    return base;
  }

  if (totalDur >= weights.length) {
    const extra = allocateProportionalTimings(weights, 0, totalDur - weights.length);
    const out: AllocatedInterval[] = [];
    let cursor = safeStart;
    for (let i = 0; i < weights.length; i++) {
      const isLast = i === weights.length - 1;
      const e = extra[i]!;
      const dur = 1 + (e.endTimeMs - e.startTimeMs);
      const nextEnd = isLast ? safeEnd : cursor + dur;
      out.push({startTimeMs: cursor, endTimeMs: nextEnd});
      cursor = nextEnd;
    }
    return out;
  }

  // Parent window is narrower than weights.length ms: allocate 1ms slices for capacity
  const cap = totalDur;
  const out: AllocatedInterval[] = [];
  for (let i = 0; i < cap; i++) {
    out.push({startTimeMs: safeStart + i, endTimeMs: safeStart + i + 1});
  }
  return out;
}

function generatePhonemesWithConfidence(
  syllable: CanonicalSyllable,
  language: string,
  preserveExisting: boolean,
  existingPhonemes: CanonicalPhoneme[] = syllable.phonemes,
): CanonicalPhoneme[] {
  if (
    preserveExisting &&
    existingPhonemes.length > 0 &&
    existingPhonemes.some(p => isTrustedOrigin(p.timingOrigin))
  ) {
    return existingPhonemes.map((p, idx) => ({
      ...p,
      sequence: idx + 1,
      confidence: isTrustedOrigin(p.timingOrigin) ? 1 : 0,
    }));
  }

  const rawUnits = textToPhonemeUnits(syllable.text, language);
  const units: PhonemeUnit[] =
    rawUnits.length > 0
      ? rawUnits
      : [{symbol: syllable.text, ipa: syllable.text, type: 'consonant'}];

  const startMs = Math.max(0, Math.round(syllable.startMs));
  const endMs = Math.max(startMs + 1, Math.round(syllable.endMs));
  const capacity = endMs - startMs;

  let mergedUnits = units;
  if (capacity < units.length) {
    const head = units.slice(0, Math.max(0, capacity - 1));
    const tail = units.slice(Math.max(0, capacity - 1));
    mergedUnits = [
      ...head,
      {
        symbol: tail.map(u => u.symbol).join(''),
        ipa: tail.map(u => u.ipa).join(''),
        type: tail[0]!.type,
      },
    ];
  }

  const intervals = allocatePositiveIntervals(
    mergedUnits.map(() => 1),
    startMs,
    endMs,
  );

  return intervals.map((slot, idx) => {
    const u = mergedUnits[idx]!;
    return {
      id: createStableId('phn'),
      sequence: idx + 1,
      symbol: u.symbol,
      ipa: u.ipa,
      type: u.type,
      startMs: slot.startTimeMs,
      endMs: slot.endTimeMs,
      timingOrigin: 'estimated',
      confidence: 0,
    };
  });
}

function generateSyllablesWithConfidence(
  word: CanonicalWord,
  language: string,
  sourceSuppliedSyllables: boolean,
  existingSyllables: CanonicalSyllable[] = word.syllables,
): CanonicalSyllable[] {
  const hasTrustedSyls =
    existingSyllables.length > 0 &&
    (sourceSuppliedSyllables || existingSyllables.some(s => isTrustedOrigin(s.timingOrigin)));

  if (hasTrustedSyls) {
    return existingSyllables.map((s, idx) => {
      const startMs = Math.max(word.startMs, Math.min(s.startMs, word.endMs - 1));
      const endMs = Math.min(word.endMs, Math.max(startMs + 1, s.endMs));
      const sylOrigin: TimingOrigin = s.timingOrigin === 'none' ? 'provider' : s.timingOrigin;
      const baseSyl: CanonicalSyllable = {
        ...s,
        sequence: idx + 1,
        startMs,
        endMs,
        timingOrigin: sylOrigin,
        confidence: isTrustedOrigin(sylOrigin) ? 1 : 0,
        phonemes: [],
      };
      return {
        ...baseSyl,
        phonemes: generatePhonemesWithConfidence(baseSyl, language, true, s.phonemes),
      };
    });
  }

  const parts = syllabifyWord(word.text, language);
  const effectiveParts = parts.length > 0 ? parts : [word.text];
  const wordStart = Math.max(0, Math.round(word.startMs));
  const wordEnd = Math.max(wordStart + 1, Math.round(word.endMs));
  const cap = wordEnd - wordStart;

  let partsToTime = effectiveParts;
  if (cap < effectiveParts.length) {
    const head = effectiveParts.slice(0, Math.max(0, cap - 1));
    const tail = effectiveParts.slice(Math.max(0, cap - 1)).join('');
    partsToTime = [...head, tail].filter(Boolean);
  }

  const weights = partsToTime.map(p => Math.max(1, p.length));
  const intervals = allocatePositiveIntervals(weights, wordStart, wordEnd);

  return intervals.map((slot, idx) => {
    const baseSyl: CanonicalSyllable = {
      id: createStableId('syl'),
      sequence: idx + 1,
      text: partsToTime[idx]!,
      startMs: slot.startTimeMs,
      endMs: slot.endTimeMs,
      stress: idx === 0 ? 'primary' : 'unstressed',
      timingOrigin: 'estimated',
      confidence: 0,
      phonemes: [],
    };
    return {
      ...baseSyl,
      phonemes: generatePhonemesWithConfidence(baseSyl, language, false),
    };
  });
}

function generateWordsWithConfidence(
  line: CanonicalLine,
  language: string,
  sourceSuppliedWords: boolean,
  sourceSuppliedSyllables: boolean,
): CanonicalWord[] {
  const hasTrustedWords =
    line.words.length > 0 &&
    (sourceSuppliedWords || line.words.some(w => isTrustedOrigin(w.timingOrigin)));

  if (hasTrustedWords) {
    return line.words.map((w, idx) => {
      const startMs = Math.max(line.startMs, Math.min(w.startMs, line.endMs - 1));
      const endMs = Math.min(line.endMs, Math.max(startMs + 1, w.endMs));
      const wordOrigin: TimingOrigin = w.timingOrigin === 'none' ? 'provider' : w.timingOrigin;
      const baseWord: CanonicalWord = {
        ...w,
        sequence: idx + 1,
        startMs,
        endMs,
        timingOrigin: wordOrigin,
        confidence: isTrustedOrigin(wordOrigin) ? 1 : 0,
        syllables: [],
      };
      return {
        ...baseWord,
        syllables: generateSyllablesWithConfidence(
          baseWord,
          language,
          sourceSuppliedSyllables,
          w.syllables,
        ),
      };
    });
  }

  const rawWords = line.text.trim().split(/\s+/).filter(Boolean);
  const wordsInput = rawWords.length > 0 ? rawWords : [line.text.trim() || '♪'];
  const lineStart = Math.max(0, Math.round(line.startMs));
  const lineEnd = Math.max(lineStart + 1, Math.round(line.endMs));
  const cap = lineEnd - lineStart;

  let wordsToTime = wordsInput;
  if (cap < wordsInput.length) {
    const head = wordsInput.slice(0, Math.max(0, cap - 1));
    const tail = wordsInput.slice(Math.max(0, cap - 1)).join(' ');
    wordsToTime = [...head, tail].filter(Boolean);
  }

  const weights = wordsToTime.map(w => Math.max(1, w.replace(/\s+/g, '').length));
  const intervals = allocatePositiveIntervals(weights, lineStart, lineEnd);

  return intervals.map((slot, idx) => {
    const baseWord: CanonicalWord = {
      id: createStableId('wrd'),
      sequence: idx + 1,
      text: wordsToTime[idx]!,
      startMs: slot.startTimeMs,
      endMs: slot.endTimeMs,
      timingOrigin: 'estimated',
      confidence: 0,
      syllables: [],
    };
    return {
      ...baseWord,
      syllables: generateSyllablesWithConfidence(baseWord, language, false),
    };
  });
}

function analyzeSourceHierarchy(
  baseCanonical: CanonicalLyricsDocument,
  lyricsDoc?: LyricsDocument | null,
): {
  analyzedSourceLevel: SyncLevel;
  sourceHasLines: boolean;
  sourceHasWords: boolean;
  sourceHasSyllables: boolean;
} {
  const snap = baseCanonical.processing.originalImportedSnapshot;
  const snapLines = snap?.tracks[0]?.lines ?? baseCanonical.tracks[0]?.lines ?? [];
  const origSyncLevel: SyncLevel =
    snap?.syncLevel ?? lyricsDoc?.originalSyncLevel ?? lyricsDoc?.syncLevel ?? 'plain';

  const snapWords = snapLines.flatMap(l => l.words);
  const snapSyls = snapWords.flatMap(w => w.syllables);

  const sourceHasSyllables =
    origSyncLevel === 'phoneme' ||
    origSyncLevel === 'syllable' ||
    origSyncLevel === 'character' ||
    snapSyls.some(s => s.timingOrigin === 'provider' || s.timingOrigin === 'aligned');

  const sourceHasWords =
    sourceHasSyllables ||
    origSyncLevel === 'word' ||
    snapWords.some(w => w.timingOrigin === 'provider' || w.timingOrigin === 'aligned');

  const sourceHasLines =
    sourceHasWords ||
    (origSyncLevel === 'line' && snapLines.some(l => l.endMs > l.startMs)) ||
    snapLines.some(
      l => (l.timingOrigin === 'provider' || l.timingOrigin === 'aligned') && l.endMs > l.startMs,
    );

  const sourceHasPhonemes =
    origSyncLevel === 'phoneme' ||
    snapLines.some(l =>
      l.words.some(w =>
        w.syllables.some(s => s.phonemes.some(p => p.timingOrigin === 'provider' || p.timingOrigin === 'aligned')),
      ),
    );

  const analyzedSourceLevel: SyncLevel = sourceHasPhonemes
    ? 'phoneme'
    : sourceHasSyllables
    ? origSyncLevel === 'character'
      ? 'character'
      : 'syllable'
    : sourceHasWords
    ? 'word'
    : sourceHasLines
    ? 'line'
    : 'plain';

  return {
    analyzedSourceLevel,
    sourceHasLines,
    sourceHasWords,
    sourceHasSyllables,
  };
}

function averageConfidence(values: Array<number | null | undefined>): number {
  if (values.length === 0) return 0;
  const sum = values.reduce<number>((acc, v) => acc + (typeof v === 'number' ? v : 0), 0);
  return Math.round((sum / values.length) * 100) / 100;
}

/**
 * Analyzes the source lyrics timing level, preserves ALL original source timings
 * (and manually verified timings) intact with `confidence: 1` (100%), and generates
 * ONLY missing child timing levels down to PHONEME with `confidence: 0` (0%).
 *
 * - Line source -> line: 1, word/syllable/phoneme: 0
 * - Word source -> line/word: 1, syllable/phoneme: 0
 * - Syllable/Character source -> line/word/syllable: 1, phoneme: 0
 * - Plain source -> all generated levels: 0
 */
export function buildLyrqPhonemeDownloadDocument(
  lyricsDoc: LyricsDocument | null,
  existingCanonical?: CanonicalLyricsDocument | null,
): CanonicalLyricsDocument {
  if (!lyricsDoc && !existingCanonical) {
    throw new Error('No lyrics document available for phoneme conversion');
  }

  const baseCanonicalRaw =
    existingCanonical &&
    (!lyricsDoc ||
      (existingCanonical.metadata.title === lyricsDoc.title &&
        existingCanonical.metadata.artist === lyricsDoc.artist))
      ? existingCanonical
      : lyricsDoc?.canonicalSource ??
        fromLyricsDocumentToCanonical(lyricsDoc!, 'downloaded');

  const baseCanonical = JSON.parse(JSON.stringify(baseCanonicalRaw)) as CanonicalLyricsDocument;
  const language = baseCanonical.metadata.language || lyricsDoc?.language || 'en';
  const analysis = analyzeSourceHierarchy(baseCanonical, lyricsDoc);
  const nowIso = new Date().toISOString();

  const mainTrack = baseCanonical.tracks[0];
  if (!mainTrack) {
    throw new Error('Lyrics document contains no tracks');
  }

  // Ensure even plain sources receive deterministic positive parent windows before phoneme expansion
  const totalLines = mainTrack.lines.length;
  const totalDurationMs = Math.max(
    baseCanonical.metadata.durationMs || lyricsDoc?.durationMs || 0,
    totalLines * 3000,
  );
  const untimedWeights = mainTrack.lines.map(l => Math.max(1, l.text.trim().length));
  const fallbackLineSlots = allocatePositiveIntervals(untimedWeights, 0, totalDurationMs);

  const convertedLines: CanonicalLine[] = mainTrack.lines.map((line, lIdx) => {
    const isLineSourceOrManual =
      line.timingOrigin === 'manually_verified' ||
      (analysis.sourceHasLines && line.endMs > line.startMs && line.timingOrigin !== 'none');

    let startMs = Math.max(0, Math.round(line.startMs));
    let endMs = Math.round(line.endMs);
    let lineOrigin: TimingOrigin = line.timingOrigin;
    let lineConfidence: number;

    if (isLineSourceOrManual) {
      if (endMs <= startMs) {
        const nextLineStart = mainTrack.lines[lIdx + 1]?.startMs;
        endMs =
          nextLineStart !== undefined && nextLineStart > startMs
            ? nextLineStart
            : startMs + 1000;
      }
      if (lineOrigin === 'none') lineOrigin = 'provider';
      lineConfidence = 1;
    } else {
      const slot = fallbackLineSlots[lIdx] ?? {startTimeMs: lIdx * 3000, endTimeMs: (lIdx + 1) * 3000};
      startMs = endMs > startMs ? startMs : slot.startTimeMs;
      endMs = endMs > startMs ? endMs : slot.endTimeMs;
      lineOrigin = 'estimated';
      lineConfidence = 0;
    }

    const baseLine: CanonicalLine = {
      ...line,
      sequence: lIdx + 1,
      startMs,
      endMs,
      timingOrigin: lineOrigin,
      confidence: lineConfidence,
    };

    return {
      ...baseLine,
      words: generateWordsWithConfidence(
        baseLine,
        language,
        analysis.sourceHasWords,
        analysis.sourceHasSyllables,
      ),
    };
  });

  const convertedTrack: CanonicalTrack = {
    ...mainTrack,
    lines: convertedLines,
  };

  const allWords = convertedLines.flatMap(l => l.words);
  const allSyls = allWords.flatMap(w => w.syllables);
  const allPhns = allSyls.flatMap(s => s.phonemes);

  const conversionSummary: PhonemeConversionSummary = {
    analyzedSourceLevel: analysis.analyzedSourceLevel,
    targetLevel: 'phoneme',
    lineConfidence: averageConfidence(convertedLines.map(l => l.confidence)),
    wordConfidence: averageConfidence(allWords.map(w => w.confidence)),
    syllableConfidence: averageConfidence(allSyls.map(s => s.confidence)),
    phonemeConfidence: averageConfidence(allPhns.map(p => p.confidence)),
  };

  const result: CanonicalLyricsDocument = {
    ...baseCanonical,
    metadata: {
      ...baseCanonical.metadata,
      updatedAt: nowIso,
    },
    tracks: [convertedTrack, ...baseCanonical.tracks.slice(1)],
    processing: {
      ...baseCanonical.processing,
      conversionSummary,
    },
  };

  const syncInfo = computeSyncStatus(result);
  result.sync = {
    ...result.sync,
    status: syncInfo.status,
    granularity: syncInfo.granularity,
    timingSource: syncInfo.timingSource,
    alignmentMethod: analysis.sourceHasSyllables
      ? 'provider+lyrq-phoneme-g2p'
      : analysis.sourceHasWords
      ? 'provider-word+lyrq-phoneme-g2p'
      : analysis.sourceHasLines
      ? 'provider-line+lyrq-phoneme-g2p'
      : 'lyrq-estimated-phoneme-g2p',
    confidence: conversionSummary.lineConfidence,
  };

  const val = validateCanonicalDocument(result);
  result.processing.validationWarnings = val.warnings;
  return result;
}

export const buildDashLockPhonemeDownloadDocument = buildLyrqPhonemeDownloadDocument;

export function buildSuggestedPhonemeJsonFilename(doc: CanonicalLyricsDocument): string {
  const safeArtist = sanitizeFilenamePart(doc.metadata.artist, 'Artist');
  const safeTitle = sanitizeFilenamePart(doc.metadata.title, 'Song');
  return `${safeArtist}_${safeTitle}_Phoneme_Lyrq.json`;
}

function formatLrcTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const min = Math.floor(clamped / 60_000);
  const sec = Math.floor((clamped % 60_000) / 1000);
  const centi = Math.floor((clamped % 1000) / 10);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(centi).padStart(2, '0')}`;
}

function formatEnhancedWordTag(ms: number): string {
  return `<${formatLrcTime(ms)}>`;
}

function reconstructLrcFromCanonical(doc: CanonicalLyricsDocument): string {
  const snapLines =
    doc.processing.originalImportedSnapshot?.tracks[0]?.lines ??
    doc.tracks[0]?.lines ??
    [];
  const header = [
    `[ar:${doc.metadata.artist}]`,
    `[ti:${doc.metadata.title}]`,
    ...(doc.metadata.album ? [`[al:${doc.metadata.album}]`] : []),
    `[by:${doc.metadata.provider}]`,
    '',
  ];
  const body = snapLines.map(line => {
    const hasOrigWords =
      line.words.length > 0 && line.words.some(w => isTrustedOrigin(w.timingOrigin));
    if (hasOrigWords) {
      const joined = line.words
        .map(w => `${formatEnhancedWordTag(w.startMs)}${w.text}`)
        .join(' ');
      return `[${formatLrcTime(line.startMs)}] ${joined}`;
    }
    return `[${formatLrcTime(line.startMs)}] ${line.text}`;
  });
  return [...header, ...body].join('\n');
}

function isJsonPayload(trimmed: string): boolean {
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

function inferFormatInfo(
  rawContent: string,
  originalFormat?: string,
): {extension: string; formatLabel: string; mimeType: string} {
  const fmt = (originalFormat ?? '').toLowerCase();
  const trimmed = rawContent.trimStart();

  if (fmt.includes('ttml') || trimmed.startsWith('<?xml') || /<tt\b/i.test(trimmed)) {
    return {extension: 'ttml', formatLabel: 'TTML', mimeType: 'application/octet-stream'};
  }
  if (fmt.includes('yrc') || /^\[\d+,\d+\]/m.test(trimmed)) {
    return {extension: 'yrc', formatLabel: 'YRC', mimeType: 'application/octet-stream'};
  }
  if (
    fmt.includes('yaml') ||
    fmt.includes('lyricsfile') ||
    /^version:\s*['"]?1\.0['"]?/m.test(trimmed)
  ) {
    return {
      extension: 'yaml',
      formatLabel: originalFormat || 'Lyricsfile YAML',
      mimeType: 'text/yaml',
    };
  }
  if (
    fmt.includes('lrc') ||
    /^\[(ar|ti|al|au|by|length|offset|re|ve):/im.test(trimmed) ||
    /^\[\d{1,2}:\d{2}/m.test(trimmed)
  ) {
    return {
      extension: 'lrc',
      formatLabel: originalFormat || 'LRC',
      mimeType: 'application/octet-stream',
    };
  }
  if (fmt.includes('json') || isJsonPayload(trimmed)) {
    return {
      extension: 'json',
      formatLabel: originalFormat || 'JSON',
      mimeType: 'application/json',
    };
  }
  return {extension: 'txt', formatLabel: originalFormat || 'Plain Text', mimeType: 'text/plain'};
}

/**
 * Resolves the raw original lyrics source file (.lrc, .ttml, .yrc, .json, .txt)
 * for code previewing and raw file downloading.
 */
export function extractSourceRawFile(
  lyricsDoc?: LyricsDocument | null,
  canonicalDoc?: CanonicalLyricsDocument | null,
): SourceRawFileDescriptor | null {
  if (!lyricsDoc && !canonicalDoc) return null;

  const snap = canonicalDoc?.processing.originalImportedSnapshot;
  const title = lyricsDoc?.title ?? canonicalDoc?.metadata.title ?? 'Song';
  const artist = lyricsDoc?.artist ?? canonicalDoc?.metadata.artist ?? 'Artist';
  const safeArtist = sanitizeFilenamePart(artist, 'Artist');
  const safeTitle = sanitizeFilenamePart(title, 'Song');

  const verbatimRaw = snap?.rawSourceContent ?? lyricsDoc?.rawSyncedLyrics;
  const origFormat =
    lyricsDoc?.originalFormat ??
    snap?.originalFormat ??
    canonicalDoc?.metadata.originalFormat;

  if (verbatimRaw && verbatimRaw.trim().length > 0) {
    const info = inferFormatInfo(verbatimRaw, origFormat);
    return {
      content: verbatimRaw,
      extension: info.extension,
      formatLabel: info.formatLabel,
      mimeType: info.mimeType,
      suggestedFilename: `${safeArtist}_${safeTitle}.${info.extension}`,
      isReconstructed: false,
    };
  }

  // Fallback when raw provider payload wasn't stored (e.g. plain text or legacy cache entry)
  const effectiveSync =
    snap?.syncLevel ?? lyricsDoc?.originalSyncLevel ?? lyricsDoc?.syncLevel ?? 'plain';
  if (effectiveSync === 'plain') {
    const plain =
      lyricsDoc?.plainLyrics?.trim() ||
      (snap?.tracks[0]?.lines ?? canonicalDoc?.tracks[0]?.lines ?? [])
        .map(l => l.text)
        .join('\n');
    return {
      content: plain,
      extension: 'txt',
      formatLabel: 'Plain Text',
      mimeType: 'text/plain',
      suggestedFilename: `${safeArtist}_${safeTitle}.txt`,
      isReconstructed: true,
    };
  }

  const canonical =
    canonicalDoc ??
    (lyricsDoc ? fromLyricsDocumentToCanonical(lyricsDoc, 'downloaded') : null);
  if (!canonical) return null;

  const reconstructed = reconstructLrcFromCanonical(canonical);
  return {
    content: reconstructed,
    extension: 'lrc',
    formatLabel: origFormat ? `${origFormat} (Reconstructed LRC)` : 'LRC',
    mimeType: 'application/octet-stream',
    suggestedFilename: `${safeArtist}_${safeTitle}.lrc`,
    isReconstructed: true,
  };
}
