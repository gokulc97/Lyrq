import {ConfidenceCategory, LyricLine, LyricsDocument, SyncLevel} from '../models/lyrics';

export interface AlignmentValidationResult {
  valid: boolean;
  validatedSyncLevel: SyncLevel;
  confidenceCategory: ConfidenceCategory;
  alignmentConfidence: number; // 0..1
  issues: string[];
  sanitizedLines: LyricLine[];
}

/**
 * Validates native or AI-aligned lyrics timing before rendering.
 * Checks for out-of-order timestamps, overlapping syllables, empty lines,
 * excessive timing gaps, and automatically downgrades unreliable syllable timing
 * to word or line timing rather than showing fake precision.
 */
export function validateLyricsAlignment(doc: LyricsDocument): AlignmentValidationResult {
  const issues: string[] = [];
  if (!doc.lines || doc.lines.length === 0) {
    return {
      valid: false,
      validatedSyncLevel: 'plain',
      confidenceCategory: 'Low',
      alignmentConfidence: 0,
      issues: ['Empty lyrics lines'],
      sanitizedLines: [],
    };
  }

  let outOfOrderCount = 0;
  let overlapSyllableCount = 0;
  let validWordLines = 0;
  let validSyllableLines = 0;
  let lastLineStart = -1;

  const sanitizedLines: LyricLine[] = doc.lines.map((line, idx) => {
    const start = Number.isFinite(line.startTimeMs) ? Math.max(0, line.startTimeMs) : 0;
    const end = Number.isFinite(line.endTimeMs) ? Math.max(start, line.endTimeMs) : start;

    if (doc.syncLevel !== 'plain' && start < lastLineStart) {
      outOfOrderCount++;
    }
    lastLineStart = start;

    if (!line.words || line.words.length === 0) {
      return {...line, index: idx, startTimeMs: start, endTimeMs: end};
    }

    let lineHasValidWords = true;
    let lineHasValidSyllables = false;
    let prevWordEnd = start;

    const cleanWords = line.words.map(word => {
      const wStart = Math.min(end, Math.max(start, word.startTimeMs));
      const wEnd = Math.min(end, Math.max(wStart, word.endTimeMs));
      if (!(wEnd > wStart) || wStart < prevWordEnd - 250) {
        lineHasValidWords = false;
        outOfOrderCount++;
      }
      prevWordEnd = wEnd;

      if (!word.syllables || word.syllables.length === 0) {
        return {...word, startTimeMs: wStart, endTimeMs: wEnd};
      }

      let prevSylEnd = wStart;
      let wordSylValid = true;
      const cleanSyls = word.syllables.map(syl => {
        const sStart = Math.min(wEnd, Math.max(wStart, syl.startTimeMs));
        const sEnd = Math.min(wEnd, Math.max(sStart, syl.endTimeMs));
        if (!(sEnd > sStart) || sStart < prevSylEnd - 40) {
          overlapSyllableCount++;
          wordSylValid = false;
        }
        prevSylEnd = sEnd;
        return {
          ...syl,
          startTimeMs: sStart,
          endTimeMs: sEnd,
        };
      });

      if (wordSylValid && cleanSyls.length > 0) {
        lineHasValidSyllables = true;
      }
      return {...word, startTimeMs: wStart, endTimeMs: wEnd, syllables: wordSylValid ? cleanSyls : undefined};
    });

    if (lineHasValidWords && cleanWords.length > 0) validWordLines++;
    if (lineHasValidWords && lineHasValidSyllables) validSyllableLines++;

    return {
      ...line,
      index: idx,
      startTimeMs: start,
      endTimeMs: end,
      words: lineHasValidWords ? cleanWords : undefined,
    };
  });

  if (outOfOrderCount > 0) {
    sanitizedLines.sort((a, b) => a.startTimeMs - b.startTimeMs).forEach((line, idx) => {line.index = idx;});
    issues.push(`${outOfOrderCount} out-of-order timestamps detected`);
  }
  if (overlapSyllableCount > 2) {
    issues.push(`${overlapSyllableCount} overlapping syllable boundaries`);
  }

  let validatedSyncLevel: SyncLevel = doc.syncLevel;
  if (
    (doc.syncLevel === 'syllable' || doc.syncLevel === 'character') &&
    (validSyllableLines === 0 || overlapSyllableCount > doc.lines.length)
  ) {
    validatedSyncLevel = validWordLines > 0 ? 'word' : 'line';
    issues.push('Downgraded unreliable syllable timing to safer granularity');
  } else if (doc.syncLevel === 'word' && validWordLines === 0) {
    validatedSyncLevel = 'line';
    issues.push('Downgraded empty word timing to line sync');
  }

  const penalty = Math.min(0.6, outOfOrderCount * 0.05 + overlapSyllableCount * 0.04);
  const baseConf = doc.timingSource === 'native' ? 0.95 : doc.timingSource === 'aligned' ? 0.8 : 0.65;
  const alignmentConfidence = Math.max(0.1, Number((baseConf - penalty).toFixed(2)));

  const confidenceCategory: ConfidenceCategory =
    doc.timingSource === 'native' && alignmentConfidence >= 0.85
      ? 'High'
      : alignmentConfidence >= 0.7
      ? 'Medium'
      : 'Low';

  return {
    valid: issues.length === 0 || alignmentConfidence >= 0.6,
    validatedSyncLevel,
    confidenceCategory,
    alignmentConfidence,
    issues,
    sanitizedLines,
  };
}
