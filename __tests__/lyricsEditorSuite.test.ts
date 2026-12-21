import {lyricsDiscoveryEngine} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {
  CanonicalLine,
  CanonicalLyricsDocument,
  CanonicalSyllable,
  CanonicalWord,
} from '@/features/lyrics/canonical/canonicalSchema';
import {
  computeSyncStatus,
  fromCanonicalToLyricsDocument,
  fromLyricsDocumentToCanonical,
  parseCanonicalLyricsJson,
} from '@/features/lyrics/canonical/lyricsJsonParser';
import {validateCanonicalDocument} from '@/features/lyrics/canonical/lyricsJsonValidator';
import {LyricsDocument} from '@/features/lyrics/models/lyrics';
import {lyricsDocumentService} from '@/features/lyrics/services/lyricsDocumentService';
import {lyricsDownloadService} from '@/features/lyrics/services/lyricsDownloadService';
import {lyricsExportService} from '@/features/lyrics/services/lyricsExportService';
import {lyricsLocalStorageService} from '@/features/lyrics/services/lyricsLocalStorageService';
import {lyricsSearchService} from '@/features/lyrics/services/lyricsSearchService';
import {generateEstimatedPhonemes} from '@/features/lyrics/services/phonemeGenerationService';
import {
  generateEstimatedSyllableTimings,
  mergeTwoSyllables,
  splitSyllableAtMidpoint,
} from '@/features/lyrics/services/syllableSegmentationService';
import {generateEstimatedWordTimings} from '@/features/lyrics/services/wordSegmentationService';
import {useLyricsEditorStore} from '@/features/lyrics/store/useLyricsEditorStore';

