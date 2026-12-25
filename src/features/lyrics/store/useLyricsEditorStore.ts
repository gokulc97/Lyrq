import {useLyricsStore} from '@/app/store/useLyricsStore';
import {create} from 'zustand';
import {
  CanonicalLine,
  CanonicalLyricsDocument,
  CanonicalPhoneme,
  CanonicalSyllable,
  CanonicalWord,
  createStableId,
  PhonemeType,
} from '../canonical/canonicalSchema';
import {CanonicalValidationReport, validateCanonicalDocument} from '../canonical/lyricsJsonValidator';
import {lyricsLocalStorageService} from '../services/lyricsLocalStorageService';
import {
  finalizeDocumentUpdate,
  resequenceLines,
  resequencePhonemes,
  resequenceWords,
  updateLineTextAndPreserveChildren,
  updateLineTiming,
  updatePhonemeTiming,
  updateSyllableTiming,
  updateWordTextAndSyncParent,
  updateWordTiming,
} from '../services/lyricsTimingService';
import {generateEstimatedPhonemes} from '../services/phonemeGenerationService';
import {
  generateEstimatedSyllableTimings,
  mergeTwoSyllables,
  resequenceSyllables,
  splitSyllableAtMidpoint,
} from '../services/syllableSegmentationService';
import {generateEstimatedWordTimings} from '../services/wordSegmentationService';

export type EditorMode = 'line' | 'word' | 'syllable' | 'phoneme';

interface LyricsEditorStore {
  document: CanonicalLyricsDocument | null;
  filePath: string | null;
  mode: EditorMode;
  allowOverlap: boolean;
  selectedLineId: string | null;
  selectedWordId: string | null;
  selectedSyllableId: string | null;
  selectedPhonemeId: string | null;
  undoStack: CanonicalLyricsDocument[];
  redoStack: CanonicalLyricsDocument[];
  validation: CanonicalValidationReport | null;
  isDirty: boolean;
  lastSavedAt: string | null;
  saveError: string | null;
  waveformPeaks: number[];

  loadFromFile: (filePath: string) => Promise<void>;
  loadDocument: (doc: CanonicalLyricsDocument, filePath?: string | null) => void;
  setMode: (mode: EditorMode) => void;
  setAllowOverlap: (allow: boolean) => void;
  selectLine: (lineId: string | null) => void;
  selectWord: (wordId: string | null) => void;
  selectSyllable: (syllableId: string | null) => void;
  selectPhoneme: (phonemeId: string | null) => void;
  setWaveformPeaks: (peaks: number[]) => void;

  commitChange: (nextDoc: CanonicalLyricsDocument) => void;
  undo: () => void;
  redo: () => void;
  saveNow: (options?: {allowInvalid?: boolean}) => Promise<boolean>;
  resetToOriginalSnapshot: () => void;

