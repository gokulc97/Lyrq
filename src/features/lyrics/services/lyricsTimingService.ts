import {
  CanonicalLine,
  CanonicalLyricsDocument,
  CanonicalPhoneme,
  CanonicalSyllable,
  CanonicalWord,
} from '../canonical/canonicalSchema';
import {computeSyncStatus} from '../canonical/lyricsJsonParser';
import {validateCanonicalDocument} from '../canonical/lyricsJsonValidator';

export function finalizeDocumentUpdate(
  doc: CanonicalLyricsDocument,
  incrementCorrections = true,
): CanonicalLyricsDocument {
  const syncInfo = computeSyncStatus(doc);
  const val = validateCanonicalDocument(doc);
  const nowIso = new Date().toISOString();

  return {
    ...doc,
    metadata: {
      ...doc.metadata,
      updatedAt: nowIso,
    },
    sync: {
      ...doc.sync,
      status: syncInfo.status,
      granularity: syncInfo.granularity,
      timingSource: syncInfo.timingSource,
    },
    processing: {
      ...doc.processing,
      manualCorrectionsCount: incrementCorrections
        ? doc.processing.manualCorrectionsCount + 1
        : doc.processing.manualCorrectionsCount,
      lastEditedAt: nowIso,
      validationWarnings: val.warnings,
    },
  };
}

export function hasVerifiedChildrenInLine(line: CanonicalLine): boolean {
  return line.words.some(
    w =>
      w.timingOrigin === 'manually_verified' ||
      w.syllables.some(s => s.timingOrigin === 'manually_verified'),
  );
}

export function hasVerifiedSyllablesInWord(word: CanonicalWord): boolean {
  return word.syllables.some(s => s.timingOrigin === 'manually_verified');
}

export function updateLineTiming(
  doc: CanonicalLyricsDocument,
  lineId: string,
  newStartMs: number,
  newEndMs: number,
): CanonicalLyricsDocument {
  const startMs = Math.max(0, Math.round(newStartMs));
  const endMs = Math.max(startMs + 50, Math.round(newEndMs));

  const tracks = doc.tracks.map(t => ({
    ...t,
    lines: t.lines.map(l =>
      l.id === lineId
        ? {
            ...l,
            startMs,
            endMs,
            timingOrigin: 'manually_verified' as const,
            // Preserve manually corrected child timings untouched and flag for user review
            words: l.words.map(w => {
              const isManual = w.timingOrigin === 'manually_verified';
              const outOfBounds = w.startMs < startMs || w.endMs > endMs;
              return {
                ...w,
                needsReview: isManual || outOfBounds ? true : w.needsReview,
                startMs: isManual ? w.startMs : Math.max(startMs, Math.min(endMs - 20, w.startMs)),
                endMs: isManual ? w.endMs : Math.min(endMs, Math.max(startMs + 20, w.endMs)),
                syllables: w.syllables.map(s => ({
                  ...s,
                  needsReview:
                    s.timingOrigin === 'manually_verified' || s.startMs < startMs || s.endMs > endMs
                      ? true
                      : s.needsReview,
                })),
              };
            }),
          }
        : l,
    ),
  }));

  return finalizeDocumentUpdate({...doc, tracks});
}