describe('Canonical Lyrics JSON, Storage, Multi-Provider Search & 7-Stage Editor', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  describe('Manual Document Creation, Conversion, Roundtrip & 11-Rule Validation', () => {
    it('creates a canonical manual lyrics document with stable IDs and empty child hierarchies', () => {
      const doc = lyricsDocumentService.createManualDocument({
        title: 'Under the Moonlight',
        artist: 'Luna Echo',
        album: 'Nightfall',
        language: 'en',
        durationMs: 210_000,
        isrc: 'USABC2600001',
        lyricsText: 'Under the moonlight\nI can see the stars\n\nForever in our hearts',
      });

      expect(doc.schemaVersion).toBe('1.0.0');
      expect(doc.documentId).toMatch(/^doc_/);
      expect(doc.metadata.title).toBe('Under the Moonlight');
      expect(doc.metadata.artist).toBe('Luna Echo');
      expect(doc.metadata.provider).toBe('manual');
      expect(doc.metadata.sourceType).toBe('created');
      expect(doc.sync.status).toBe('not_synchronized');
      expect(doc.tracks).toHaveLength(1);
      expect(doc.tracks[0]!.lines).toHaveLength(3);

      const lineIds = new Set(doc.tracks[0]!.lines.map(l => l.id));
      expect(lineIds.size).toBe(3);
      expect(doc.tracks[0]!.lines[0]!.sequence).toBe(1);
      expect(doc.tracks[0]!.lines[0]!.words).toEqual([]);

      const report = validateCanonicalDocument(doc);
      expect(report.valid).toBe(true);
      expect(report.errors).toEqual([]);
    });

    it('converts provider LyricsDocument to Canonical JSON, preserves snapshot, and roundtrips cleanly', () => {
      const providerDoc: LyricsDocument = {
        id: 'prov_1',
        title: 'Starlight',
        artist: 'Muse',
        album: 'Black Holes',
        durationMs: 240_000,
        provider: 'lrclib',
        syncLevel: 'line',
        timingSource: 'native',
        language: 'en',
        confidence: 0.96,
        plainLyrics: 'Far away\nThis ship has taken me',
        lines: [
          {index: 0, text: 'Far away', startTimeMs: 1000, endTimeMs: 4200, confidence: 0.96},
          {index: 1, text: 'This ship has taken me', startTimeMs: 4500, endTimeMs: 8500, confidence: 0.95},
        ],
        retrievedAt: Date.now(),
      };

      const canonical = fromLyricsDocumentToCanonical(providerDoc, 'downloaded');
      expect(canonical.processing.originalImportedSnapshot).toBeDefined();
      expect(canonical.processing.originalImportedSnapshot?.provider).toBe('lrclib');
      expect(canonical.processing.originalImportedSnapshot?.tracks[0]!.lines).toHaveLength(2);
      expect(computeSyncStatus(canonical).status).toBe('line_synchronized');

      const jsonStr = JSON.stringify(canonical, null, 2);
      const reparsed = parseCanonicalLyricsJson(jsonStr);
      expect(reparsed.documentId).toBe(canonical.documentId);
      expect(reparsed.tracks[0]!.lines[0]!.text).toBe('Far away');
      expect(reparsed.tracks[0]!.lines[0]!.startMs).toBe(1000);

      const backToLegacy = fromCanonicalToLyricsDocument(reparsed);
      expect(backToLegacy.title).toBe('Starlight');
      expect(backToLegacy.lines).toHaveLength(2);
      expect(backToLegacy.lines[1]!.endTimeMs).toBe(8500);
    });

    it('enforces validation rules against negative timestamps and child exceeding parent bounds', () => {
      const doc = lyricsDocumentService.createManualDocument({
        title: 'Boundary Test',
        artist: 'Tester',
        lyricsText: 'Under the moonlight',
      });

      const line = doc.tracks[0]!.lines[0]!;
      const badDoc: CanonicalLyricsDocument = {
        ...doc,
        tracks: [
          {
            ...doc.tracks[0]!,
            lines: [
              {
                ...line,
                startMs: 1000,
                endMs: 3000,
                timingOrigin: 'manually_verified',
                words: [
                  {
                    id: 'wrd_bad',
                    sequence: 1,
                    text: 'Under',
                    startMs: -10,
                    endMs: 3500,
                    timingOrigin: 'manually_verified',
                    confidence: null,
                    syllables: [
                      {
                        id: 'syl_bad',
                        sequence: 1,
                        text: 'Un',
                        startMs: 1200,
                        endMs: 4000,
                        stress: 'primary',
                        timingOrigin: 'manually_verified',
                        confidence: null,
                        phonemes: [
                          {
                            id: 'phn_bad',
                            sequence: 1,
                            symbol: 'ʌ',
                            ipa: 'ʌ',
                            type: 'vowel',
                            startMs: 1100,
                            endMs: 4200,
                            timingOrigin: 'estimated',
                            confidence: null,
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };

      const report = validateCanonicalDocument(badDoc);
      expect(report.valid).toBe(false);
      expect(report.errors.some(e => e.includes('negative timestamp'))).toBe(true);
      expect(report.errors.some(e => e.includes('ends after parent line'))).toBe(true);
      expect(report.errors.some(e => e.includes('ends after parent word'))).toBe(true);
      expect(report.errors.some(e => e.includes('exceeds parent syllable'))).toBe(true);
    });
  });

  describe('Stages 2, 4 & 6: Word, Syllable & G2P Phoneme Segmentation', () => {
    it('generates character-weighted word timings marked estimated with null confidence', () => {
      const line: CanonicalLine = {
        id: 'line_1',
        sequence: 1,
        text: 'Under the moonlight',
        startMs: 1000,
        endMs: 4500,
        timingOrigin: 'provider',
        confidence: 0.9,
        words: [],
      };

      const words = generateEstimatedWordTimings(line);
      expect(words.map(w => w.text)).toEqual(['Under', 'the', 'moonlight']);
      expect(words[0]!.startMs).toBe(1000);
      expect(words[words.length - 1]!.endMs).toBe(4500);

      for (let i = 0; i < words.length; i++) {
        const w = words[i]!;
        expect(w.timingOrigin).toBe('estimated');
        expect(w.confidence).toBeNull();
        expect(w.startMs).toBeGreaterThanOrEqual(line.startMs);
        expect(w.endMs).toBeLessThanOrEqual(line.endMs);
        expect(w.endMs).toBeGreaterThan(w.startMs);
        if (i > 0) {
          expect(w.startMs).toBe(words[i - 1]!.endMs);
        }
      }

      // Longest word ("moonlight") gets greater duration than shortest ("the")
      const underDur = words[0]!.endMs - words[0]!.startMs;
      const theDur = words[1]!.endMs - words[1]!.startMs;
      const moonDur = words[2]!.endMs - words[2]!.startMs;
      expect(moonDur).toBeGreaterThan(underDur);
      expect(underDur).toBeGreaterThan(theDur);
    });

    it('generates estimated syllables inside parent word and supports split & merge', () => {
      const word: CanonicalWord = {
        id: 'wrd_1',
        sequence: 1,
        text: 'moonlight',
        startMs: 2647,
        endMs: 4500,
        timingOrigin: 'manually_verified',
        confidence: null,
        syllables: [],
      };

      const syllables = generateEstimatedSyllableTimings(word, 'en');
      expect(syllables.length).toBeGreaterThanOrEqual(2);
      expect(syllables[0]!.startMs).toBe(2647);
      expect(syllables[syllables.length - 1]!.endMs).toBe(4500);
      expect(syllables.every(s => s.timingOrigin === 'estimated' && s.confidence === null)).toBe(true);

      const merged = mergeTwoSyllables(syllables, 0);
      expect(merged).toHaveLength(syllables.length - 1);
      expect(merged[0]!.text).toBe(syllables.map(s => s.text).slice(0, 2).join(''));
      expect(merged[0]!.timingOrigin).toBe('manually_verified');

      const splitAgain = splitSyllableAtMidpoint(merged, 0);
      expect(splitAgain).toHaveLength(merged.length + 1);
      expect(splitAgain[0]!.endMs).toBe(splitAgain[1]!.startMs);
    });

    it('generates IPA G2P phonemes for English ("cat" -> /k/ /æ/ /t/) and Tamil script', () => {
      const enSyl: CanonicalSyllable = {
        id: 'syl_cat',
        sequence: 1,
        text: 'cat',
        startMs: 1000,
        endMs: 1300,
        stress: 'primary',
        timingOrigin: 'manually_verified',
        confidence: null,
        phonemes: [],
      };

      const enPhonemes = generateEstimatedPhonemes(enSyl, 'en');
      expect(enPhonemes.map(p => p.ipa)).toEqual(['k', 'æ', 't']);
      expect(enPhonemes.map(p => p.type)).toEqual(['consonant', 'vowel', 'consonant']);
      expect(enPhonemes[0]!.startMs).toBe(1000);
      expect(enPhonemes[2]!.endMs).toBe(1300);
      expect(enPhonemes.every(p => p.timingOrigin === 'estimated' && p.confidence === null)).toBe(true);

      const taSyl: CanonicalSyllable = {
        id: 'syl_ta',
        sequence: 1,
        text: 'தமிழ்',
        startMs: 2000,
        endMs: 2400,
        stress: 'none',
        timingOrigin: 'estimated',
        confidence: null,
        phonemes: [],
      };
      const taPhonemes = generateEstimatedPhonemes(taSyl, 'ta');
      expect(taPhonemes.length).toBeGreaterThanOrEqual(3);
      expect(taPhonemes.some(p => p.ipa === 't̪')).toBe(true);
      expect(taPhonemes[0]!.startMs).toBe(2000);
      expect(taPhonemes[taPhonemes.length - 1]!.endMs).toBe(2400);
    });
  });

  describe('Editor Store (Undo/Redo, Save, Snapshot Reset) & Local Storage CRUD', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    it('performs local storage CRUD, download, and SAF export cleanly', async () => {
      const manual = lyricsDocumentService.createManualDocument({
        title: 'Skyline',
        artist: 'Aero',
        lyricsText: 'Above the city lights',
      });

      const saved = await lyricsLocalStorageService.saveDocument(manual, 'Created');
      expect(saved.filePath).toContain('Aero');

      const listed = await lyricsLocalStorageService.listAll();
      expect(listed.some(item => item.filePath === saved.filePath && item.title === 'Skyline')).toBe(true);

      const loaded = await lyricsLocalStorageService.loadDocument(saved.filePath);
      expect(loaded?.documentId).toBe(manual.documentId);

      const renamed = await lyricsLocalStorageService.renameDocument(saved.filePath, 'Skyline_Remix');
      expect(renamed?.filename).toBe('Skyline_Remix.json');

      const exported = await lyricsExportService.exportToUserFolder(manual, 'Aero_Skyline');
      expect(exported.uri).toContain('Aero_Skyline.json');

      const deleted = await lyricsLocalStorageService.deleteDocument(renamed!.filePath);
      expect(deleted).toBe(true);

      const downloaded = await lyricsDownloadService.downloadProviderDocument({
        id: 'dl_1',
        title: 'Night Drive',
        artist: 'Synthwave',
        durationMs: 180_000,
        provider: 'lrclib',
        syncLevel: 'line',
        timingSource: 'native',
        language: 'en',
        confidence: 0.9,
        plainLyrics: 'Cruising late tonight',
        lines: [{index: 0, text: 'Cruising late tonight', startTimeMs: 500, endTimeMs: 3200}],
        retrievedAt: Date.now(),
      });
      expect(downloaded.canonical.metadata.sourceType).toBe('downloaded');
      await lyricsLocalStorageService.deleteDocument(downloaded.filePath);
    });

    it('supports Undo/Redo, 7-stage generation, saveNow, and original snapshot reset', async () => {
      const providerDoc: LyricsDocument = {
        id: 'prov_ed_1',
        title: 'Echoes',
        artist: 'Nova',
        durationMs: 150_000,
        provider: 'lrclib',
        syncLevel: 'line',
        timingSource: 'native',
        language: 'en',
        confidence: 0.95,
        plainLyrics: 'Hello moonlight',
        lines: [{index: 0, text: 'Hello moonlight', startTimeMs: 1000, endTimeMs: 4000}],
        retrievedAt: Date.now(),
      };
      const canonical = fromLyricsDocumentToCanonical(providerDoc, 'downloaded');
      const store = useLyricsEditorStore;
      store.getState().loadDocument(canonical, null);

      const lineId = canonical.tracks[0]!.lines[0]!.id;
      store.getState().editLineTime(lineId, 1100, 4200);
      expect(store.getState().document?.tracks[0]!.lines[0]!.startMs).toBe(1100);
      expect(store.getState().undoStack).toHaveLength(1);

      store.getState().generateWordsForLine(lineId);
      const genWords = store.getState().document?.tracks[0]!.lines[0]!.words ?? [];
      expect(genWords.map(w => w.text)).toEqual(['Hello', 'moonlight']);
      expect(store.getState().document?.sync.status).toBe('word_estimated');

      const secondWordId = genWords[1]!.id;
      store.getState().generateSyllablesForWord(lineId, secondWordId);
      const genSyls = store.getState().document?.tracks[0]!.lines[0]!.words[1]!.syllables ?? [];
      expect(genSyls.length).toBeGreaterThanOrEqual(2);
      expect(store.getState().document?.sync.status).toBe('syllable_estimated');

      const firstSylId = genSyls[0]!.id;
      store.getState().generatePhonemesForSyllable(lineId, secondWordId, firstSylId);
      expect(store.getState().document?.sync.status).toBe('phoneme_estimated');

      // Undo restores pre-phoneme state; Redo reapplies it
      store.getState().undo();
      expect(store.getState().document?.sync.status).toBe('syllable_estimated');
      store.getState().redo();
      expect(store.getState().document?.sync.status).toBe('phoneme_estimated');

      // Explicit save clears dirty flag
      await store.getState().saveNow();
      expect(store.getState().isDirty).toBe(false);
      expect(store.getState().filePath).toBeTruthy();

      // Reset to original snapshot restores provider lines & empty child words
      store.getState().resetToOriginalSnapshot();
      const restoredLine = store.getState().document?.tracks[0]!.lines[0]!;
      expect(restoredLine.startMs).toBe(1000);
      expect(restoredLine.endMs).toBe(4000);
      expect(restoredLine.words).toEqual([]);

      jest.clearAllTimers();
    });
  });

  describe('Multi-Provider Concurrent Lyrics Search', () => {
    it('displays every provider card independently including Found, Not Found, Error, and Auth Required', async () => {
      jest.spyOn(lyricsDiscoveryEngine.lrclibProvider, 'search').mockResolvedValue([
        {
          id: 'lrc_hit_1',
          title: 'Under the Moonlight',
          artist: 'Luna Echo',
          album: 'Nightfall',
          durationMs: 210_000,
          provider: 'lrclib',
          syncLevel: 'line',
          syncedLyrics: '[00:01.00] Under the moonlight\n[00:04.50] I can see the stars',
        },
      ]);
      jest.spyOn(lyricsDiscoveryEngine.neteaseProvider, 'search').mockResolvedValue([]);
      jest
        .spyOn(lyricsDiscoveryEngine.lyricsOvhProvider, 'search')
        .mockRejectedValue(new Error('Simulated network failure'));
      jest.spyOn(lyricsDiscoveryEngine.embeddedProvider, 'search').mockResolvedValue([]);

      const progressSnapshots: number[] = [];
      const cards = await lyricsSearchService.searchAllProviders(
        {title: 'Under the Moonlight', artist: 'Luna Echo', durationMs: 210_000},
        snapshot => progressSnapshots.push(snapshot.length),
      );

      expect(progressSnapshots.length).toBeGreaterThanOrEqual(2);
      expect(cards).toHaveLength(7);

      const byId = Object.fromEntries(cards.map(c => [c.providerId, c]));
      expect(byId.lrclib!.status).toBe('found');
      expect(byId.lrclib!.items).toHaveLength(1);
      expect(byId.netease!.status).toBe('not_found');
      expect(byId.netease!.statusMessage).toBe('Not Found in this provider');
      expect(byId.lyricsovh!.status).toBe('network_error');
      expect(['auth_required', 'unsupported']).toContain(byId.genius!.status);
      expect(['auth_required', 'unsupported']).toContain(byId.liriqo!.status);
    });
  });
});
