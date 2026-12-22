import {LyricsDisplayMode} from '@/core/types';
import {syllabifyWord} from '@/core/utils/syllabifier';
import {
  LyricLine,
  LyricPhoneme,
  LyricsDocument,
  LyricSyllable,
  LyricWord,
  SyncLevel,
  TimingProvenance,
} from '../models/lyrics';
import {textToPhonemeUnits} from '../services/phonemeGenerationService';
import {allocateProportionalTimings} from './timingAllocator';

export interface ResolvedLyricsResult {
  resolvedDoc: LyricsDocument | null;
  mode: LyricsDisplayMode;
  hasEstimatedTimings: boolean;
  provenanceSummary: 'provider' | 'verified' | 'aligned' | 'estimated' | 'none';
  modeUnavailableReason: string | null;
}

const resolutionCache = new WeakMap<
  LyricsDocument,
  Partial<Record<LyricsDisplayMode, ResolvedLyricsResult>>
>();

function defaultOriginForDoc(doc: LyricsDocument): TimingProvenance {
  if (doc.timingSource === 'aligned') return 'aligned';
  if (doc.timingSource === 'estimated') return 'estimated';
  if (doc.timingSource === 'none') return 'none';
  return 'provider';
}

function splitMultiWordSpan(
  word: LyricWord,
  lineIdx: number,
  wordIdx: number,
  onEstimated: () => void,
): LyricWord[] {
  const tokens = word.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return [word];

  // Line-level YAML may put individually timed syllables inside one multi-word span.
  // Recover the word breaks before falling back to proportional estimates.
  if (word.syllables?.length) {
    const grouped: LyricWord[] = [];
    let from = 0;
    let joined = '';
    for (let i = 0; i < word.syllables.length; i++) {
      const part = word.syllables[i]!;
      joined += part.text.trim();
      if (joined !== tokens[grouped.length]) continue;
      const syllables = word.syllables.slice(from, i + 1).map(s => ({...s, text: s.text.trim()}));
      grouped.push({
        id: `group_${lineIdx}_${wordIdx}_${i}`, text: joined, syllables,
        startTimeMs: syllables[0]!.startTimeMs, endTimeMs: part.endTimeMs,
        timingOrigin: word.timingOrigin,
      });
      from = i + 1;
      joined = '';
    }
    if (grouped.length === tokens.length && from === word.syllables.length) {
      if (word.timingOrigin === 'estimated') onEstimated();
      return grouped;
    }
  }
  onEstimated();
  const weights = tokens.map(t => Math.max(1, t.replace(/\s+/g, '').length));
  const intervals = allocateProportionalTimings(weights, word.startTimeMs, word.endTimeMs);

  return tokens.map((token, idx) => {
    const slot = intervals[idx]!;
    return {
      id: `${word.id ?? `w_${lineIdx}_${wordIdx}`}_sp_${idx}`,
      text: token,
      startTimeMs: slot.startTimeMs,
      endTimeMs: slot.endTimeMs,
      timingOrigin: 'estimated',
      confidence: null,
    };
  });
}

function buildWordsForLine(
  line: LyricLine,
  lineIdx: number,
  docOrigin: TimingProvenance,
  onEstimated: () => void,
): LyricWord[] {
  if (line.words && line.words.length > 0) {
    const normalized: LyricWord[] = [];
    line.words.forEach((w, wIdx) => {
      if (/\s/.test(w.text.trim())) {
        normalized.push(...splitMultiWordSpan(w, lineIdx, wIdx, onEstimated));
      } else {
        if (w.timingOrigin === 'estimated') onEstimated();
        normalized.push({
          ...w,
          timingOrigin: w.timingOrigin ?? docOrigin,
        });
      }
    });
    return normalized;
  }

  const rawTokens = line.text.trim().split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) return [];

  onEstimated();
  const weights = rawTokens.map(t => Math.max(1, t.replace(/\s+/g, '').length));
  const intervals = allocateProportionalTimings(weights, line.startTimeMs, line.endTimeMs);

  return rawTokens.map((token, wIdx) => {
    const slot = intervals[wIdx]!;
    return {
      id: `est_w_${lineIdx}_${wIdx}`,
      text: token,
      startTimeMs: slot.startTimeMs,
      endTimeMs: slot.endTimeMs,
      timingOrigin: 'estimated',
      confidence: null,
    };
  });
}

function ensureSyllablesForWord(
  word: LyricWord,
  lineIdx: number,
  wIdx: number,
  language: string,
  onEstimated: () => void,
): LyricSyllable[] {
  const rawLang = (language ?? '').trim().toLowerCase();
  const effectiveLang =
    !rawLang || rawLang === 'und' || rawLang === 'unknown' ? '' : language;
  const parts = syllabifyWord(word.text, effectiveLang);
  const effectiveParts = parts.length > 0 ? parts : [word.text];

  if (word.syllables && word.syllables.length > 0) {
    const isUnsplitEstimatedStub =
      word.syllables.length === 1 &&
      effectiveParts.length > 1 &&
      word.syllables[0]!.source !== 'native' &&
      word.syllables[0]!.timingOrigin !== 'provider' &&
      word.syllables[0]!.timingOrigin !== 'manually_verified';

    if (!isUnsplitEstimatedStub) {
      return word.syllables.map(s => {
        if (s.source === 'estimated' || s.timingOrigin === 'estimated') {
          onEstimated();
        }
        return s;
      });
    }
  }

  onEstimated();

  const weights = effectiveParts.map(p => Math.max(1, p.length));
  const intervals = allocateProportionalTimings(weights, word.startTimeMs, word.endTimeMs);

  return effectiveParts.map((part, sIdx) => {
    const slot = intervals[sIdx]!;
    return {
      id: `est_s_${lineIdx}_${wIdx}_${sIdx}`,
      text: part,
      startTimeMs: slot.startTimeMs,
      endTimeMs: slot.endTimeMs,
      confidence: null,
      source: 'estimated',
      timingOrigin: 'estimated',
    };
  });
}