export function updateWordTiming(
  doc: CanonicalLyricsDocument,
  lineId: string,
  wordId: string,
  newStartMs: number,
  newEndMs: number,
  allowOverlap = false,
): CanonicalLyricsDocument {
  const tracks = doc.tracks.map(t => ({
    ...t,
    lines: t.lines.map(l => {
      if (l.id !== lineId) return l;
      const idx = l.words.findIndex(w => w.id === wordId);
      if (idx < 0) return l;

      const prevEnd = !allowOverlap && idx > 0 ? l.words[idx - 1]!.endMs : l.startMs;
      const nextStart = !allowOverlap && idx < l.words.length - 1 ? l.words[idx + 1]!.startMs : l.endMs;

      const minStart = Math.max(l.startMs, prevEnd);
      const maxEnd = Math.min(l.endMs, nextStart);
      const startMs = Math.max(minStart, Math.min(maxEnd - 20, Math.round(newStartMs)));
      const endMs = Math.min(maxEnd, Math.max(startMs + 20, Math.round(newEndMs)));

      const words = l.words.map(w =>
        w.id === wordId
          ? {
              ...w,
              startMs,
              endMs,
              timingOrigin: 'manually_verified' as const,
              needsReview: false,
              syllables: w.syllables.map(s => {
                const isManual = s.timingOrigin === 'manually_verified';
                const outOfBounds = s.startMs < startMs || s.endMs > endMs;
                return {
                  ...s,
                  needsReview: isManual || outOfBounds ? true : s.needsReview,
                  startMs: isManual ? s.startMs : Math.max(startMs, Math.min(endMs - 10, s.startMs)),
                  endMs: isManual ? s.endMs : Math.min(endMs, Math.max(startMs + 10, s.endMs)),
                };
              }),
            }
          : w,
      );

      return {...l, words};
    }),
  }));

  return finalizeDocumentUpdate({...doc, tracks});
}

export function updateSyllableTiming(
  doc: CanonicalLyricsDocument,
  lineId: string,
  wordId: string,
  syllableId: string,
  newStartMs: number,
  newEndMs: number,
  allowOverlap = false,
): CanonicalLyricsDocument {
  const tracks = doc.tracks.map(t => ({
    ...t,
    lines: t.lines.map(l => {
      if (l.id !== lineId) return l;
      return {
        ...l,
        words: l.words.map(w => {
          if (w.id !== wordId) return w;
          const idx = w.syllables.findIndex(s => s.id === syllableId);
          if (idx < 0) return w;

          const prevEnd = !allowOverlap && idx > 0 ? w.syllables[idx - 1]!.endMs : w.startMs;
          const nextStart = !allowOverlap && idx < w.syllables.length - 1 ? w.syllables[idx + 1]!.startMs : w.endMs;
          const minStart = Math.max(w.startMs, prevEnd);
          const maxEnd = Math.min(w.endMs, nextStart);

          const startMs = Math.max(minStart, Math.min(maxEnd - 10, Math.round(newStartMs)));
          const endMs = Math.min(maxEnd, Math.max(startMs + 10, Math.round(newEndMs)));

          const syllables: CanonicalSyllable[] = w.syllables.map(s =>
            s.id === syllableId
              ? {
                  ...s,
                  startMs,
                  endMs,
                  timingOrigin: 'manually_verified',
                  needsReview: false,
                  phonemes: s.phonemes.map(p => {
                    const isManual = p.timingOrigin === 'manually_verified';
                    const outOfBounds = p.startMs < startMs || p.endMs > endMs;
                    return {
                      ...p,
                      needsReview: isManual || outOfBounds ? true : p.needsReview,
                      startMs: isManual ? p.startMs : Math.max(startMs, Math.min(endMs - 5, p.startMs)),
                      endMs: isManual ? p.endMs : Math.min(endMs, Math.max(startMs + 5, p.endMs)),
                    };
                  }),
                }
              : s,
          );
          return {...w, syllables};
        }),
      };
    }),
  }));

  return finalizeDocumentUpdate({...doc, tracks});
}

