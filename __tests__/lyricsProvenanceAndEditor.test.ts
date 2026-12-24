jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const {View} = require('react-native');
  return {
    __esModule: true,
    default: {
      View: ({children, ...rest}: any) => React.createElement(View, rest, children),
    },
    useAnimatedStyle: (fn: () => any) => fn(),
    useSharedValue: (val: any) => ({value: val}),
    withTiming: (val: any) => val,
    withRepeat: (val: any) => val,
    cancelAnimation: () => {},
    Easing: {
      inOut: (fn: any) => fn,
      sin: (x: number) => x,
      quad: (x: number) => x,
    },
  };
});

import React from 'react';
import {Pressable, StyleSheet} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {fromLyricsDocumentToCanonical} from '@/features/lyrics/canonical/lyricsJsonParser';
import {LyricsDocument} from '@/features/lyrics/models/lyrics';
import {HomeLyricsScreen} from '@/features/lyrics/screens/HomeLyricsScreen';
import {FullScreenLyricsScreen} from '@/features/lyrics/screens/FullScreenLyricsScreen';
import {LyricsAnimationStudioScreen} from '@/features/lyrics/screens/LyricsAnimationStudioScreen';
import {
  normalizeVisualEffectType,
  VISUAL_EFFECT_OPTIONS,
} from '@/features/visuals/utils/lyricsEnergy';
import {LyricsDetailsScreen} from '@/features/lyrics/screens/LyricsDetailsScreen';
import {LyricsSyncEditorScreen} from '@/features/lyrics/screens/LyricsSyncEditorScreen';
import {SynchronizedLyricsView} from '@/features/lyrics/components/SynchronizedLyricsView';
import {validateCanonicalDocument} from '@/features/lyrics/canonical/lyricsJsonValidator';
import {
  buildLyrqPhonemeDownloadDocument,
  extractSourceRawFile,
} from '@/features/lyrics/services/lyricsPhonemeExportConverter';
import {lyricsDownloadService} from '@/features/lyrics/services/lyricsDownloadService';
import {lyricsLocalStorageService} from '@/features/lyrics/services/lyricsLocalStorageService';
import {LyrqNative} from '@/native/android/LyrqNative';
import {
  buildLyricsProvenanceReport,
  getProviderCapabilitiesCatalog,
} from '@/features/lyrics/services/lyricsProvenanceService';
import {
  isEnglishLyricsText,
  normalizeLyricsFontFamily,
  resolveLyricsFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {DEFAULT_LYRICS_STYLE} from '@/core/constants/defaults';
import {useLyricsEditorStore} from '@/features/lyrics/store/useLyricsEditorStore';
import {switchLyricsDisplayMode} from '@/features/lyrics/synchronization/lyricsModeController';

describe('Lyrics Provenance, Info Page, Read-Only Preview & 4-Level Hierarchical Editor', () => {
  const sampleLrclibDoc: LyricsDocument = {
    id: 'lrclib:424242',
    sourceTrackId: '424242',
    sourceUrl: 'https://lrclib.net/api/get/424242',
    originalFormat: 'LRC',
    originalSyncLevel: 'line',
    originalTimingSource: 'native',
    documentVersion: 1,
    title: 'Starlight Horizon',
    artist: 'Luna Echo',
    album: 'Nocturne',
    durationMs: 215_000,
    provider: 'lrclib',
    syncLevel: 'line',
    timingSource: 'native',
    language: 'en',
    confidence: 0.94,
    plainLyrics: 'Under the moonlight\nWe watch the stars align',
    lines: [
      {index: 0, text: 'Under the moonlight', startTimeMs: 1000, endTimeMs: 4500, confidence: 0.94},
      {index: 1, text: 'We watch the stars align', startTimeMs: 4800, endTimeMs: 9000, confidence: 0.93},
    ],
    retrievedAt: 1734320000000,
  };

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllTimers();
    jest.useRealTimers();
    useLyricsStore.getState().clear();
    useMusicStore.getState().setSession(null);
    useSettingsStore.getState().updateSettings({lyricsDisplayMode: 'word'});
  });

  const extractText = (item: any): string => {
    if (typeof item === 'string' || typeof item === 'number') return String(item);
    if (Array.isArray(item)) return item.map(extractText).join('');
    if (item && item.children) return extractText(item.children);
    return '';
  };

  it('moves Eye icon into FullScreenLyrics hamburger menu and navigates to Info preserving song & position', () => {
    jest.useFakeTimers();
    useLyricsStore.getState().setDocument(sampleLrclibDoc, 'word');
    useLyricsStore.getState().updatePosition(3200, 'word');

    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockRoute = {key: 'FullScreenLyrics', name: 'FullScreenLyrics'} as any;

    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(FullScreenLyricsScreen, {navigation: mockNav, route: mockRoute}),
        );
      });

      // Open hamburger menu first to reveal Eye / Lyrics Information entry
      const menuBtn = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'fullscreen-lyrics-menu');
      expect(menuBtn).toBeTruthy();
      act(() => menuBtn!.props.onPress());

      const eyeBtn = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'fullscreen-lyrics-info-eye');
      expect(eyeBtn).toBeTruthy();
      expect(eyeBtn!.props.accessibilityLabel).toBe('Lyrics Information');

      act(() => {
        eyeBtn!.props.onPress();
      });

      expect(mockNav.navigate).toHaveBeenCalledWith('LyricsDetails');
      expect(useLyricsStore.getState().document?.id).toBe('lrclib:424242');
      expect(useLyricsStore.getState().lastPositionMs).toBe(3200);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
      if (tree) act(() => tree!.unmount());
    }
  });

  it('builds truthful provenance distinguishing provider-supplied vs DashLock-generated levels without fabricating steps', () => {
    // Even if Apple Music app is playing the track, LRCLIB lyrics stay attributed to LRCLIB
    const reportLineMode = buildLyricsProvenanceReport({
      lyricsDoc: sampleLrclibDoc,
      activeDisplayMode: 'line',
    });
    expect(reportLineMode.providerName).toBe('LRCLIB');
    expect(reportLineMode.originalSyncLevel).toBe('line');
    expect(reportLineMode.originalSupplied).toEqual({
      line: true,
      word: false,
      syllable: false,
      phoneme: false,
    });
    // LINE-only mode -> NO fake word/syllable/phoneme steps
    expect(reportLineMode.processingSteps).toEqual([
      'Original line-level timestamps imported from LRCLIB.',
    ]);
    expect(reportLineMode.levelReports.find(r => r.level === 'LINE')?.status).toBe('Source-provided');
    expect(reportLineMode.levelReports.find(r => r.level === 'WORD')?.status).toBe('Not generated');
    expect(reportLineMode.levelReports.find(r => r.level === 'PHONEME')?.status).toBe('Not generated');

    // WORD mode generates estimated words without fabricating syllable or phoneme steps
    const reportWordMode = buildLyricsProvenanceReport({
      lyricsDoc: sampleLrclibDoc,
      activeDisplayMode: 'word',
    });
    expect(reportWordMode.originalSupplied.word).toBe(false);
    expect(reportWordMode.levelReports.find(r => r.level === 'WORD')?.status).toBe(
      'Generated by Lyrq',
    );
    expect(reportWordMode.levelReports.find(r => r.level === 'SYLLABLE')?.status).toBe(
      'Not generated',
    );
    expect(reportWordMode.processingSteps.some(s => s.includes('Estimated word timings'))).toBe(true);
    expect(reportWordMode.processingSteps.some(s => s.includes('Phonemes'))).toBe(false);

    // Verified provider capability catalog matches real integrations honestly
    const caps = getProviderCapabilitiesCatalog();
    const byId = Object.fromEntries(caps.map(c => [c.id, c]));
    expect(byId.lrclib!.line).toBe('supported');
    expect(byId.lrclib!.word).toBe('supported');
    expect(byId.genius!.line).toBe('not_supported');
    expect(byId.lyricsovh!.line).toBe('not_supported');
    expect(byId.apple_music!.syllable).toBe('supported');
    expect(byId.apple_music!.phoneme).toBe('not_provided');
    expect(byId.custom!.phoneme).toBe('unknown');
  });

  it('renders Info page sections A-F, opens read-only Preview via Eye, and Edit opens LyricsSyncEditor', () => {
    useMusicStore.getState().setSession({
      sessionId: 'am_1',
      title: 'Starlight Horizon',
      artist: 'Luna Echo',
      album: 'Nocturne',
      artworkUri: null,
      durationMs: 215_000,
      positionMs: 2200,
      isPlaying: true,
      playbackState: 'playing',
      playbackSpeed: 1,
      packageName: 'com.apple.android.music',
      appName: 'Apple Music',
      canPlay: true,
      canPause: true,
      canSkipNext: true,
      canSkipPrevious: true,
      canSeek: true,
      updatedAt: Date.now(),
    });
    useLyricsStore.getState().setDocument(sampleLrclibDoc, 'word');

    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockRoute = {key: 'LyricsDetails', name: 'LyricsDetails'} as any;

    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(LyricsDetailsScreen, {navigation: mockNav, route: mockRoute}),
        );
      });

      const texts = tree!.root.findAllByType('Text' as any).map(n => extractText(n.children));
      expect(texts.some(t => t.includes('Starlight Horizon'))).toBe(true);
      expect(texts.some(t => t === 'LRCLIB')).toBe(true);
      // Conversion & Provider Capabilities start collapsed by default
      expect(texts.some(t => t.includes('Generated by Lyrq'))).toBe(false);

      const convToggle = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'details-conversion-toggle');
      expect(convToggle).toBeTruthy();
      act(() => convToggle!.props.onPress());
      const expandedTexts = tree!.root.findAllByType('Text' as any).map(n => extractText(n.children));
      expect(expandedTexts.some(t => t.includes('Generated by Lyrq'))).toBe(true);

      // Source tab starts active with Source Preview + Download (no Edit button on Source tab)
      const sourceTabBtn = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'details-tab-source');
      expect(sourceTabBtn).toBeTruthy();
      expect(
        tree!.root
          .findAllByType(Pressable)
          .some(n => n.props.testID === 'converted-lyrics-edit-btn'),
      ).toBe(false);

      // Switch to Lyrq tab -> reveals Converted Lyrics, Eye Preview, Download Lyrq JSON, and Edit Sync
      const lyrqTabBtn = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'details-tab-lyrq');
      expect(lyrqTabBtn).toBeTruthy();
      act(() => lyrqTabBtn!.props.onPress());

      const lyrqTexts = tree!.root.findAllByType('Text' as any).map(n => extractText(n.children));
      expect(lyrqTexts.some(t => t.includes('Converted Lyrics'))).toBe(true);

      // Eye preview opens Read-Only Preview modal without touching original snapshot
      const previewEye = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'converted-lyrics-preview-eye');
      expect(previewEye).toBeTruthy();
      act(() => previewEye!.props.onPress());
      const modal = tree!.root.findByProps({testID: 'converted-lyrics-preview-modal'});
      expect(modal).toBeTruthy();

      // Edit button loads converted canonical doc into LyricsSyncEditor and navigates
      const editBtn = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'converted-lyrics-edit-btn');
      expect(editBtn).toBeTruthy();
      act(() => editBtn!.props.onPress());

      expect(mockNav.navigate).toHaveBeenCalledWith('LyricsSyncEditor', {filePath: undefined});
      const loaded = useLyricsEditorStore.getState().document;
      expect(loaded?.metadata.title).toBe('Starlight Horizon');
      expect(loaded?.processing.originalImportedSnapshot?.provider).toBe('lrclib');
      expect(loaded?.processing.originalImportedSnapshot?.syncLevel).toBe('line');
      expect(loaded?.tracks[0]!.lines[0]!.words.length).toBeGreaterThan(0);
    } finally {
      if (tree) act(() => tree!.unmount());
    }
  });

  it('supports complete 4-level hierarchical editing, pre-save validation, and snapshot preservation', async () => {
    jest.useFakeTimers();
    const canonical = fromLyricsDocumentToCanonical(sampleLrclibDoc, 'downloaded');
    useLyricsStore.getState().setDocument(sampleLrclibDoc, 'line');
    const editor = useLyricsEditorStore;
    editor.getState().loadDocument(canonical, null);

    // 1. LINE level: edit text, add, split, merge, reorder, delete
    const line1Id = canonical.tracks[0]!.lines[0]!.id;
    editor.getState().editLineText(line1Id, 'Under silver moonlight');
    expect(editor.getState().document?.tracks[0]!.lines[0]!.text).toBe('Under silver moonlight');

    editor.getState().addLineAfter(line1Id, 'Extra chorus line');
    expect(editor.getState().document?.tracks[0]!.lines).toHaveLength(3);

    const addedLineId = editor.getState().document!.tracks[0]!.lines[1]!.id;
    editor.getState().reorderLine(addedLineId, -1);
    expect(editor.getState().document?.tracks[0]!.lines[0]!.text).toBe('Extra chorus line');

    editor.getState().deleteLine(addedLineId);
    expect(editor.getState().document?.tracks[0]!.lines).toHaveLength(2);

    editor.getState().splitLine(line1Id);
    expect(editor.getState().document?.tracks[0]!.lines).toHaveLength(3);
    const firstSplitId = editor.getState().document!.tracks[0]!.lines[0]!.id;
    editor.getState().mergeLines(firstSplitId);
    expect(editor.getState().document?.tracks[0]!.lines).toHaveLength(2);

    // 2. WORD level: generate, edit, add, split, merge, reorder, delete
    const activeLineId = editor.getState().document!.tracks[0]!.lines[0]!.id;
    editor.getState().generateWordsForLine(activeLineId);
    expect(editor.getState().document!.tracks[0]!.lines[0]!.words).toHaveLength(3);

    const w0Id = editor.getState().document!.tracks[0]!.lines[0]!.words[0]!.id;
    editor.getState().editWordText(activeLineId, w0Id, 'Beneath');
    expect(editor.getState().document!.tracks[0]!.lines[0]!.text).toContain('Beneath');

    editor.getState().addWordToLine(activeLineId, 'tonight');
    expect(editor.getState().document!.tracks[0]!.lines[0]!.words).toHaveLength(4);
    const addedWId = editor.getState().document!.tracks[0]!.lines[0]!.words[3]!.id;
    editor.getState().removeWordFromLine(activeLineId, addedWId);
    expect(editor.getState().document!.tracks[0]!.lines[0]!.words).toHaveLength(3);

    editor.getState().splitWordInLine(activeLineId, editor.getState().document!.tracks[0]!.lines[0]!.words[2]!.id);
    expect(editor.getState().document!.tracks[0]!.lines[0]!.words).toHaveLength(4);
    editor.getState().mergeWordsInLine(activeLineId, 2);
    expect(editor.getState().document!.tracks[0]!.lines[0]!.words).toHaveLength(3);

    // 3. SYLLABLE & 4. PHONEME editing
    const targetWordId = editor.getState().document!.tracks[0]!.lines[0]!.words[2]!.id;
    editor.getState().generateSyllablesForWord(activeLineId, targetWordId);
    const syl0Id = editor.getState().document!.tracks[0]!.lines[0]!.words[2]!.syllables[0]!.id;
    editor.getState().generatePhonemesForSyllable(activeLineId, targetWordId, syl0Id);
    const phn0 = editor.getState().document!.tracks[0]!.lines[0]!.words[2]!.syllables[0]!.phonemes[0]!;
    editor.getState().editPhonemeDetails(activeLineId, targetWordId, syl0Id, phn0.id, {
      ipa: 'm',
      symbol: 'm',
      type: 'consonant',
    });
    editor.getState().addPhonemeToSyllable(activeLineId, targetWordId, syl0Id, 'uː', 'uː', 'long_vowel');
    const phnsAfterAdd =
      editor.getState().document!.tracks[0]!.lines[0]!.words[2]!.syllables[0]!.phonemes;
    expect(phnsAfterAdd.some(p => p.ipa === 'uː')).toBe(true);

    // Save increments version cleanly and updates active LyricsStore without touching original snapshot
    const savedOk = await editor.getState().saveNow();
    expect(savedOk).toBe(true);
    expect(editor.getState().document?.metadata.documentVersion).toBe(2);
    expect(editor.getState().document?.processing.originalImportedSnapshot?.provider).toBe('lrclib');
    expect(editor.getState().document?.processing.originalImportedSnapshot?.syncLevel).toBe('line');

    // Validation blocks saving corrupt hierarchy timestamps cleanly
    const corrupt = JSON.parse(JSON.stringify(editor.getState().document!));
    corrupt.tracks[0].lines[0].words[0].startMs = 999_999;
    editor.getState().commitChange(corrupt);
    const blockedSave = await editor.getState().saveNow();
    expect(blockedSave).toBe(false);
    expect(editor.getState().saveError).toBeTruthy();

    // Renders LyricsSyncEditorScreen without crash
    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockRoute = {key: 'LyricsSyncEditor', name: 'LyricsSyncEditor'} as any;
    let edTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        edTree = renderer.create(
          React.createElement(LyricsSyncEditorScreen, {navigation: mockNav, route: mockRoute}),
        );
      });
      const edTexts = edTree!.root.findAllByType('Text' as any).map(n => extractText(n.children));
      expect(edTexts.some(t => t.includes('Starlight Horizon'))).toBe(true);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
      if (edTree) act(() => edTree!.unmount());
    }
  });

  it('removes Karaoke/Word Tracking in Studio, renders mode-specific active & completed color labels, and applies them cumulatively to lyrics view', () => {
    useSettingsStore.getState().updateSettings({lyricsDisplayMode: 'word'});
    useSettingsStore.getState().updateLyricsStyle({modeColors: undefined});
    useLyricsStore.getState().setDocument(sampleLrclibDoc, 'word');
    useLyricsStore.getState().updatePosition(3200, 'word'); // Line 0 active, later words

    let studioTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        studioTree = renderer.create(React.createElement(LyricsAnimationStudioScreen));
      });

      const studioTexts = () =>
        studioTree!.root.findAllByType('Text' as any).map(n => extractText(n.children));

      // Karaoke & Word Tracking completely removed from Studio
      expect(studioTexts().some(t => t.includes('Karaoke'))).toBe(false);
      expect(studioTexts().some(t => t.includes('Word Tracking'))).toBe(false);
      expect(studioTexts()).toContain('Apple Music Inspired');
      expect(studioTexts()).toContain('Minimal Lyrics');
      expect(studioTexts()).toContain('Immersive Visual');

      // In WORD mode -> labels say ACTIVE WORD COLOR & COMPLETED WORD LINE COLOR
      expect(studioTexts()).toContain('ACTIVE WORD COLOR');
      expect(studioTexts()).toContain('COMPLETED WORD LINE COLOR');

      // Tap #5EEAD4 active word color swatch -> updates modeColors.word.activeColor
      const wordColorBtn = studioTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.accessibilityLabel === 'ACTIVE WORD COLOR #5EEAD4');
      expect(wordColorBtn).toBeTruthy();
      act(() => wordColorBtn!.props.onPress());
      expect(useSettingsStore.getState().lyricsStyle.modeColors?.word?.activeColor).toBe('#5EEAD4');

      // Tap completed line color swatch #94A3B8
      const wordCompletedBtn = studioTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.accessibilityLabel === 'COMPLETED WORD LINE COLOR Slate');
      expect(wordCompletedBtn).toBeTruthy();
      act(() => wordCompletedBtn!.props.onPress());
      expect(useSettingsStore.getState().lyricsStyle.modeColors?.word?.completedColor).toBe('#94A3B8');

      // Switching to SYLLABLE updates labels dynamically to ACTIVE SYLLABLE COLOR & COMPLETED SYLLABLE LINE COLOR
      act(() => switchLyricsDisplayMode('syllable'));
      expect(studioTexts()).toContain('ACTIVE SYLLABLE COLOR');
      expect(studioTexts()).toContain('COMPLETED SYLLABLE LINE COLOR');

      // Switching to LINE -> ACTIVE LINE COLOR & COMPLETED LINE COLOR
      act(() => switchLyricsDisplayMode('line'));
      expect(studioTexts()).toContain('ACTIVE LINE COLOR');
      expect(studioTexts()).toContain('COMPLETED LINE COLOR');

      // Render SynchronizedLyricsView in WORD mode -> active AND completed words in active line get custom #5EEAD4 color until line finishes!
      let viewTree: renderer.ReactTestRenderer | null = null;
      try {
        act(() => {
          viewTree = renderer.create(
            React.createElement(SynchronizedLyricsView, {
              document: useLyricsStore.getState().document,
              syncState: useLyricsStore.getState().syncState,
              styleSettings: useSettingsStore.getState().lyricsStyle,
              presentation: 'apple_music',
              displayMode: 'word',
            }),
          );
        });
        const spanNodes = viewTree!.root.findAllByType('Text' as any);
        const underSpan = spanNodes.find(s => s.props.children === 'Under');
        expect(underSpan?.props.style?.color).toBe('#5EEAD4');
      } finally {
        if (viewTree) act(() => viewTree!.unmount());
      }
    } finally {
      if (studioTree) act(() => studioTree!.unmount());
      useSettingsStore.getState().updateLyricsStyle({modeColors: undefined});
    }
  });

  it('converts line, word, syllable, and plain sources to Phoneme JSON with exact confidence (1 source / 0 generated)', () => {
    // 1. Line-only source (LRCLIB .lrc) -> LINE = 1, WORD/SYLLABLE/PHONEME = 0
    const lineDoc: LyricsDocument = {
      ...sampleLrclibDoc,
      rawSyncedLyrics: '[00:01.00] Under the moonlight\n[00:05.00] We watch the stars align',
    };
    const fromLine = buildLyrqPhonemeDownloadDocument(lineDoc);
    const fromLineVal = validateCanonicalDocument(fromLine);
    expect(fromLineVal.valid).toBe(true);
    expect(fromLineVal.errors).toEqual([]);
    expect(fromLine.sync.granularity).toBe('phoneme');
    expect(fromLine.processing.conversionSummary).toEqual({
      analyzedSourceLevel: 'line',
      targetLevel: 'phoneme',
      lineConfidence: 1,
      wordConfidence: 0,
      syllableConfidence: 0,
      phonemeConfidence: 0,
    });
    const flLine0 = fromLine.tracks[0]!.lines[0]!;
    expect(flLine0.startMs).toBe(1000);
    expect(flLine0.endMs).toBe(4500);
    expect(flLine0.confidence).toBe(1);
    expect(flLine0.words[0]!.confidence).toBe(0);
    expect(flLine0.words[0]!.timingOrigin).toBe('estimated');
    expect(flLine0.words[0]!.syllables[0]!.confidence).toBe(0);
    expect(flLine0.words[0]!.syllables[0]!.phonemes[0]!.confidence).toBe(0);

    // 2. Word-level source -> LINE = 1, WORD = 1 (source timings kept), SYLLABLE/PHONEME = 0
    const wordDoc: LyricsDocument = {
      id: 'elrc:99',
      title: 'Night Glow',
      artist: 'Prism',
      durationMs: 90_000,
      provider: 'lrclib',
      originalFormat: 'ELRC',
      originalSyncLevel: 'word',
      originalTimingSource: 'native',
      syncLevel: 'word',
      timingSource: 'native',
      language: 'en',
      confidence: 0.9,
      plainLyrics: 'Golden sky',
      lines: [
        {
          index: 0,
          text: 'Golden sky',
          startTimeMs: 2000,
          endTimeMs: 5200,
          timingOrigin: 'provider',
          words: [
            {text: 'Golden', startTimeMs: 2000, endTimeMs: 3900, timingOrigin: 'provider'},
            {text: 'sky', startTimeMs: 3900, endTimeMs: 5200, timingOrigin: 'provider'},
          ],
        },
      ],
      retrievedAt: Date.now(),
    };
    const fromWord = buildLyrqPhonemeDownloadDocument(wordDoc);
    expect(validateCanonicalDocument(fromWord).valid).toBe(true);
    expect(fromWord.processing.conversionSummary).toEqual({
      analyzedSourceLevel: 'word',
      targetLevel: 'phoneme',
      lineConfidence: 1,
      wordConfidence: 1,
      syllableConfidence: 0,
      phonemeConfidence: 0,
    });
    expect(fromWord.tracks[0]!.lines[0]!.words[0]!.startMs).toBe(2000);
    expect(fromWord.tracks[0]!.lines[0]!.words[0]!.endMs).toBe(3900);
    expect(fromWord.tracks[0]!.lines[0]!.words[0]!.confidence).toBe(1);
    expect(fromWord.tracks[0]!.lines[0]!.words[0]!.syllables[0]!.confidence).toBe(0);
    expect(fromWord.tracks[0]!.lines[0]!.words[0]!.syllables[0]!.phonemes[0]!.confidence).toBe(0);

    // 3. Syllable-level source (TTML) -> LINE/WORD/SYLLABLE = 1, only PHONEME = 0
    const sylDoc: LyricsDocument = {
      id: 'liriqo:apple:1',
      title: 'Midnight Echo',
      artist: 'Aurora',
      durationMs: 120_000,
      provider: 'liriqo:apple',
      originalFormat: 'TTML',
      originalSyncLevel: 'syllable',
      originalTimingSource: 'native',
      syncLevel: 'syllable',
      timingSource: 'native',
      language: 'en',
      confidence: 0.96,
      plainLyrics: 'beautiful',
      rawSyncedLyrics: '<tt xml:lang="en"><body><div><p begin="1.0s" end="2.2s"><span>beau</span></p></div></body></tt>',
      lines: [
        {
          index: 0,
          text: 'beautiful',
          startTimeMs: 1000,
          endTimeMs: 2200,
          timingOrigin: 'provider',
          words: [
            {
              text: 'beautiful',
              startTimeMs: 1000,
              endTimeMs: 2200,
              timingOrigin: 'provider',
              syllables: [
                {text: 'beau', startTimeMs: 1000, endTimeMs: 1500, confidence: 0.95, source: 'native', timingOrigin: 'provider'},
                {text: 'ti', startTimeMs: 1500, endTimeMs: 1750, confidence: 0.95, source: 'native', timingOrigin: 'provider'},
                {text: 'ful', startTimeMs: 1750, endTimeMs: 2200, confidence: 0.95, source: 'native', timingOrigin: 'provider'},
              ],
            },
          ],
        },
      ],
      retrievedAt: Date.now(),
    };
    const fromSyl = buildLyrqPhonemeDownloadDocument(sylDoc);
    expect(validateCanonicalDocument(fromSyl).valid).toBe(true);
    expect(fromSyl.processing.conversionSummary).toEqual({
      analyzedSourceLevel: 'syllable',
      targetLevel: 'phoneme',
      lineConfidence: 1,
      wordConfidence: 1,
      syllableConfidence: 1,
      phonemeConfidence: 0,
    });
    const syls = fromSyl.tracks[0]!.lines[0]!.words[0]!.syllables;
    expect(syls[0]!.startMs).toBe(1000);
    expect(syls[0]!.endMs).toBe(1500);
    expect(syls[0]!.confidence).toBe(1);
    expect(syls[1]!.confidence).toBe(1);
    expect(syls[0]!.phonemes.length).toBeGreaterThan(0);
    expect(syls[0]!.phonemes[0]!.confidence).toBe(0);

    // 4. Plain text source -> all generated segments = 0 confidence
    const plainDoc: LyricsDocument = {
      id: 'ovh:1',
      title: 'Plain Song',
      artist: 'Solo',
      durationMs: 12_000,
      provider: 'lyricsovh',
      originalFormat: 'Plain Text',
      originalSyncLevel: 'plain',
      originalTimingSource: 'none',
      syncLevel: 'plain',
      timingSource: 'none',
      language: 'en',
      confidence: 0.8,
      plainLyrics: 'Hello world',
      lines: [{index: 0, text: 'Hello world', startTimeMs: 0, endTimeMs: 0}],
      retrievedAt: Date.now(),
    };
    const fromPlain = buildLyrqPhonemeDownloadDocument(plainDoc);
    expect(validateCanonicalDocument(fromPlain).valid).toBe(true);
    expect(fromPlain.processing.conversionSummary).toEqual({
      analyzedSourceLevel: 'plain',
      targetLevel: 'phoneme',
      lineConfidence: 0,
      wordConfidence: 0,
      syllableConfidence: 0,
      phonemeConfidence: 0,
    });
  });

  it('extracts & downloads source files (.lrc/.ttml/.txt) and converted Phoneme JSON, and renders code preview on Info screen', async () => {
    const rawLrc = '[ar:Luna Echo]\n[ti:Starlight Horizon]\n[00:01.00] Under the moonlight';
    const rawTtml = '<tt xml:lang="en"><body><div><p begin="1.0s" end="4.5s">Under</p></div></body></tt>';

    const lrcDescriptor = extractSourceRawFile({
      ...sampleLrclibDoc,
      rawSyncedLyrics: rawLrc,
    });
    expect(lrcDescriptor?.extension).toBe('lrc');
    expect(lrcDescriptor?.formatLabel).toBe('LRC');
    expect(lrcDescriptor?.content).toBe(rawLrc);
    expect(lrcDescriptor?.isReconstructed).toBe(false);

    const ttmlDescriptor = extractSourceRawFile({
      ...sampleLrclibDoc,
      originalFormat: 'TTML',
      rawSyncedLyrics: rawTtml,
    });
    expect(ttmlDescriptor?.extension).toBe('ttml');
    expect(ttmlDescriptor?.formatLabel).toBe('TTML');

    // Service download methods save Phoneme JSON & raw source via SAF
    const safSpy = jest.spyOn(LyrqNative, 'exportFileWithSaf');
    const docWithRaw: LyricsDocument = {
      ...sampleLrclibDoc,
      rawSyncedLyrics: rawLrc,
    };

    const jsonDownload = await lyricsDownloadService.downloadConvertedPhonemeJson(docWithRaw);
    expect(jsonDownload.filename).toContain('_Phoneme_Lyrq.json');
    expect(jsonDownload.safUri).toContain('mock://saf/');
    expect(jsonDownload.canonical.processing.conversionSummary?.lineConfidence).toBe(1);
    expect(jsonDownload.canonical.processing.conversionSummary?.phonemeConfidence).toBe(0);
    await lyricsLocalStorageService.deleteDocument(jsonDownload.filePath);

    const srcDownload = await lyricsDownloadService.downloadRawSourceFile(docWithRaw);
    expect(srcDownload.descriptor.extension).toBe('lrc');
    expect(srcDownload.safUri).toBe('mock://saf/Luna_Echo_Starlight_Horizon.lrc');
    expect(safSpy).toHaveBeenCalledWith(
      'Luna_Echo_Starlight_Horizon.lrc',
      rawLrc,
      'application/octet-stream',
    );
    safSpy.mockRestore();

    // Render LyricsDetailsScreen -> open Source Code preview modal AND Converted JSON Code tab
    useLyricsStore.getState().setDocument(docWithRaw, 'word');
    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockRoute = {key: 'LyricsDetails', name: 'LyricsDetails'} as any;

    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(LyricsDetailsScreen, {navigation: mockNav, route: mockRoute}),
        );
      });

      const sourcePreviewBtn = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'source-code-preview-btn');
      expect(sourcePreviewBtn).toBeTruthy();
      act(() => sourcePreviewBtn!.props.onPress());

      const sourceModal = tree!.root.findByProps({testID: 'source-code-preview-modal'});
      expect(sourceModal).toBeTruthy();
      const codeTextNode = tree!.root.findByProps({testID: 'source-code-viewer-text'});
      expect(String(codeTextNode.props.children)).toContain('[00:01.00] Under the moonlight');

      // Switch to Lyrq tab -> open Converted Preview Modal -> switch to JSON Code tab
      const lyrqTabBtn = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'details-tab-lyrq');
      expect(lyrqTabBtn).toBeTruthy();
      act(() => lyrqTabBtn!.props.onPress());

      const previewEye = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'converted-lyrics-preview-eye');
      act(() => previewEye!.props.onPress());
      const jsonCodeTab = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'preview-json-code-tab');
      expect(jsonCodeTab).toBeTruthy();
      act(() => jsonCodeTab!.props.onPress());

      const convertedTexts = tree!.root.findAllByType('Text' as any).map(n => extractText(n.children));
      expect(convertedTexts.some(t => t.includes('"confidence": 1'))).toBe(true);
      expect(convertedTexts.some(t => t.includes('"confidence": 0'))).toBe(true);
    } finally {
      if (tree) act(() => tree!.unmount());
    }
  });

  it('defaults to Poppins and applies Raybees globally ONLY to English lyrics across views', () => {
    expect(DEFAULT_LYRICS_STYLE.fontFamily).toBe('poppins');
    expect(useSettingsStore.getState().lyricsStyle.fontFamily).toBe('poppins');

    expect(normalizeLyricsFontFamily('Raybees-Regular')).toBe('raybees');
    expect(normalizeLyricsFontFamily('Poppins-Bold')).toBe('poppins');
    expect(normalizeLyricsFontFamily('SERIF')).toBe('serif');
    expect(normalizeLyricsFontFamily('monospace')).toBe('mono');
    expect(normalizeLyricsFontFamily(undefined)).toBe('poppins');

    // Resolver enforces English-only gating for Poppins and Raybees while handling metadata aliases
    expect(isEnglishLyricsText('Under the moonlight', 'en')).toBe(true);
    expect(isEnglishLyricsText('Under the moonlight', 'unknown')).toBe(true);
    expect(isEnglishLyricsText('Under the moonlight', 'English')).toBe(true);
    expect(isEnglishLyricsText('Under the moonlight', 'und')).toBe(true);
    expect(isEnglishLyricsText('Under the moonlight', 'ta')).toBe(true);
    expect(isEnglishLyricsText('Don’t stop ♪', 'en-US')).toBe(true);
    expect(isEnglishLyricsText('♪', 'en')).toBe(false);
    expect(isEnglishLyricsText('தமிழ் காதல்', 'en')).toBe(false);
    expect(isEnglishLyricsText('तुम ही हो', 'hi')).toBe(false);
    expect(isEnglishLyricsText('君の名は', 'ja')).toBe(false);
    expect(isEnglishLyricsText('사랑해', 'ko')).toBe(false);
    expect(isEnglishLyricsText('Hola mundo', 'es')).toBe(false);

    expect(resolveLyricsFontFamily('poppins', 'Under the moonlight', 'en')).toBe('Poppins-Bold');
    expect(resolveLyricsFontFamily('raybees', 'Under the moonlight', 'en')).toBe('Raybees-Regular');
    expect(resolveLyricsFontFamily('raybees', 'Under the moonlight', 'unknown')).toBe('Raybees-Regular');
    expect(resolveLyricsFontFamily('raybees', 'Under the moonlight', 'ta')).toBe('Raybees-Regular');
    expect(resolveLyricsFontFamily('raybees', 'தமிழ் காதல்', 'ta')).toBeUndefined();
    expect(resolveLyricsFontFamily('raybees', 'तुम ही हो', 'hi')).toBeUndefined();
    expect(resolveLyricsFontFamily('raybees', '君の名は', 'ja')).toBeUndefined();
    expect(resolveLyricsFontFamily('serif', 'தமிழ் காதல்', 'ta')).toBe('serif');

    // Selecting fonts in LyricsAnimationStudio updates global lyricsStyle and renders sample without duplicate effects
    let studioTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        studioTree = renderer.create(React.createElement(LyricsAnimationStudioScreen));
      });
      const referenceGradientButtons = studioTree!.root
        .findAllByType(Pressable)
        .filter(n => n.props.testID === 'studio-effect-reference_gradient');
      expect(referenceGradientButtons).toHaveLength(1);

      const getStudioSampleFont = () => {
        const sampleNode = studioTree!.root.findAll(
          n => n.props.testID === 'studio-font-sample-text',
        )[0];
        return StyleSheet.flatten(sampleNode?.props.style)?.fontFamily;
      };

      const serifBtn = studioTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'studio-font-serif');
      expect(serifBtn).toBeTruthy();
      act(() => serifBtn!.props.onPress());
      expect(useSettingsStore.getState().lyricsStyle.fontFamily).toBe('serif');
      expect(getStudioSampleFont()).toBe('serif');

      const monoBtn = studioTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'studio-font-mono');
      expect(monoBtn).toBeTruthy();
      act(() => monoBtn!.props.onPress());
      expect(useSettingsStore.getState().lyricsStyle.fontFamily).toBe('mono');
      expect(getStudioSampleFont()).toBe('monospace');

      const raybeesBtn = studioTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'studio-font-raybees');
      expect(raybeesBtn).toBeTruthy();
      act(() => raybeesBtn!.props.onPress());
      expect(useSettingsStore.getState().lyricsStyle.fontFamily).toBe('raybees');
      expect(getStudioSampleFont()).toBe('Raybees-Regular');
    } finally {
      if (studioTree) act(() => studioTree!.unmount());
    }

    // Selecting fonts in LyricsAnimationStudio updates lyrics-only font and renders live sample
    let themeTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        themeTree = renderer.create(React.createElement(LyricsAnimationStudioScreen));
      });
      const getStudioSampleFont2 = () => {
        const sampleNode = themeTree!.root.findAll(
          n => n.props.testID === 'studio-font-sample-text',
        )[0];
        return StyleSheet.flatten(sampleNode?.props.style)?.fontFamily;
      };

      const themePoppinsBtn = themeTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'studio-font-poppins');
      expect(themePoppinsBtn).toBeTruthy();
      act(() => themePoppinsBtn!.props.onPress());
      expect(useSettingsStore.getState().lyricsStyle.fontFamily).toBe('poppins');
      expect(getStudioSampleFont2()).toBe('Poppins-Bold');

      const themeRaybeesBtn = themeTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'studio-font-raybees');
      expect(themeRaybeesBtn).toBeTruthy();
      act(() => themeRaybeesBtn!.props.onPress());
      expect(useSettingsStore.getState().lyricsStyle.fontFamily).toBe('raybees');
      expect(getStudioSampleFont2()).toBe('Raybees-Regular');
    } finally {
      if (themeTree) act(() => themeTree!.unmount());
    }

    // English song renders with Raybees-Regular in both SynchronizedLyricsView and FOCUS spotlight
    useLyricsStore.getState().setDocument(sampleLrclibDoc, 'word');
    useLyricsStore.getState().updatePosition(1500, 'word');

    let viewTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        viewTree = renderer.create(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'apple_music',
            displayMode: 'word',
          }),
        );
      });
      const enUnderSpan = viewTree!.root
        .findAllByType('Text' as any)
        .find(n => n.props.children === 'Under');
      expect(enUnderSpan?.props.style?.fontFamily).toBe('Raybees-Regular');
      expect(enUnderSpan?.props.style?.fontWeight).toBe('normal');

      // Non-English song must NOT receive Raybees-Regular
      const tamilDoc: LyricsDocument = {
        ...sampleLrclibDoc,
        id: 'ta_1',
        language: 'ta',
        plainLyrics: 'காதல் மழை',
        lines: [
          {
            index: 0,
            text: 'காதல் மழை',
            startTimeMs: 1000,
            endTimeMs: 4500,
          },
        ],
      };
      useLyricsStore.getState().setDocument(tamilDoc, 'word');
      useLyricsStore.getState().updatePosition(1500, 'word');
      act(() => {
        viewTree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'apple_music',
            displayMode: 'word',
          }),
        );
      });
      const taSpan = viewTree!.root
        .findAllByType('Text' as any)
        .find(n => n.props.children === 'காதல்');
      expect(taSpan?.props.style?.fontFamily).toBeUndefined();
    } finally {
      if (viewTree) act(() => viewTree!.unmount());
      useSettingsStore.getState().updateLyricsStyle({fontFamily: 'poppins'});
    }
  });

  it('uses the five lyric backgrounds including Solid Color across settings and lyric surfaces', () => {
    const labels = VISUAL_EFFECT_OPTIONS.map(o => o.label);
    expect(labels).toEqual([
      'None',
      'Reference Gradient',
      'Album Art Generated',
      'Random',
      'Solid Color',
    ]);
    expect(labels).not.toContain('Aurora');
    expect(labels).not.toContain('Fluid Gradient Flow');
    expect(labels).not.toContain('Moving Grid Lines');
    expect(labels).not.toContain('Solid Color Panels');
    expect(labels).not.toContain('Floating Particles');
    expect(labels).not.toContain('Gradient Waves');
    expect(labels).not.toContain('Gradient Blobs');

    // Every legacy preset migrates to the stable cinematic reference treatment.
    expect(normalizeVisualEffectType('aurora')).toBe('reference_gradient');
    expect(normalizeVisualEffectType('fluid_flow')).toBe('reference_gradient');
    expect(normalizeVisualEffectType('moving_grid')).toBe('reference_gradient');
    expect(normalizeVisualEffectType('not-a-background')).toBe('reference_gradient');
    expect(normalizeVisualEffectType('none')).toBe('none');
    expect(normalizeVisualEffectType('solid_color')).toBe('solid_color');

    // LyricsAnimationStudio exposes the shared background selection including Solid Color.
    let studioBgTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        studioBgTree = renderer.create(React.createElement(LyricsAnimationStudioScreen));
      });
      const studioTexts = () =>
        studioBgTree!.root.findAllByType('Text' as any).map(n => extractText(n.children));
      expect(studioTexts()).toContain('None');
      expect(studioTexts()).toContain('Reference Gradient');
      expect(studioTexts()).toContain('Album Art Generated');
      expect(studioTexts()).toContain('Random');
      expect(studioTexts()).toContain('Solid Color');
      expect(studioTexts()).not.toContain('Aurora');
      expect(studioTexts()).not.toContain('Moving Grid Lines');
      expect(studioTexts()).not.toContain('Fluid Gradient Flow');
      expect(studioTexts()).not.toContain('Floating Particles');
      expect(studioTexts()).not.toContain('Gradient Waves');

      const referenceChip = studioBgTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'studio-effect-reference_gradient');
      expect(referenceChip).toBeTruthy();
      act(() => referenceChip!.props.onPress());
      expect(useSettingsStore.getState().visualEffects.effectType).toBe('reference_gradient');
      expect(
        studioBgTree!.root.findAllByProps({testID: 'music-effects-card-reference_gradient'}).length,
      ).toBeGreaterThanOrEqual(1);

      const randomChip = studioBgTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'studio-effect-random');
      expect(randomChip).toBeTruthy();
    } finally {
      if (studioBgTree) act(() => studioBgTree!.unmount());
    }

    // Both HomeLyricsScreen Card AND FullScreenLyricsScreen use the same atmospheric layer.
    useLyricsStore.getState().setDocument(sampleLrclibDoc, 'word');
    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockHomeRoute = {key: 'HomeLyrics', name: 'HomeLyrics'} as any;
    const mockRoute = {key: 'FullScreenLyrics', name: 'FullScreenLyrics'} as any;
    let cardTree: renderer.ReactTestRenderer | null = null;
    let fsTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        cardTree = renderer.create(
          React.createElement(HomeLyricsScreen, {navigation: mockNav, route: mockHomeRoute}),
        );
        fsTree = renderer.create(
          React.createElement(FullScreenLyricsScreen, {navigation: mockNav, route: mockRoute}),
        );
      });
      expect(cardTree!.root.findByProps({testID: 'music-effects-card-reference_gradient'})).toBeTruthy();
      expect(fsTree!.root.findByProps({testID: 'music-effects-fullscreen-reference_gradient'})).toBeTruthy();

      // None remains mounted as an exact black, effect-free canvas instead of exposing the theme.
      act(() => {
        useSettingsStore.getState().updateVisualEffects({effectType: 'none', enabled: true});
      });
      expect(cardTree!.root.findByProps({testID: 'music-effects-card-none'})).toBeTruthy();
      expect(fsTree!.root.findByProps({testID: 'music-effects-fullscreen-none'})).toBeTruthy();
    } finally {
      if (cardTree) act(() => cardTree!.unmount());
      if (fsTree) act(() => fsTree!.unmount());
      useSettingsStore.getState().updateVisualEffects({effectType: 'reference_gradient', enabled: true});
    }
  });
});