function ensurePhonemesForSyllable(
  syl: LyricSyllable,
  lineIdx: number,
  wIdx: number,
  sIdx: number,
  language: string,
  onEstimated: () => void,
): LyricPhoneme[] {
  if (syl.phonemes && syl.phonemes.length > 0) {
    return syl.phonemes.map(p => {
      if (p.timingOrigin === 'estimated') {
        onEstimated();
      }
      return p;
    });
  }

  const units = textToPhonemeUnits(syl.text, language);
  if (units.length === 0) return [];

  onEstimated();
  const intervals = allocateProportionalTimings(
    units.map(() => 1),
    syl.startTimeMs,
    syl.endTimeMs,
  );

  return units.map((unit, pIdx) => {
    const slot = intervals[pIdx]!;
    return {
      id: `est_p_${lineIdx}_${wIdx}_${sIdx}_${pIdx}`,
      symbol: unit.symbol,
      ipa: unit.ipa,
      type: unit.type,
      startTimeMs: slot.startTimeMs,
      endTimeMs: slot.endTimeMs,
      timingOrigin: 'estimated',
      confidence: null,
    };
  });
}

/**
 * Resolves the requested synchronization hierarchy level (line / word / syllable / phoneme)
 * without ever mutating the cached source LyricsDocument.
 * Any missing child timing level is proportionally derived using character weights inside its
 * parent's exact [startTimeMs, endTimeMs] interval and strictly flagged as timingOrigin = 'estimated'.
 */
export function resolveLyricsHierarchyForDisplay(
  doc: LyricsDocument | null,
  mode: LyricsDisplayMode,
): ResolvedLyricsResult {
  if (!doc) {
    return {
      resolvedDoc: null,
      mode,
      hasEstimatedTimings: false,
      provenanceSummary: 'none',
      modeUnavailableReason: null,
    };
  }

  const cachedModes = resolutionCache.get(doc);
  if (cachedModes?.[mode]) {
    return cachedModes[mode]!;
  }

  const hasTimedLines =
    doc.syncLevel !== 'plain' && doc.lines.some(l => l.endTimeMs > l.startTimeMs);

  let result: ResolvedLyricsResult;

  if (mode === 'line') {
    const origin = defaultOriginForDoc(doc);
    result = {
      resolvedDoc: doc,
      mode,
      hasEstimatedTimings: hasTimedLines && origin === 'estimated',
      provenanceSummary: !hasTimedLines ? 'none' : origin === 'estimated' ? 'estimated' : origin === 'aligned' ? 'aligned' : 'provider',
      modeUnavailableReason: null,
    };
  } else if (!hasTimedLines) {
    result = {
      resolvedDoc: doc,
      mode,
      hasEstimatedTimings: false,
      provenanceSummary: 'none',
      modeUnavailableReason: `Synchronized timestamps are unavailable for ${mode.toUpperCase()} mode (plain lyrics only).`,
    };
  } else {
    const docOrigin = defaultOriginForDoc(doc);
    let hasEstimatedTimings = docOrigin === 'estimated';
    const markEstimated = () => {
      hasEstimatedTimings = true;
    };

    const resolvedLines: LyricLine[] = doc.lines.map((line, lineIdx) => {
      if (line.isInstrumental || line.endTimeMs <= line.startTimeMs) {
        return line;
      }

      const words = buildWordsForLine(line, lineIdx, docOrigin, markEstimated);

      if (mode === 'word') {
        return {...line, words};
      }

      const wordsWithSyllables: LyricWord[] = words.map((word, wIdx) => {
        const syllables = ensureSyllablesForWord(
          word,
          lineIdx,
          wIdx,
          doc.language || '',
          markEstimated,
        );

        if (mode === 'syllable') {
          return {...word, syllables};
        }

        const syllablesWithPhonemes: LyricSyllable[] = syllables.map((syl, sIdx) => ({
          ...syl,
          phonemes: ensurePhonemesForSyllable(
            syl,
            lineIdx,
            wIdx,
            sIdx,
            doc.language || 'en',
            markEstimated,
          ),
        }));

        return {...word, syllables: syllablesWithPhonemes};
      });

      return {...line, words: wordsWithSyllables};
    });

    const targetSyncLevel: SyncLevel =
      mode === 'word' ? 'word' : 'syllable';

    const resolvedDoc: LyricsDocument = {
      ...doc,
      syncLevel: targetSyncLevel,
      lines: resolvedLines,
    };

    const hasVerified = resolvedLines.some(l =>
      l.words?.some(
        w =>
          w.timingOrigin === 'manually_verified' ||
          w.syllables?.some(
            s =>
              s.timingOrigin === 'manually_verified' ||
              s.phonemes?.some(p => p.timingOrigin === 'manually_verified'),
          ),
      ),
    );

    const provenanceSummary = hasEstimatedTimings
      ? 'estimated'
      : hasVerified
      ? 'verified'
      : docOrigin === 'aligned'
      ? 'aligned'
      : 'provider';

    result = {
      resolvedDoc,
      mode,
      hasEstimatedTimings,
      provenanceSummary,
      modeUnavailableReason: null,
    };
  }

  const nextMap = cachedModes ?? {};
  nextMap[mode] = result;
  resolutionCache.set(doc, nextMap);
  return result;
}