export function updatePhonemeTiming(
  doc: CanonicalLyricsDocument,
  lineId: string,
  wordId: string,
  syllableId: string,
  phonemeId: string,
  newStartMs: number,
  newEndMs: number,
  allowOverlap = false,
): CanonicalLyricsDocument {
  const tracks = doc.tracks.map(t => ({
    ...t,
    lines: t.lines.map(l => {
      if (l.id !== lineId) return l;
      return {
        ...l,
        words: l.words.map(w => {
          if (w.id !== wordId) return w;
          return {
            ...w,
            syllables: w.syllables.map(s => {
              if (s.id !== syllableId) return s;
              const idx = s.phonemes.findIndex(p => p.id === phonemeId);
              if (idx < 0) return s;

              const prevEnd = !allowOverlap && idx > 0 ? s.phonemes[idx - 1]!.endMs : s.startMs;
              const nextStart = !allowOverlap && idx < s.phonemes.length - 1 ? s.phonemes[idx + 1]!.startMs : s.endMs;
              const minStart = Math.max(s.startMs, prevEnd);
              const maxEnd = Math.min(s.endMs, nextStart);

              const startMs = Math.max(minStart, Math.min(maxEnd - 5, Math.round(newStartMs)));
              const endMs = Math.min(maxEnd, Math.max(startMs + 5, Math.round(newEndMs)));

              const phonemes: CanonicalPhoneme[] = s.phonemes.map(p =>
                p.id === phonemeId
                  ? {...p, startMs, endMs, timingOrigin: 'manually_verified', needsReview: false}
                  : p,
              );
              return {...s, phonemes};
            }),
          };
        }),
      };
    }),
  }));

  return finalizeDocumentUpdate({...doc, tracks});
}

export function resequenceLines(lines: CanonicalLine[]): CanonicalLine[] {
  return lines.map((l, idx) => ({...l, sequence: idx + 1}));
}

export function resequenceWords(words: CanonicalWord[]): CanonicalWord[] {
  return words.map((w, idx) => ({...w, sequence: idx + 1}));
}

export function resequencePhonemes(phonemes: CanonicalPhoneme[]): CanonicalPhoneme[] {
  return phonemes.map((p, idx) => ({...p, sequence: idx + 1}));
}

export function hasVerifiedPhonemesInSyllable(syl: CanonicalSyllable): boolean {
  return syl.phonemes.some(p => p.timingOrigin === 'manually_verified');
}

export function updateLineTextAndPreserveChildren(
  doc: CanonicalLyricsDocument,
  lineId: string,
  newText: string,
): CanonicalLyricsDocument {
  const cleanText = newText.trim();
  const tracks = doc.tracks.map(t => ({
    ...t,
    lines: t.lines.map(l => {
      if (l.id !== lineId) return l;
      const joinedWords = l.words.map(w => w.text).join('').replace(/\s+/g, '').toLowerCase();
      const targetNorm = cleanText.replace(/\s+/g, '').toLowerCase();
      const changedVsChildren = l.words.length > 0 && joinedWords !== targetNorm;
      return {
        ...l,
        text: cleanText || l.text,
        words: changedVsChildren
          ? l.words.map(w => ({...w, needsReview: true}))
          : l.words,
      };
    }),
  }));
  return finalizeDocumentUpdate({...doc, tracks});
}

export function updateWordTextAndSyncParent(
  doc: CanonicalLyricsDocument,
  lineId: string,
  wordId: string,
  newText: string,
): CanonicalLyricsDocument {
  const cleanText = newText.trim();
  if (!cleanText) return doc;
  const tracks = doc.tracks.map(t => ({
    ...t,
    lines: t.lines.map(l => {
      if (l.id !== lineId) return l;
      const words = l.words.map(w => {
        if (w.id !== wordId) return w;
        const sylJoined = w.syllables.map(s => s.text).join('').toLowerCase();
        const changedVsSyls =
          w.syllables.length > 0 && sylJoined !== cleanText.replace(/\s+/g, '').toLowerCase();
        return {
          ...w,
          text: cleanText,
          syllables: changedVsSyls
            ? w.syllables.map(s => ({...s, needsReview: true}))
            : w.syllables,
        };
      });
      return {
        ...l,
        text: words.map(w => w.text).join(' '),
        words,
      };
    }),
  }));
  return finalizeDocumentUpdate({...doc, tracks});
}