  // Stage actions
  editLineTime: (lineId: string, startMs: number, endMs: number) => void;
  editLineText: (lineId: string, text: string) => void;
  addLineAfter: (afterLineId: string | null, text: string) => void;
  deleteLine: (lineId: string) => void;
  mergeLines: (lineId: string) => void;
  splitLine: (lineId: string) => void;
  reorderLine: (lineId: string, delta: -1 | 1) => void;
  generateWordsForLine: (lineId: string) => void;
  generateWordsForAllLines: () => void;
  editWordTime: (lineId: string, wordId: string, startMs: number, endMs: number) => void;
  editWordText: (lineId: string, wordId: string, text: string) => void;
  addWordToLine: (lineId: string, text: string) => void;
  removeWordFromLine: (lineId: string, wordId: string) => void;
  splitWordInLine: (lineId: string, wordId: string) => void;
  mergeWordsInLine: (lineId: string, firstIndex: number) => void;
  reorderWordInLine: (lineId: string, index: number, delta: -1 | 1) => void;
  generateSyllablesForWord: (lineId: string, wordId: string) => void;
  generateSyllablesForLine: (lineId: string) => void;
  editSyllableTime: (lineId: string, wordId: string, syllableId: string, startMs: number, endMs: number) => void;
  editSyllableText: (lineId: string, wordId: string, syllableId: string, text: string) => void;
  addSyllableToWord: (lineId: string, wordId: string, text: string) => void;
  removeSyllableFromWord: (lineId: string, wordId: string, syllableId: string) => void;
  mergeSyllablesInWord: (lineId: string, wordId: string, firstIndex: number) => void;
  splitSyllableInWord: (lineId: string, wordId: string, index: number) => void;
  reorderSyllableInWord: (lineId: string, wordId: string, index: number, delta: -1 | 1) => void;
  generatePhonemesForSyllable: (lineId: string, wordId: string, syllableId: string) => void;
  generatePhonemesForLine: (lineId: string) => void;
  editPhonemeTime: (
    lineId: string,
    wordId: string,
    syllableId: string,
    phonemeId: string,
    startMs: number,
    endMs: number,
  ) => void;
  editPhonemeDetails: (
    lineId: string,
    wordId: string,
    syllableId: string,
    phonemeId: string,
    patch: {symbol?: string; ipa?: string; type?: PhonemeType},
  ) => void;
  addPhonemeToSyllable: (
    lineId: string,
    wordId: string,
    syllableId: string,
    ipa: string,
    symbol?: string,
    type?: PhonemeType,
  ) => void;
  removePhonemeFromSyllable: (
    lineId: string,
    wordId: string,
    syllableId: string,
    phonemeId: string,
  ) => void;
  reorderPhonemeInSyllable: (
    lineId: string,
    wordId: string,
    syllableId: string,
    index: number,
    delta: -1 | 1,
  ) => void;
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAutosave(saveFn: () => Promise<boolean>) {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    saveFn().catch(() => {});
  }, 1200);
}

export const useLyricsEditorStore = create<LyricsEditorStore>((set, get) => ({
  document: null,
  filePath: null,
  mode: 'line',
  allowOverlap: false,
  selectedLineId: null,
  selectedWordId: null,
  selectedSyllableId: null,
  selectedPhonemeId: null,
  undoStack: [],
  redoStack: [],
  validation: null,
  isDirty: false,
  lastSavedAt: null,
  saveError: null,
  waveformPeaks: [],

  loadFromFile: async filePath => {
    const doc = await lyricsLocalStorageService.loadDocument(filePath);
    if (!doc) return;
    get().loadDocument(doc, filePath);
  },

  loadDocument: (doc, filePath = null) => {
    const firstLine = doc.tracks[0]?.lines[0];
    const firstWord = firstLine?.words[0];
    const firstSyl = firstWord?.syllables[0];
    set({
      document: doc,
      filePath,
      selectedLineId: firstLine?.id ?? null,
      selectedWordId: firstWord?.id ?? null,
      selectedSyllableId: firstSyl?.id ?? null,
      selectedPhonemeId: firstSyl?.phonemes[0]?.id ?? null,
      undoStack: [],
      redoStack: [],
      validation: validateCanonicalDocument(doc),
      isDirty: false,
      saveError: null,
    });
  },

  setMode: mode => set({mode}),
  setAllowOverlap: allowOverlap => set({allowOverlap}),
  selectLine: selectedLineId => {
    const doc = get().document;
    const line = doc?.tracks[0]?.lines.find(l => l.id === selectedLineId);
    const w = line?.words[0];
    const s = w?.syllables[0];
    set({
      selectedLineId,
      selectedWordId: w?.id ?? null,
      selectedSyllableId: s?.id ?? null,
      selectedPhonemeId: s?.phonemes[0]?.id ?? null,
    });
  },
  selectWord: selectedWordId => {
    const doc = get().document;
    const line = doc?.tracks[0]?.lines.find(l => l.id === get().selectedLineId);
    const w = line?.words.find(item => item.id === selectedWordId);
    const s = w?.syllables[0];
    set({
      selectedWordId,
      selectedSyllableId: s?.id ?? null,
      selectedPhonemeId: s?.phonemes[0]?.id ?? null,
    });
  },
  selectSyllable: selectedSyllableId => {
    const doc = get().document;
    const line = doc?.tracks[0]?.lines.find(l => l.id === get().selectedLineId);
    const w = line?.words.find(item => item.id === get().selectedWordId);
    const s = w?.syllables.find(item => item.id === selectedSyllableId);
    set({
      selectedSyllableId,
      selectedPhonemeId: s?.phonemes[0]?.id ?? null,
    });
  },
  selectPhoneme: selectedPhonemeId => set({selectedPhonemeId}),
  setWaveformPeaks: waveformPeaks => set({waveformPeaks}),

  commitChange: nextDoc => {
    const prev = get().document;
    if (!prev) return;
    const validation = validateCanonicalDocument(nextDoc);
    set(state => ({
      document: nextDoc,
      undoStack: [...state.undoStack.slice(-29), prev],
      redoStack: [],
      validation,
      isDirty: true,
    }));
    scheduleAutosave(get().saveNow);
  },

  undo: () => {
    const {undoStack, document} = get();
    if (!document || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1]!;
    set(state => ({
      document: prev,
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack, document],
      validation: validateCanonicalDocument(prev),
      isDirty: true,
    }));
    scheduleAutosave(get().saveNow);
  },

  redo: () => {
    const {redoStack, document} = get();
    if (!document || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    set(state => ({
      document: next,
      redoStack: state.redoStack.slice(0, -1),
      undoStack: [...state.undoStack, document],
      validation: validateCanonicalDocument(next),
      isDirty: true,
    }));
    scheduleAutosave(get().saveNow);
  },

  saveNow: async options => {
    const {document, filePath, isDirty} = get();
    if (!document) return false;
    const report = validateCanonicalDocument(document);
    if (!report.valid && !options?.allowInvalid) {
      set({
        validation: report,
        saveError: report.errors[0] ?? 'Cannot save invalid canonical document',
      });
      return false;
    }

    const nextVersion = isDirty
      ? (document.metadata.documentVersion ?? document.processing.documentVersion ?? 1) + 1
      : (document.metadata.documentVersion ?? document.processing.documentVersion ?? 1);
    const versionedDoc: CanonicalLyricsDocument = {
      ...document,
      metadata: {
        ...document.metadata,
        documentVersion: nextVersion,
      },
      processing: {
        ...document.processing,
        documentVersion: nextVersion,
        validationWarnings: report.warnings,
      },
    };

    const category =
      versionedDoc.metadata.sourceType === 'created' ? 'Created' : 'Downloads';
    const existingName = filePath?.split(/[/\\]/).pop() ?? null;
    const saved = await lyricsLocalStorageService.saveUniqueForTrackLanguage(
      versionedDoc,
      category,
      {
        customFilename: existingName,
        existingFilePath: filePath,
      },
    );

    const activeStore = useLyricsStore.getState();
    const activeDoc = activeStore.document;
    if (
      activeDoc &&
      activeDoc.title.trim().toLowerCase() === versionedDoc.metadata.title.trim().toLowerCase() &&
      activeDoc.artist.trim().toLowerCase() === versionedDoc.metadata.artist.trim().toLowerCase()
    ) {
      activeStore.applyEditedCanonical(versionedDoc);
    }

    set({
      document: versionedDoc,
      filePath: saved.filePath,
      validation: report,
      isDirty: false,
      saveError: null,
      lastSavedAt: new Date().toLocaleTimeString(),
    });
    return true;
  },

  resetToOriginalSnapshot: () => {
    const doc = get().document;
    const snap = doc?.processing.originalImportedSnapshot;
    if (!doc || !snap) return;
    const restored = finalizeDocumentUpdate(
      {
        ...doc,
        tracks: JSON.parse(JSON.stringify(snap.tracks)),
      },
      false,
    );
    get().commitChange(restored);
  },

  editLineTime: (lineId, startMs, endMs) => {
    const doc = get().document;
    if (!doc) return;
    get().commitChange(updateLineTiming(doc, lineId, startMs, endMs));
  },

  editLineText: (lineId, text) => {
    const doc = get().document;
    if (!doc) return;
    get().commitChange(updateLineTextAndPreserveChildren(doc, lineId, text));
  },

  addLineAfter: (afterLineId, text) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map((t, tIdx) => {
      if (tIdx !== 0) return t;
      const idx = afterLineId ? t.lines.findIndex(l => l.id === afterLineId) : t.lines.length - 1;
      const insertAt = idx >= 0 ? idx + 1 : t.lines.length;
      const prevLine = insertAt > 0 ? t.lines[insertAt - 1] : undefined;
      const nextLine = insertAt < t.lines.length ? t.lines[insertAt] : undefined;
      const startMs = prevLine ? prevLine.endMs : 0;
      const rawEnd = startMs + 2000;
      const endMs = nextLine && nextLine.startMs > startMs + 200 ? Math.min(rawEnd, nextLine.startMs) : rawEnd;
      const created: CanonicalLine = {
        id: createStableId('line'),
        sequence: insertAt + 1,
        text: text.trim() || 'New line',
        startMs,
        endMs: Math.max(startMs + 200, endMs),
        timingOrigin: 'manually_verified',
        confidence: null,
        words: [],
      };
      const nextLines = [...t.lines.slice(0, insertAt), created, ...t.lines.slice(insertAt)];
      return {...t, lines: resequenceLines(nextLines)};
    });
    const updated = finalizeDocumentUpdate({...doc, tracks});
    get().commitChange(updated);
    const added = updated.tracks[0]?.lines.find(l => !doc.tracks[0]?.lines.some(o => o.id === l.id));
    if (added) get().selectLine(added.id);
  },

  deleteLine: lineId => {
    const doc = get().document;
    if (!doc || (doc.tracks[0]?.lines.length ?? 0) <= 1) return;
    const tracks = doc.tracks.map((t, tIdx) =>
      tIdx !== 0 ? t : {...t, lines: resequenceLines(t.lines.filter(l => l.id !== lineId))},
    );
    const updated = finalizeDocumentUpdate({...doc, tracks});
    get().commitChange(updated);
    const fallbackId = updated.tracks[0]?.lines[0]?.id ?? null;
    get().selectLine(fallbackId);
  },

  mergeLines: lineId => {
    const doc = get().document;
    if (!doc) return;
    const lines = doc.tracks[0]?.lines ?? [];
    const idx = lines.findIndex(l => l.id === lineId);
    if (idx < 0 || idx >= lines.length - 1) return;
    const a = lines[idx]!;
    const b = lines[idx + 1]!;
    const merged: CanonicalLine = {
      ...a,
      text: `${a.text} ${b.text}`.trim(),
      startMs: Math.min(a.startMs, b.startMs),
      endMs: Math.max(a.endMs, b.endMs),
      timingOrigin: 'manually_verified',
      words: resequenceWords([...a.words, ...b.words]),
    };
    const nextLines = resequenceLines([
      ...lines.slice(0, idx),
      merged,
      ...lines.slice(idx + 2),
    ]);
    const tracks = [{...doc.tracks[0]!, lines: nextLines}, ...doc.tracks.slice(1)];
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  splitLine: lineId => {
    const doc = get().document;
    if (!doc) return;
    const lines = doc.tracks[0]?.lines ?? [];
    const idx = lines.findIndex(l => l.id === lineId);
    const target = lines[idx];
    if (!target || target.endMs - target.startMs < 100) return;

    const wordList = target.words;
    let firstText = target.text;
    let secondText = target.text;
    let midMs = Math.round((target.startMs + target.endMs) / 2);
    let firstWords: CanonicalWord[] = [];
    let secondWords: CanonicalWord[] = [];

    if (wordList.length >= 2) {
      const splitIdx = Math.floor(wordList.length / 2);
      firstWords = wordList.slice(0, splitIdx);
      secondWords = wordList.slice(splitIdx);
      firstText = firstWords.map(w => w.text).join(' ');
      secondText = secondWords.map(w => w.text).join(' ');
      midMs = Math.max(
        target.startMs + 50,
        Math.min(target.endMs - 50, firstWords[firstWords.length - 1]!.endMs),
      );
    } else {
      const tokens = target.text.trim().split(/\s+/).filter(Boolean);
      if (tokens.length < 2) return;
      const splitIdx = Math.floor(tokens.length / 2);
      firstText = tokens.slice(0, splitIdx).join(' ');
      secondText = tokens.slice(splitIdx).join(' ');
    }

    const leftLine: CanonicalLine = {
      id: createStableId('line'),
      sequence: target.sequence,
      text: firstText,
      startMs: target.startMs,
      endMs: midMs,
      timingOrigin: 'manually_verified',
      confidence: target.confidence,
      words: resequenceWords(firstWords),
    };
    const rightLine: CanonicalLine = {
      id: createStableId('line'),
      sequence: target.sequence + 1,
      text: secondText,
      startMs: midMs,
      endMs: target.endMs,
      timingOrigin: 'manually_verified',
      confidence: target.confidence,
      words: resequenceWords(secondWords),
    };
    const nextLines = resequenceLines([
      ...lines.slice(0, idx),
      leftLine,
      rightLine,
      ...lines.slice(idx + 1),
    ]);
    const tracks = [{...doc.tracks[0]!, lines: nextLines}, ...doc.tracks.slice(1)];
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
    get().selectLine(leftLine.id);
  },

  reorderLine: (lineId, delta) => {
    const doc = get().document;
    if (!doc) return;
    const lines = doc.tracks[0]?.lines ?? [];
    const idx = lines.findIndex(l => l.id === lineId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= lines.length) return;
    const copy = [...lines];
    const [moved] = copy.splice(idx, 1);
    if (!moved) return;
    copy.splice(targetIdx, 0, moved);
    const tracks = [{...doc.tracks[0]!, lines: resequenceLines(copy)}, ...doc.tracks.slice(1)];
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  generateWordsForLine: lineId => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id === lineId ? {...l, words: generateEstimatedWordTimings(l)} : l,
      ),
    }));
    const updated = finalizeDocumentUpdate({...doc, tracks}, false);
    get().commitChange(updated);
    const newFirst = updated.tracks[0]?.lines.find(l => l.id === lineId)?.words[0]?.id ?? null;
    set({selectedWordId: newFirst});
  },

  generateWordsForAllLines: () => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.endMs > l.startMs ? {...l, words: generateEstimatedWordTimings(l)} : l,
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}, false));
  },

  editWordTime: (lineId, wordId, startMs, endMs) => {
    const doc = get().document;
    if (!doc) return;
    get().commitChange(updateWordTiming(doc, lineId, wordId, startMs, endMs, get().allowOverlap));
  },

  editWordText: (lineId, wordId, text) => {
    const doc = get().document;
    if (!doc) return;
    get().commitChange(updateWordTextAndSyncParent(doc, lineId, wordId, text));
  },

  addWordToLine: (lineId, text) => {
    const doc = get().document;
    if (!doc) return;
    const clean = text.trim();
    if (!clean) return;
    let createdId: string | null = null;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l => {
        if (l.id !== lineId) return l;
        const lastEnd = l.words[l.words.length - 1]?.endMs ?? l.startMs;
        const startMs = Math.min(lastEnd, Math.max(l.startMs, l.endMs - 20));
        const endMs = Math.max(startMs + 20, l.endMs);
        createdId = createStableId('wrd');
        const added: CanonicalWord = {
          id: createdId,
          sequence: l.words.length + 1,
          text: clean,
          startMs,
          endMs,
          timingOrigin: 'manually_verified',
          confidence: null,
          syllables: [],
        };
        const words = resequenceWords([...l.words, added]);
        return {...l, text: words.map(w => w.text).join(' '), words};
      }),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
    if (createdId) get().selectWord(createdId);
  },

  removeWordFromLine: (lineId, wordId) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l => {
        if (l.id !== lineId) return l;
        const words = resequenceWords(l.words.filter(w => w.id !== wordId));
        return {...l, text: words.length > 0 ? words.map(w => w.text).join(' ') : l.text, words};
      }),
    }));
    const updated = finalizeDocumentUpdate({...doc, tracks});
    get().commitChange(updated);
    const nextW = updated.tracks[0]?.lines.find(l => l.id === lineId)?.words[0]?.id ?? null;
    get().selectWord(nextW);
  },

  splitWordInLine: (lineId, wordId) => {
    const doc = get().document;
    if (!doc) return;
    let firstId: string | null = null;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l => {
        if (l.id !== lineId) return l;
        const idx = l.words.findIndex(w => w.id === wordId);
        const target = l.words[idx];
        if (!target || target.text.length < 2 || target.endMs - target.startMs < 2) return l;
        const charMid = Math.max(1, Math.floor(target.text.length / 2));
        const timeMid = Math.round((target.startMs + target.endMs) / 2);
        firstId = createStableId('wrd');
        const left: CanonicalWord = {
          id: firstId,
          sequence: idx + 1,
          text: target.text.slice(0, charMid),
          startMs: target.startMs,
          endMs: timeMid,
          timingOrigin: 'manually_verified',
          confidence: null,
          syllables: [],
        };
        const right: CanonicalWord = {
          id: createStableId('wrd'),
          sequence: idx + 2,
          text: target.text.slice(charMid),
          startMs: timeMid,
          endMs: target.endMs,
          timingOrigin: 'manually_verified',
          confidence: null,
          syllables: [],
        };
        const words = resequenceWords([
          ...l.words.slice(0, idx),
          left,
          right,
          ...l.words.slice(idx + 1),
        ]);
        return {...l, text: words.map(w => w.text).join(' '), words};
      }),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
    if (firstId) get().selectWord(firstId);
  },

  mergeWordsInLine: (lineId, firstIndex) => {
    const doc = get().document;
    if (!doc) return;
    let mergedId: string | null = null;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l => {
        if (l.id !== lineId) return l;
        if (firstIndex < 0 || firstIndex >= l.words.length - 1) return l;
        const a = l.words[firstIndex]!;
        const b = l.words[firstIndex + 1]!;
        mergedId = a.id;
        const merged: CanonicalWord = {
          ...a,
          text: `${a.text}${b.text}`,
          startMs: Math.min(a.startMs, b.startMs),
          endMs: Math.max(a.endMs, b.endMs),
          timingOrigin: 'manually_verified',
          syllables: resequenceSyllables([...a.syllables, ...b.syllables]),
        };
        const words = resequenceWords([
          ...l.words.slice(0, firstIndex),
          merged,
          ...l.words.slice(firstIndex + 2),
        ]);
        return {...l, text: words.map(w => w.text).join(' '), words};
      }),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
    if (mergedId) get().selectWord(mergedId);
  },

  reorderWordInLine: (lineId, index, delta) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l => {
        if (l.id !== lineId) return l;
        const targetIdx = index + delta;
        if (targetIdx < 0 || targetIdx >= l.words.length) return l;
        const copy = [...l.words];
        const [item] = copy.splice(index, 1);
        if (!item) return l;
        copy.splice(targetIdx, 0, item);
        const words = resequenceWords(copy);
        return {...l, text: words.map(w => w.text).join(' '), words};
      }),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  generateSyllablesForWord: (lineId, wordId) => {
    const doc = get().document;
    if (!doc) return;
    const lang = doc.metadata.language;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id === wordId
                  ? {...w, syllables: generateEstimatedSyllableTimings(w, lang)}
                  : w,
              ),
            },
      ),
    }));
    const updated = finalizeDocumentUpdate({...doc, tracks}, false);
    get().commitChange(updated);
    const firstSyl = updated.tracks[0]?.lines
      .find(l => l.id === lineId)
      ?.words.find(w => w.id === wordId)?.syllables[0]?.id;
    set({selectedSyllableId: firstSyl ?? null});
  },

  generateSyllablesForLine: lineId => {
    const doc = get().document;
    if (!doc) return;
    const lang = doc.metadata.language;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w => ({
                ...w,
                syllables: generateEstimatedSyllableTimings(w, lang),
              })),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}, false));
  },

  editSyllableTime: (lineId, wordId, syllableId, startMs, endMs) => {
    const doc = get().document;
    if (!doc) return;
    get().commitChange(
      updateSyllableTiming(doc, lineId, wordId, syllableId, startMs, endMs, get().allowOverlap),
    );
  },

  editSyllableText: (lineId, wordId, syllableId, text) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id !== wordId
                  ? w
                  : {
                      ...w,
                      syllables: w.syllables.map(s =>
                        s.id === syllableId ? {...s, text} : s,
                      ),
                    },
              ),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  addSyllableToWord: (lineId, wordId, text) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w => {
                if (w.id !== wordId) return w;
                const lastEnd = w.syllables[w.syllables.length - 1]?.endMs ?? w.startMs;
                const newEnd = w.endMs;
                const newStart = Math.min(lastEnd, Math.max(w.startMs, newEnd - 20));
                const added: CanonicalSyllable = {
                  id: createStableId('syl'),
                  sequence: w.syllables.length + 1,
                  text: text.trim() || 'syl',
                  startMs: newStart,
                  endMs: Math.max(newStart + 20, newEnd),
                  stress: 'unstressed',
                  timingOrigin: 'manually_verified',
                  confidence: null,
                  phonemes: [],
                };
                return {...w, syllables: resequenceSyllables([...w.syllables, added])};
              }),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  removeSyllableFromWord: (lineId, wordId, syllableId) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id !== wordId
                  ? w
                  : {
                      ...w,
                      syllables: resequenceSyllables(
                        w.syllables.filter(s => s.id !== syllableId),
                      ),
                    },
              ),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  mergeSyllablesInWord: (lineId, wordId, firstIndex) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id !== wordId
                  ? w
                  : {...w, syllables: mergeTwoSyllables(w.syllables, firstIndex)},
              ),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  splitSyllableInWord: (lineId, wordId, index) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id !== wordId
                  ? w
                  : {...w, syllables: splitSyllableAtMidpoint(w.syllables, index)},
              ),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  reorderSyllableInWord: (lineId, wordId, index, delta) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w => {
                if (w.id !== wordId) return w;
                const targetIdx = index + delta;
                if (targetIdx < 0 || targetIdx >= w.syllables.length) return w;
                const copy = [...w.syllables];
                const [item] = copy.splice(index, 1);
                if (item) copy.splice(targetIdx, 0, item);
                return {...w, syllables: resequenceSyllables(copy)};
              }),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  generatePhonemesForSyllable: (lineId, wordId, syllableId) => {
    const doc = get().document;
    if (!doc) return;
    const lang = doc.metadata.language;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id !== wordId
                  ? w
                  : {
                      ...w,
                      syllables: w.syllables.map(s =>
                        s.id === syllableId
                          ? {...s, phonemes: generateEstimatedPhonemes(s, lang)}
                          : s,
                      ),
                    },
              ),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}, false));
  },

  generatePhonemesForLine: lineId => {
    const doc = get().document;
    if (!doc) return;
    const lang = doc.metadata.language;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w => ({
                ...w,
                syllables: w.syllables.map(s => ({
                  ...s,
                  phonemes: generateEstimatedPhonemes(s, lang),
                })),
              })),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}, false));
  },

  editPhonemeTime: (lineId, wordId, syllableId, phonemeId, startMs, endMs) => {
    const doc = get().document;
    if (!doc) return;
    get().commitChange(
      updatePhonemeTiming(
        doc,
        lineId,
        wordId,
        syllableId,
        phonemeId,
        startMs,
        endMs,
        get().allowOverlap,
      ),
    );
  },

  editPhonemeDetails: (lineId, wordId, syllableId, phonemeId, patch) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id !== wordId
                  ? w
                  : {
                      ...w,
                      syllables: w.syllables.map(s =>
                        s.id !== syllableId
                          ? s
                          : {
                              ...s,
                              phonemes: s.phonemes.map(p =>
                                p.id === phonemeId
                                  ? {
                                      ...p,
                                      symbol: patch.symbol !== undefined ? patch.symbol : p.symbol,
                                      ipa: patch.ipa !== undefined ? patch.ipa : p.ipa,
                                      type: patch.type !== undefined ? patch.type : p.type,
                                      timingOrigin: 'manually_verified' as const,
                                      needsReview: false,
                                    }
                                  : p,
                              ),
                            },
                      ),
                    },
              ),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },

  addPhonemeToSyllable: (lineId, wordId, syllableId, ipa, symbol, type = 'consonant') => {
    const doc = get().document;
    if (!doc) return;
    const cleanIpa = ipa.trim() || 'ə';
    const cleanSym = symbol?.trim() || cleanIpa;
    let addedId: string | null = null;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id !== wordId
                  ? w
                  : {
                      ...w,
                      syllables: w.syllables.map(s => {
                        if (s.id !== syllableId) return s;
                        const lastEnd = s.phonemes[s.phonemes.length - 1]?.endMs ?? s.startMs;
                        const startMs = Math.min(lastEnd, Math.max(s.startMs, s.endMs - 5));
                        addedId = createStableId('phn');
                        const nextPhn: CanonicalPhoneme = {
                          id: addedId,
                          sequence: s.phonemes.length + 1,
                          symbol: cleanSym,
                          ipa: cleanIpa,
                          type,
                          startMs,
                          endMs: Math.max(startMs + 5, s.endMs),
                          timingOrigin: 'manually_verified',
                          confidence: null,
                        };
                        return {...s, phonemes: resequencePhonemes([...s.phonemes, nextPhn])};
                      }),
                    },
              ),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
    if (addedId) get().selectPhoneme(addedId);
  },

  removePhonemeFromSyllable: (lineId, wordId, syllableId, phonemeId) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id !== wordId
                  ? w
                  : {
                      ...w,
                      syllables: w.syllables.map(s =>
                        s.id !== syllableId
                          ? s
                          : {
                              ...s,
                              phonemes: resequencePhonemes(
                                s.phonemes.filter(p => p.id !== phonemeId),
                              ),
                            },
                      ),
                    },
              ),
            },
      ),
    }));
    const updated = finalizeDocumentUpdate({...doc, tracks});
    get().commitChange(updated);
    const nextP =
      updated.tracks[0]?.lines
        .find(l => l.id === lineId)
        ?.words.find(w => w.id === wordId)
        ?.syllables.find(s => s.id === syllableId)
        ?.phonemes[0]?.id ?? null;
    get().selectPhoneme(nextP);
  },

  reorderPhonemeInSyllable: (lineId, wordId, syllableId, index, delta) => {
    const doc = get().document;
    if (!doc) return;
    const tracks = doc.tracks.map(t => ({
      ...t,
      lines: t.lines.map(l =>
        l.id !== lineId
          ? l
          : {
              ...l,
              words: l.words.map(w =>
                w.id !== wordId
                  ? w
                  : {
                      ...w,
                      syllables: w.syllables.map(s => {
                        if (s.id !== syllableId) return s;
                        const targetIdx = index + delta;
                        if (targetIdx < 0 || targetIdx >= s.phonemes.length) return s;
                        const copy = [...s.phonemes];
                        const [moved] = copy.splice(index, 1);
                        if (!moved) return s;
                        copy.splice(targetIdx, 0, moved);
                        return {...s, phonemes: resequencePhonemes(copy)};
                      }),
                    },
              ),
            },
      ),
    }));
    get().commitChange(finalizeDocumentUpdate({...doc, tracks}));
  },
}));
