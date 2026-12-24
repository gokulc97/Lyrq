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
import {FlatList, Pressable, StyleSheet, View} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {fromCanonicalToLyricsDocument, fromLyricsDocumentToCanonical} from '@/features/lyrics/canonical/lyricsJsonParser';
import {parseTtml} from '@/features/lyrics/engine/ttmlParser';
import {appleLyricSides} from '@/features/lyrics/components/appleLyricsLayout';
import {startPreview, stopPreview} from '@/features/lyrics/services/previewTrack';
import {HomeLyricsScreen} from '@/features/lyrics/screens/HomeLyricsScreen';
import {
  buildChatConversation,
  getRevealedSyllableCount,
  getRevealedWordCount,
} from '@/features/lyrics/components/chatConversationModel';
import {KaraokeLineText} from '@/features/lyrics/components/KaraokeLineText';
import {SyllableText} from '@/features/lyrics/components/SyllableText';
import {SynchronizedLyricsView} from '@/features/lyrics/components/SynchronizedLyricsView';
import {FullScreenLyricsScreen} from '@/features/lyrics/screens/FullScreenLyricsScreen';
import {LyricsAnimationStudioScreen} from '@/features/lyrics/screens/LyricsAnimationStudioScreen';
import {LyricsDocument} from '@/features/lyrics/models/lyrics';
import {DEFAULT_LYRICS_STYLE} from '@/core/constants/defaults';
import {lyricsDocumentService} from '@/features/lyrics/services/lyricsDocumentService';
import {updateWordTiming} from '@/features/lyrics/services/lyricsTimingService';
import {
  buildKaraokeLineSpec,
  computeSyllableHighlightFrame,
} from '@/features/lyrics/synchronization/karaokeLineSpec';
import {resolveLyricsHierarchyForDisplay} from '@/features/lyrics/synchronization/lyricsHierarchyResolver';
import {lyricsPlaybackSynchronizer} from '@/features/lyrics/synchronization/lyricsPlaybackSynchronizer';
import {computeSyncState} from '@/features/lyrics/synchronization/syncEngine';
import {allocateProportionalTimings} from '@/features/lyrics/synchronization/timingAllocator';
import {fisheyeCues, orbitCues} from '@/features/lyrics/synchronization/orbitCues';
import {isInterlude, showInterlude} from '@/features/lyrics/synchronization/interlude';
import {lyricInks} from '@/features/lyrics/components/LyricColors';

describe('StandBy Lyrics Panel 4-Mode Sync & Hierarchy Resolver', () => {
  const sampleLineDoc: LyricsDocument = {
    id: 'lrc_line_only',
    title: 'Sweater Weather',
    artist: 'The Neighbourhood',
    durationMs: 240_000,
    provider: 'lrclib',
    syncLevel: 'line',
    timingSource: 'native',
    language: 'en',
    confidence: 0.96,
    plainLyrics: 'Under the moonlight\nOne love, two mouths\nBeautiful cat',
    lines: [
      {index: 0, text: 'Under the moonlight', startTimeMs: 1000, endTimeMs: 4500},
      {index: 1, text: 'One love, two mouths', startTimeMs: 4500, endTimeMs: 8500},
      {index: 2, text: 'Beautiful cat', startTimeMs: 8500, endTimeMs: 11500},
    ],
    retrievedAt: Date.now(),
  };

  afterEach(() => {
    useLyricsStore.getState().clear();
    useSettingsStore.getState().updateSettings({
      lyricsDisplayMode: 'word',
      lyricsPresentation: 'apple_music',
    });
    lyricsPlaybackSynchronizer.reset();
  });

  it('defaults StandBy lyrics display mode to WORD', () => {
    expect(useSettingsStore.getState().lyricsDisplayMode).toBe('word');
  });

  it('distinguishes long instrumental breaks from short breaths and seeks', () => {
    const doc: LyricsDocument = {...sampleLineDoc, lines: [
      {index: 0, text: 'A', startTimeMs: 39000, endTimeMs: 40092},
      {index: 1, text: 'B', startTimeMs: 71650, endTimeMs: 72700},
      {index: 2, text: 'C', startTimeMs: 73100, endTimeMs: 74000},
    ]};
    const wave = (ms: number) => showInterlude(doc, computeSyncState(doc, ms).lineIndex, ms);
    expect(wave(0)).toBe(true);
    expect(wave(40095)).toBe(false);
    expect(wave(63000)).toBe(true);
    expect(wave(71650)).toBe(false);
    expect(wave(73000)).toBe(false);
    expect(wave(75000)).toBe(true);
    expect(wave(39500)).toBe(false);
    expect(showInterlude({...doc, syncLevel: 'plain'}, -1, 0)).toBe(false);
    for (const text of ['♪', '♪ ♪', '♫', '🎵', '...', '[Instrumental]', '']) {
      expect(isInterlude({text})).toBe(true);
    }
    expect(isInterlude({text: '♪ Music ♪'})).toBe(false);
    expect(isInterlude({text: 'Music'})).toBe(false);
    expect(isInterlude({text: 'இசை'})).toBe(false);
  });

  it('keeps color matches on whole words and preserves Tamil character offsets', () => {
    const phrase = 'Black and YELLOW! scared, red, மஞ்சள் நீலம் blueberry';
    const hits = lyricInks(phrase);
    expect(hits.map(hit => phrase.slice(hit.start, hit.end))).toEqual(
      ['Black', 'YELLOW', 'red', 'மஞ்சள்', 'நீலம்'],
    );
    expect(hits[1]!.ink.color).toBe('#FFDE21');
    expect(hits[3]!.ink.color).toBe(hits[1]!.ink.color);
    expect(hits[0]!.ink.textShadowRadius).toBeGreaterThan(0);
  });

  it('replaces a musical cue with three dots and leaves it out of the chat history', () => {
    const document: LyricsDocument = {...sampleLineDoc, lines: [
      {...sampleLineDoc.lines[0]!, text: 'Hello'},
      {...sampleLineDoc.lines[1]!, text: '♪'},
      {...sampleLineDoc.lines[2]!, text: 'Goodbye'},
    ]};
    useMusicStore.getState().setSession(null);
    useLyricsStore.getState().setDocument(document, 'word');
    useLyricsStore.getState().updatePosition(6000, 'word');
    for (const presentation of ['chat_messages', 'active_word', 'poster', 'apple_music',
      'classic_karaoke', 'fullscreen_immersive', 'minimal_centered'] as const) {
      let tree: renderer.ReactTestRenderer;
      act(() => {
        tree = renderer.create(React.createElement(SynchronizedLyricsView, {
          document, styleSettings: DEFAULT_LYRICS_STYLE, presentation, displayMode: 'word',
        }));
      });
      try {
        const wave = tree!.root.findByProps({testID: 'lyric-wave'});
        expect(React.Children.count(wave.props.children)).toBe(3);
        if (presentation === 'chat_messages') {
          const list = () => tree!.root.findByType(FlatList).props.data;
          expect(list().map((item: {lineIndex: number}) => item.lineIndex)).toEqual([0]);
          act(() => useLyricsStore.getState().updatePosition(9200, 'word'));
          expect(list().map((item: {lineIndex: number}) => item.lineIndex)).toEqual([2, 0]);
          expect(tree!.root.findAllByProps({testID: 'lyric-wave'})).toHaveLength(0);
          act(() => useLyricsStore.getState().updatePosition(6000, 'word'));
        }
      } finally {
        act(() => tree!.unmount());
      }
    }
  });

  it('uses whole lines or one shared word timeline for all finer Orbit modes', () => {
    expect(orbitCues(sampleLineDoc, 'line')).toEqual(sampleLineDoc.lines.map(line => ({
      text: line.text, startMs: line.startTimeMs, endMs: line.endTimeMs,
    })));
    const words = orbitCues(sampleLineDoc, 'word');
    expect(words.slice(0, 3)).toEqual([
      {text: 'Under', startMs: 1000, endMs: 2029},
      {text: 'the', startMs: 2029, endMs: 2647},
      {text: 'moonlight', startMs: 2647, endMs: 4500},
    ]);
    expect(orbitCues(sampleLineDoc, 'syllable')).toBe(words);
    expect(orbitCues(sampleLineDoc, 'phoneme')).toBe(words);
    expect(sampleLineDoc.lines[0]?.words).toBeUndefined();
  });

  it('keeps Tamil words intact, orders overlapping cues, and preserves instrumental lines', () => {
    const doc: LyricsDocument = {...sampleLineDoc, language: 'ta', syncLevel: 'syllable', lines: [
      {index: 0, text: 'மழை வரும்', startTimeMs: 0, endTimeMs: 3000, words: [
        {text: 'மழை', startTimeMs: 0, endTimeMs: 1430, syllables: [
          {text: 'ம', startTimeMs: 0, endTimeMs: 470, source: 'native', confidence: 1},
          {text: 'ழை', startTimeMs: 470, endTimeMs: 1430, source: 'native', confidence: 1},
        ]},
        {text: 'வரும்', startTimeMs: 1570, endTimeMs: 3000},
      ]},
      {index: 1, text: 'Oh!', startTimeMs: 870, endTimeMs: 1500},
      {index: 2, text: '♪ ♪', startTimeMs: 3100, endTimeMs: 6500, isInstrumental: true},
      {index: 3, text: 'Empty', startTimeMs: 6600, endTimeMs: 6600},
    ]};
    expect(orbitCues(doc, 'phoneme')).toEqual([
      {text: 'மழை', startMs: 0, endMs: 1430},
      {text: 'Oh!', startMs: 870, endMs: 1500},
      {text: 'வரும்', startMs: 1570, endMs: 3000},
      {text: '♪ ♪', startMs: 3100, endMs: 6500},
    ]);
  });

  it('starts a fresh Fisheye phrase per line and retains the original word boundaries', () => {
    const words = fisheyeCues(sampleLineDoc, 'word');
    expect(words.filter(c => c.phraseStart).map(c => c.text)).toEqual(['Under', 'One', 'Beautiful']);
    expect(words.map(({text, startMs, endMs}) => ({text, startMs, endMs})))
      .toEqual(orbitCues(sampleLineDoc, 'word'));
    expect(fisheyeCues(sampleLineDoc, 'line')).toEqual(orbitCues(sampleLineDoc, 'line'));
    expect(fisheyeCues(sampleLineDoc, 'syllable')).toBe(words);
    expect(sampleLineDoc.lines[0]?.words).toBeUndefined();
  });

  it('keeps Tamil shaping intact and uses provider syllable times for Fisheye emphasis', () => {
    const doc: LyricsDocument = {...sampleLineDoc, language: 'ta', syncLevel: 'syllable', lines: [
      {index: 0, text: 'மழை', startTimeMs: 0, endTimeMs: 950, words: [
        {text: 'மழை', startTimeMs: 0, endTimeMs: 950, syllables: [
          {text: 'ம', startTimeMs: 0, endTimeMs: 310, source: 'native', confidence: 1},
          {text: 'ழை', startTimeMs: 310, endTimeMs: 950, source: 'native', confidence: 1},
        ]},
      ]},
    ]};
    expect(fisheyeCues(doc, 'syllable')).toEqual([
      {text: 'மழை', phraseStart: true, startMs: 0, endMs: 950, beatsMs: [310]},
    ]);
  });

  it.each(['orbit', 'fisheye', 'fisheye_visual'] as const)('keeps untimed %s lyrics available for manual scrolling', presentation => {
    const document = {...sampleLineDoc, syncLevel: 'plain' as const};
    expect(orbitCues(document, 'word')).toEqual([]);
    let tree!: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(React.createElement(SynchronizedLyricsView, {
        document, presentation, displayMode: 'word', styleSettings: DEFAULT_LYRICS_STYLE,
      }));
    });
    try {
      const fields = tree.root.findAllByType('Text' as any).map(field => field.props.children);
      expect(fields).toEqual(expect.arrayContaining(document.lines.map(line => line.text)));
    } finally {
      act(() => tree.unmount());
    }
  });

  it('allocates exact integer millisecond durations matching parent sum and bounds', () => {
    // Under (5), the (3), moonlight (9) => totalWeight = 17 over 3500ms (1000..4500)
    const intervals = allocateProportionalTimings([5, 3, 9], 1000, 4500);
    expect(intervals).toEqual([
      {startTimeMs: 1000, endTimeMs: 2029},
      {startTimeMs: 2029, endTimeMs: 2647},
      {startTimeMs: 2647, endTimeMs: 4500},
    ]);
    const totalDur = intervals.reduce((acc, s) => acc + (s.endTimeMs - s.startTimeMs), 0);
    expect(totalDur).toBe(3500);
    expect(intervals[intervals.length - 1]!.endTimeMs).toBe(4500);
  });

  it('derives estimated words from line timings in WORD mode while preserving punctuation and spacing', () => {
    const res = resolveLyricsHierarchyForDisplay(sampleLineDoc, 'word');
    expect(res.hasEstimatedTimings).toBe(true);
    expect(res.provenanceSummary).toBe('estimated');
    expect(res.modeUnavailableReason).toBeNull();

    const line0 = res.resolvedDoc!.lines[0]!;
    expect(line0.words?.map(w => w.text)).toEqual(['Under', 'the', 'moonlight']);
    expect(line0.words?.[0]).toMatchObject({
      startTimeMs: 1000,
      endTimeMs: 2029,
      timingOrigin: 'estimated',
      confidence: null,
    });
    expect(line0.words?.[2]?.endTimeMs).toBe(4500);

    const line1 = res.resolvedDoc!.lines[1]!;
    expect(line1.words?.map(w => w.text)).toEqual(['One', 'love,', 'two', 'mouths']);
  });

  it('derives estimated syllables and IPA phonemes cleanly in SYLLABLE and PHONEME modes', () => {
    const sylRes = resolveLyricsHierarchyForDisplay(sampleLineDoc, 'syllable');
    expect(sylRes.hasEstimatedTimings).toBe(true);
    const beautifulWord = sylRes.resolvedDoc!.lines[2]!.words![0]!;
    expect(beautifulWord.syllables?.length).toBeGreaterThanOrEqual(2);
    expect(beautifulWord.syllables?.[0]?.startTimeMs).toBe(beautifulWord.startTimeMs);
    expect(
      beautifulWord.syllables?.[beautifulWord.syllables.length - 1]?.endTimeMs,
    ).toBe(beautifulWord.endTimeMs);
    expect(
      beautifulWord.syllables?.every(s => s.source === 'estimated' && s.confidence === null),
    ).toBe(true);

    const phnRes = resolveLyricsHierarchyForDisplay(sampleLineDoc, 'phoneme');
    expect(phnRes.hasEstimatedTimings).toBe(true);
    const catWord = phnRes.resolvedDoc!.lines[2]!.words![1]!;
    const catPhonemes = catWord.syllables?.flatMap(s => s.phonemes ?? []) ?? [];
    expect(catPhonemes.map(p => p.ipa)).toEqual(['k', 'æ', 't']);
    expect(catPhonemes[0]?.startTimeMs).toBe(catWord.startTimeMs);
    expect(catPhonemes[catPhonemes.length - 1]?.endTimeMs).toBe(catWord.endTimeMs);
    expect(catPhonemes.every(p => p.timingOrigin === 'estimated' && p.confidence === null)).toBe(true);
  });

  it('reports unavailable mode cleanly for plain unsynchronized lyrics in WORD/SYLLABLE/PHONEME modes', () => {
    const plainDoc: LyricsDocument = {
      ...sampleLineDoc,
      id: 'plain_only',
      syncLevel: 'plain',
      timingSource: 'none',
      lines: [
        {index: 0, text: 'Line without timestamps', startTimeMs: 0, endTimeMs: 0},
      ],
    };

    expect(resolveLyricsHierarchyForDisplay(plainDoc, 'line').modeUnavailableReason).toBeNull();
    expect(resolveLyricsHierarchyForDisplay(plainDoc, 'word').modeUnavailableReason).toBeTruthy();
    expect(resolveLyricsHierarchyForDisplay(plainDoc, 'syllable').modeUnavailableReason).toBeTruthy();
    expect(resolveLyricsHierarchyForDisplay(plainDoc, 'phoneme').modeUnavailableReason).toBeTruthy();
  });

  it('synchronizes all four modes against real playback position and switches cleanly without resetting position', () => {
    const store = useLyricsStore.getState();
    store.setDocument(sampleLineDoc, 'word');

    // Playback inside "moonlight" (2647..4500) of line 0
    store.updatePosition(3000, 'word');
    expect(useLyricsStore.getState().lastPositionMs).toBe(3000);
    expect(useLyricsStore.getState().syncState.lineIndex).toBe(0);
    expect(useLyricsStore.getState().syncState.wordIndex).toBe(2);

    // Switch to SYLLABLE without changing positionMs -> immediately highlights active syllable
    store.recomputeForMode('syllable');
    expect(useLyricsStore.getState().lastPositionMs).toBe(3000);
    expect(useLyricsStore.getState().syncState.lineIndex).toBe(0);
    expect(useLyricsStore.getState().syncState.wordIndex).toBe(2);
    expect(useLyricsStore.getState().syncState.syllableIndex).toBeGreaterThanOrEqual(0);

    // Switch to PHONEME without changing positionMs -> immediately highlights active phoneme
    store.recomputeForMode('phoneme');
    expect(useLyricsStore.getState().lastPositionMs).toBe(3000);
    expect(useLyricsStore.getState().syncState.phonemeIndex).toBeGreaterThanOrEqual(0);

    // Switch to LINE without changing positionMs
    store.recomputeForMode('line');
    expect(useLyricsStore.getState().lastPositionMs).toBe(3000);
    expect(useLyricsStore.getState().syncState.lineIndex).toBe(0);
    expect(useLyricsStore.getState().syncState.wordIndex).toBe(-1);

    // Verify completed-line handling during inter-line gap (single-line doc at 5000ms after 4500ms end)
    const singleLineDoc: LyricsDocument = {
      ...sampleLineDoc,
      lines: [sampleLineDoc.lines[0]!],
    };
    const resolvedSingle = resolveLyricsHierarchyForDisplay(singleLineDoc, 'word').resolvedDoc;
    const gapState = computeSyncState(resolvedSingle, 5000);
    expect(gapState.wordIndex).toBe(3); // All 3 words treated as completed (idx < 3)
  });

  it('preserves manually corrected child timings with needsReview=true when parent timing changes, and preserves phonemes in Canonical->Display conversion', () => {
    const manual = lyricsDocumentService.createManualDocument({
      title: 'Manual Song',
      artist: 'Composer',
      lyricsText: 'Cat sings',
    });
    const lineId = manual.tracks[0]!.lines[0]!.id;
    manual.tracks[0]!.lines[0]!.startMs = 1000;
    manual.tracks[0]!.lines[0]!.endMs = 4000;
    manual.tracks[0]!.lines[0]!.timingOrigin = 'manually_verified';
    manual.tracks[0]!.lines[0]!.words = [
      {
        id: 'w_cat',
        sequence: 1,
        text: 'Cat',
        startMs: 1000,
        endMs: 2200,
        timingOrigin: 'manually_verified',
        confidence: null,
        syllables: [
          {
            id: 's_cat',
            sequence: 1,
            text: 'Cat',
            startMs: 1100,
            endMs: 2050,
            stress: 'primary',
            timingOrigin: 'manually_verified',
            confidence: null,
            phonemes: [
              {
                id: 'p_k',
                sequence: 1,
                symbol: 'k',
                ipa: 'k',
                type: 'consonant',
                startMs: 1100,
                endMs: 1400,
                timingOrigin: 'manually_verified',
                confidence: null,
              },
            ],
          },
        ],
      },
    ];

    // Resize parent word boundary -> must preserve manually verified syllable timestamps and set needsReview=true
    const afterWordEdit = updateWordTiming(manual, lineId, 'w_cat', 1200, 1900);
    const updatedSyl = afterWordEdit.tracks[0]!.lines[0]!.words[0]!.syllables[0]!;
    expect(updatedSyl.startMs).toBe(1100);
    expect(updatedSyl.endMs).toBe(2050);
    expect(updatedSyl.needsReview).toBe(true);

    // Converting Canonical JSON to LyricsDocument preserves phonemes cleanly
    const legacy = fromCanonicalToLyricsDocument(manual);
    expect(legacy.lines[0]?.words?.[0]?.syllables?.[0]?.phonemes?.[0]?.ipa).toBe('k');
  });

  it('renders HomeLyricsScreen with Details icon, inline FullScreen expand, and 3-mode sync cycling (LINE/WORD/SYLLABLE)', () => {
    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockRoute = {key: 'HomeLyrics', name: 'HomeLyrics'} as any;

    const extractText = (item: any): string => {
      if (typeof item === 'string' || typeof item === 'number') return String(item);
      if (Array.isArray(item)) return item.map(extractText).join('');
      if (item && item.children) return extractText(item.children);
      return '';
    };

    useLyricsStore.getState().setDocument(sampleLineDoc, 'word');
    useLyricsStore.getState().updatePosition(3000, 'word');

    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(HomeLyricsScreen, {navigation: mockNav, route: mockRoute}),
        );
      });

      const allTexts = () =>
        tree!.root.findAllByType('Text' as any).map(node => extractText(node.children));

      // Details icon moved into player sync box still opens LyricsDetails
      const detailsBtn = tree!.root
        .findAllByType(Pressable)
        .find(p => p.props.testID === 'home-lyrics-details-icon');
      expect(detailsBtn).toBeTruthy();
      act(() => detailsBtn!.props.onPress());
      expect(mockNav.navigate).toHaveBeenCalledWith('LyricsDetails');

      // Expand button smoothly expands Lyrics card in-place instead of navigating away
      const expandPressable = tree!.root
        .findAllByType(Pressable)
        .find(p => p.props.testID === 'home-lyrics-fullscreen-btn');
      expect(expandPressable).toBeTruthy();
      act(() => expandPressable!.props.onPress());
      expect(tree!.root.findByProps({testID: 'home-expanded-lyrics-overlay'})).toBeTruthy();
      const collapseLyricsBtn = tree!.root.findByProps({testID: 'home-lyrics-collapse-btn'});
      act(() => collapseLyricsBtn.props.onPress());
      expect(tree!.root.findAllByProps({testID: 'home-expanded-lyrics-overlay'})).toHaveLength(0);

      // WORD mode renders natural typography
      expect(allTexts()).toContain('Under the moonlight');
      expect(allTexts()).toContain('One love, two mouths');

      // Cycle presentation sync modes through LyricsModeController (no phoneme presentation switch)
      const {switchLyricsDisplayMode, cycleNextSyncMode} = require('@/features/lyrics/synchronization/lyricsModeController');
      act(() => switchLyricsDisplayMode(cycleNextSyncMode('word')));
      expect(useSettingsStore.getState().lyricsDisplayMode).toBe('syllable');

      act(() => switchLyricsDisplayMode(cycleNextSyncMode('syllable')));
      expect(useSettingsStore.getState().lyricsDisplayMode).toBe('line');

      act(() => switchLyricsDisplayMode(cycleNextSyncMode('line')));
      expect(useSettingsStore.getState().lyricsDisplayMode).toBe('word');
    } finally {
      if (tree) {
        act(() => {
          tree!.unmount();
        });
      }
    }

    // 3. FullScreenLyricsScreen opens icon-based top bar + Hamburger menu without phoneme sync switch
    let fullScreenTree: renderer.ReactTestRenderer | null = null;
    const mockFullNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockFullRoute = {key: 'FullScreenLyrics', name: 'FullScreenLyrics'} as any;
    try {
      act(() => {
        fullScreenTree = renderer.create(
          React.createElement(FullScreenLyricsScreen, {navigation: mockFullNav, route: mockFullRoute}),
        );
      });
      const menuBtn = fullScreenTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'fullscreen-lyrics-menu');
      expect(menuBtn).toBeTruthy();
      act(() => menuBtn!.props.onPress());

      const lyricsExpander = fullScreenTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'fullscreen-menu-lyrics-mode-expander');
      expect(lyricsExpander).toBeTruthy();
      expect(extractText(lyricsExpander!.children)).toContain('WORD');
      act(() => lyricsExpander!.props.onPress());

      // Tap SYLLABLE chip -> updates shared store state
      const sylChip = fullScreenTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'menu-sync-mode-syllable');
      expect(sylChip).toBeTruthy();
      act(() => sylChip!.props.onPress());
      expect(useSettingsStore.getState().lyricsDisplayMode).toBe('syllable');

      // PHONEME chip is removed from presentation mode selector
      const phnChip = fullScreenTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'menu-sync-mode-phoneme');
      expect(phnChip).toBeUndefined();
    } finally {
      if (fullScreenTree) {
        act(() => fullScreenTree!.unmount());
      }
    }
  });

  it('highlights complete words uniformly in WORD mode, retains cumulative brightness in SYLLABLE/PHONEME, and recalculates on backward seek', () => {
    const resolvedWord = resolveLyricsHierarchyForDisplay(sampleLineDoc, 'word').resolvedDoc!;
    const wordSpec = buildKaraokeLineSpec(resolvedWord.lines[0]!, 'word');
    expect(wordSpec.fullText).toBe('Under the moonlight');
    expect(wordSpec.ranges.map(r => r.text)).toEqual(['Under', 'the', 'moonlight']);
    for (const r of wordSpec.ranges) {
      expect(wordSpec.fullText.slice(r.startChar, r.endChar)).toBe(r.text);
    }

    const resolved = resolveLyricsHierarchyForDisplay(sampleLineDoc, 'syllable').resolvedDoc!;
    const spec = buildKaraokeLineSpec(resolved.lines[2]!, 'syllable'); // "Beautiful cat"

    expect(spec.fullText).toBe('Beautiful cat');
    expect(spec.fullText).not.toContain('-');
    expect(spec.ranges.length).toBeGreaterThanOrEqual(3);

    for (const r of spec.ranges) {
      expect(spec.fullText.slice(r.startChar, r.endChar)).toBe(r.text);
      expect(r.endMs).toBeGreaterThanOrEqual(r.startMs);
    }

    // Verify 0% -> 25% -> 50% -> 75% -> 100% progress + persistent completed state (never dims back!)
    const range = {startMs: 1000, endMs: 1400};
    expect(computeSyllableHighlightFrame(range, 900)).toEqual({
      state: 'upcoming',
      progress: 0,
    });
    expect(computeSyllableHighlightFrame(range, 1100).progress).toBeCloseTo(0.25, 2);
    expect(computeSyllableHighlightFrame(range, 1200).progress).toBeCloseTo(0.5, 2);
    expect(computeSyllableHighlightFrame(range, 1300).progress).toBeCloseTo(0.75, 2);
    expect(computeSyllableHighlightFrame(range, 1400)).toEqual({
      state: 'completed',
      progress: 1,
    });
    expect(computeSyllableHighlightFrame(range, 3400)).toEqual({
      state: 'completed',
      progress: 1,
    });
    // Seeking backwards below range startMs un-highlights cleanly!
    expect(computeSyllableHighlightFrame(range, 950)).toEqual({
      state: 'upcoming',
      progress: 0,
    });

    // Verify WORD mode lights COMPLETE active word at 1ms into word + keeps completed words #FFFFFF + zero View boxes
    let kTree: renderer.ReactTestRenderer | null = null;
    try {
      // "the" spans 2029..2647ms; test right at 2035ms (beginning of "the") -> whole word "the" glows bright #FFFFFF!
      act(() => {
        kTree = renderer.create(
          React.createElement(KaraokeLineText, {
            line: resolvedWord.lines[0]!,
            granularity: 'word',
            isActive: true,
            isPast: false,
            fontSize: 24,
            lineSpacing: 1.24,
            textAlign: 'center',
            enableGlow: true,
            basePositionMs: 2035,
            baseUpdatedAtMs: 0,
            isPlaying: false,
            playbackSpeed: 1,
            fallbackPositionMs: 2035,
          }),
        );
      });
      expect(kTree!.root.findAllByType('View' as any)).toHaveLength(0);
      const childSpans = kTree!.root.findAllByType('Text' as any).slice(1);
      const underSpan = childSpans.find(s => s.props.children === 'Under');
      const theSpan = childSpans.find(s => s.props.children === 'the');
      const moonlightSpan = childSpans.find(s => s.props.children === 'moonlight');
      expect(underSpan?.props.style?.color).toBe('#FFFFFF');
      expect(theSpan?.props.style?.color).toBe('#FFFFFF');
      expect(theSpan?.props.style?.textShadowRadius).toBe(10);
      expect(moonlightSpan?.props.style?.color).toBe('rgba(255, 255, 255, 0.30)');

      // Backward seek to 1100ms (inside "Under") -> "the" returns cleanly to dim grey!
      act(() => {
        kTree!.update(
          React.createElement(KaraokeLineText, {
            line: resolvedWord.lines[0]!,
            granularity: 'word',
            isActive: true,
            isPast: false,
            fontSize: 24,
            lineSpacing: 1.24,
            textAlign: 'center',
            enableGlow: true,
            basePositionMs: 1100,
            baseUpdatedAtMs: 0,
            isPlaying: false,
            playbackSpeed: 1,
            fallbackPositionMs: 1100,
          }),
        );
      });
      const backwardSpans = kTree!.root.findAllByType('Text' as any).slice(1);
      expect(backwardSpans.find(s => s.props.children === 'Under')?.props.style?.color).toBe('#FFFFFF');
      expect(backwardSpans.find(s => s.props.children === 'the')?.props.style?.color).toBe(
        'rgba(255, 255, 255, 0.30)',
      );
    } finally {
      if (kTree) {
        act(() => {
          kTree!.unmount();
        });
      }
    }

    // Verify PHONEME mode cumulative bright white highlighting without borders/boxes/pills
    const resolvedPhn = resolveLyricsHierarchyForDisplay(sampleLineDoc, 'phoneme').resolvedDoc!;
    const catWord = resolvedPhn.lines[2]!.words![1]!; // "cat" (/k/ /æ/ /t/)
    const catPhns = catWord.syllables![0]!.phonemes!;
    const midSecondPhn = Math.round((catPhns[1]!.startTimeMs + catPhns[1]!.endTimeMs) / 2);

    let phnTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        phnTree = renderer.create(
          React.createElement(SyllableText, {
            word: catWord,
            isActiveLine: true,
            isPastLine: false,
            isActiveWord: true,
            isCompletedWordInLine: false,
            activeSyllableIndex: 0,
            activePhonemeIndex: 1,
            phonemeProgress: 0.5,
            currentPositionMs: midSecondPhn,
            isLightTheme: false,
            fontSize: 22,
            enableGlow: true,
          }),
        );
      });
      const views = phnTree!.root.findAllByType('View' as any);
      // Only alignment slot wrapper, zero borderWidth or pill backgroundColor!
      views.forEach(v => {
        expect(v.props.style?.borderWidth).toBeUndefined();
        expect(v.props.style?.backgroundColor).toBeUndefined();
      });
      const joinText = (node: any): string => {
        const ch = node.children ?? node.props?.children;
        if (typeof ch === 'string' || typeof ch === 'number') return String(ch);
        if (Array.isArray(ch)) return ch.map((c: any) => (typeof c === 'string' || typeof c === 'number' ? String(c) : joinText(c))).join('');
        return '';
      };
      const textLeaves = phnTree!.root
        .findAllByType('Text' as any)
        .filter(t => /^\/[^/]+\/$/.test(joinText(t)));
      expect(textLeaves.map(t => joinText(t))).toEqual(['/k/', '/æ/', '/t/']);
      // /k/ completed stays bright white; /æ/ active has glow; /t/ upcoming is dimmed
      expect(textLeaves[0]!.props.style?.color).toBe('#FFFFFF');
      expect(textLeaves[1]!.props.style?.color).toBe('#FFFFFF');
      expect(textLeaves[1]!.props.style?.textShadowRadius).toBeGreaterThan(0);
      expect(textLeaves[2]!.props.style?.color).toBe('rgba(255, 255, 255, 0.30)');
    } finally {
      if (phnTree) {
        act(() => phnTree!.unmount());
      }
    }
  });

  it('keeps TTML voices together through import, export and timing changes', () => {
    const track = parseTtml(`
      <p begin="0s" end="2s" ttm:agent="v1">One</p>
      <p begin="2s" end="4s" ttm:agent="#v2">Two</p>
      <p begin="4s" end="6s" ttm:agent="v2">Three</p>
      <p begin="6s" end="8s" ttm:agent="v1">Four</p>
      <p begin="8s" end="9s" ttm:role="x-bg">Echo</p>
      <p begin="9s" end="12s" tts:textAlign="right">Outro</p>
    `);
    const restored = fromCanonicalToLyricsDocument(fromLyricsDocumentToCanonical({...sampleLineDoc, ...track}));
    for (const mode of ['line', 'word', 'syllable', 'phoneme'] as const) {
      const resolved = resolveLyricsHierarchyForDisplay(restored, mode).resolvedDoc!;
      expect(appleLyricSides(resolved.lines)).toEqual(['left', 'right', 'right', 'left', 'right', 'right']);
    }
  });

  it('groups untagged verses and places a parenthesized response opposite the lead', () => {
    const lines = [
      ...sampleLineDoc.lines,
      {index: 3, text: '(echo)', startTimeMs: 11500, endTimeMs: 12000},
      {index: 4, text: 'New verse', startTimeMs: 15600, endTimeMs: 18000},
    ];
    expect(appleLyricSides(lines)).toEqual(['left', 'left', 'left', 'right', 'right']);
    expect(appleLyricSides(lines, 'right')).toEqual(['right', 'right', 'right', 'left', 'left']);
  });

  it('uses phoneme timing gaps without duplicating text or changing punctuation on seek', () => {
    const line = {
      index: 0, text: 'Oh, sky!', startTimeMs: 0, endTimeMs: 1200,
      words: [
        {text: 'Oh', startTimeMs: 0, endTimeMs: 400},
        {text: 'sky', startTimeMs: 400, endTimeMs: 1200, syllables: [{
          text: 'sky', startTimeMs: 400, endTimeMs: 1200, confidence: 1,
          phonemes: [
            {symbol: 's', ipa: 's', type: 'consonant' as const, startTimeMs: 400, endTimeMs: 500},
            {symbol: 'k', ipa: 'k', type: 'consonant' as const, startTimeMs: 600, endTimeMs: 700},
            {symbol: 'y', ipa: 'aɪ', type: 'diphthong' as const, startTimeMs: 700, endTimeMs: 1200},
          ],
        }]},
      ],
    };
    const spec = buildKaraokeLineSpec(line, 'phoneme', true);
    expect(spec.fullText).toBe(line.text);
    expect(buildKaraokeLineSpec(line, 'line', true)).toEqual({fullText: line.text, ranges: []});
    const sky = spec.ranges[1]!;
    expect(sky).toMatchObject({startChar: 4, endChar: 7});
    expect(computeSyllableHighlightFrame(sky, 950).progress).toBeCloseTo(5 / 6);
    expect(computeSyllableHighlightFrame(sky, 550).progress).toBeCloseTo(1 / 3);
    expect(computeSyllableHighlightFrame(sky, 250).progress).toBe(0);
  });

  it.each(['apple_music', 'poster'] as const)('keeps Tamil bold through timing changes in %s', presentation => {
    const tamil = 'மழை வரும்';
    const doc = {...sampleLineDoc, language: 'ta', lines: [
      {...sampleLineDoc.lines[0]!, text: tamil},
      sampleLineDoc.lines[1]!,
    ]};
    for (const mode of ['line', 'word', 'syllable'] as const) {
      useLyricsStore.getState().setDocument(doc, mode);
      useLyricsStore.getState().updatePosition(1001, mode);
      let tree!: renderer.ReactTestRenderer;
      act(() => {
        tree = renderer.create(React.createElement(SynchronizedLyricsView, {
          document: doc, presentation, styleSettings: DEFAULT_LYRICS_STYLE, displayMode: mode,
        }));
      });
      try {
        const fields = tree.root.findAllByType('Text' as any);
        if (mode === 'line') {
          const wholeLine = fields.find(field => field.props.children === tamil)!;
          const style = StyleSheet.flatten(wholeLine.props.style);
          expect(style.fontWeight).toBe('800');
          if (presentation === 'apple_music') {
            const active = tree.root.findAllByType(KaraokeLineText)[0]!;
            expect(active.props.isActive).toBe(true);
            expect(style.color).toBe(active.props.activeColorOverride);
          }
        }
        if (presentation === 'apple_music' || mode !== 'line') {
          const [active, next] = tree.root.findAllByType(KaraokeLineText);
          expect(active!.props.syntheticBold).toBe(true);
          expect(next!.props.syntheticBold).toBe(false);
          const spec = buildKaraokeLineSpec(active!.props.line, mode, active!.props.fixedLayout);
          if (mode === 'line') expect(spec.ranges).toHaveLength(0);
          else expect(spec.ranges.length).toBeGreaterThan(1);
        }
      } finally {
        act(() => tree.unmount());
      }
    }
  });

  it('reuses fixed typography in all four Apple modes and anchors the scale to each voice', () => {
    const doc = {...sampleLineDoc, lines: sampleLineDoc.lines.map((line, i) => ({
      ...line, speakerId: i ? 'lead' : 'reply',
    }))};
    for (const mode of ['line', 'word', 'syllable', 'phoneme'] as const) {
      useLyricsStore.getState().setDocument(doc, mode);
      useLyricsStore.getState().updatePosition(5300, mode);
      let tree!: renderer.ReactTestRenderer;
      act(() => {
        tree = renderer.create(React.createElement(SynchronizedLyricsView, {
          document: doc, presentation: 'apple_music', styleSettings: DEFAULT_LYRICS_STYLE,
          displayMode: mode,
        }));
      });
      try {
        const rows = tree.root.findAllByType(KaraokeLineText);
        expect(rows.map(r => r.props.textAlign)).toEqual(['left', 'right', 'right']);
        expect(rows.every(r => r.props.fixedLayout && r.props.granularity === mode)).toBe(true);
        const active = rows[1]!;
        const fonts = active.findAllByType('Text' as any).map(t => StyleSheet.flatten(t.props.style).fontSize);
        expect([...new Set(fonts)]).toEqual([DEFAULT_LYRICS_STYLE.fontSize]);
        const wrappers = tree.root.findAll(n => n.type === View && !!n.props.onLayout);
        expect(StyleSheet.flatten(wrappers[1]!.props.style).transformOrigin).toBe('right top');
      } finally {
        act(() => tree.unmount());
      }
    }
  });

  it('leads the next phrase once, cancels on pause and follows a seek immediately', () => {
    jest.useFakeTimers();
    const {ScrollView} = require('react-native');
    const scroll = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      useMusicStore.getState().setSession(null);
      startPreview();
      const document = useLyricsStore.getState().document;
      act(() => {
        tree = renderer.create(React.createElement(SynchronizedLyricsView, {
          document, presentation: 'apple_music', styleSettings: DEFAULT_LYRICS_STYLE, displayMode: 'word',
        }));
      });
      act(() => tree!.root.findByType(ScrollView).props.onLayout({nativeEvent: {layout: {height: 400}}}));
      const rows = tree!.root.findAll(n => n.type === View && !!n.props.onLayout);
      act(() => rows.forEach((row, i) =>
        row.props.onLayout({nativeEvent: {layout: {y: 64 + 70 * i, height: 56}}})));
      act(() => { jest.advanceTimersByTime(100); });
      scroll.mockClear();
      act(() => { jest.advanceTimersByTime(3559); });
      expect(scroll).not.toHaveBeenCalled();
      act(() => { jest.advanceTimersByTime(1); });
      expect(scroll).toHaveBeenCalledWith({y: 140, animated: true});
      act(() => { void useMusicStore.getState().sendAction('pause'); });
      expect(scroll).toHaveBeenLastCalledWith({y: 70, animated: false});
      act(() => { useLyricsStore.getState().updatePosition(20500, 'word'); });
      expect(scroll).toHaveBeenLastCalledWith({y: 350, animated: false});
    } finally {
      if (tree) act(() => tree!.unmount());
      stopPreview();
      scroll.mockRestore();
      jest.useRealTimers();
    }
  });

  it.each([
    ['apple_music', 196],
    ['poster', 80],
  ] as const)('keeps the %s phrase anchor stable across timing modes', (presentation, targetY) => {
    const {ScrollView, View} = require('react-native');
    const scrollSpy = jest
      .spyOn(ScrollView.prototype, 'scrollTo')
      .mockImplementation(() => {});

    useLyricsStore.getState().setDocument(sampleLineDoc, 'syllable');
    useLyricsStore.getState().updatePosition(1500, 'syllable');

    let viewTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        viewTree = renderer.create(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: DEFAULT_LYRICS_STYLE,
            presentation,
            displayMode: 'syllable',
          }),
        );
      });

      const sv = viewTree!.root.findByType(ScrollView);
      // 400dp viewport, with a 64dp first-row anchor in Apple mode.
      act(() => {
        sv.props.onLayout({nativeEvent: {layout: {height: 400}}});
      });

      // Measure the 3 parent line containers (direct React <View> wrappers around KaraokeLineText)
      const measuredViews = viewTree!.root.findAll(
        n => n.type === View && typeof n.props.onLayout === 'function',
      );
      expect(measuredViews.length).toBe(3);

      act(() => {
        measuredViews[0]!.props.onLayout({nativeEvent: {layout: {y: 184, height: 36}}});
        measuredViews[1]!.props.onLayout({nativeEvent: {layout: {y: 260, height: 40}}});
        measuredViews[2]!.props.onLayout({nativeEvent: {layout: {y: 340, height: 60}}});
      });

      scrollSpy.mockClear();

      // Advance within SAME line 0 (syllables/words inside line 0: 2100ms, 3200ms) -> ZERO scrollTo calls!
      act(() => {
        useLyricsStore.getState().updatePosition(2100, 'syllable');
        viewTree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: DEFAULT_LYRICS_STYLE,
            presentation,
            displayMode: 'syllable',
          }),
        );
        useLyricsStore.getState().updatePosition(3200, 'syllable');
        viewTree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: DEFAULT_LYRICS_STYLE,
            presentation,
            displayMode: 'syllable',
          }),
        );
      });
      expect(scrollSpy).not.toHaveBeenCalled();

      // Advance to line 1 (5000ms) -> scrolls to the style's reading position
      act(() => {
        useLyricsStore.getState().updatePosition(5000, 'syllable');
        viewTree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: DEFAULT_LYRICS_STYLE,
            presentation,
            displayMode: 'syllable',
          }),
        );
      });
      expect(scrollSpy).toHaveBeenCalledWith({y: targetY, animated: true});

      // Switch mode from SYLLABLE -> WORD -> keep the reading position.
      scrollSpy.mockClear();
      act(() => {
        useLyricsStore.getState().recomputeForMode('word');
        viewTree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: DEFAULT_LYRICS_STYLE,
            presentation,
            displayMode: 'word',
          }),
        );
      });
      // RequestAnimationFrame flush if scheduled
      expect(
        scrollSpy.mock.calls.length === 0 ||
          scrollSpy.mock.calls.some(([arg]: any[]) => arg?.y === targetY),
      ).toBe(true);
    } finally {
      scrollSpy.mockRestore();
      if (viewTree) {
        act(() => viewTree!.unmount());
      }
    }
  });

  it('renders icon-only Back/Search/Hamburger top bar, expandable Lyrics/Visual menu drawers, and auto-hides controls after 3s of inactivity', () => {
    jest.useFakeTimers();
    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockRoute = {key: 'FullScreenLyrics', name: 'FullScreenLyrics'} as any;
    useLyricsStore.getState().setDocument(sampleLineDoc, 'word');
    useSettingsStore.getState().updateSettings({
      lyricsPresentation: 'apple_music',
      lyricsDisplayMode: 'word',
    });

    const extractText = (item: any): string => {
      if (typeof item === 'string' || typeof item === 'number') return String(item);
      if (Array.isArray(item)) return item.map(extractText).join('');
      if (item && item.children) return extractText(item.children);
      return '';
    };

    let fsTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        fsTree = renderer.create(
          React.createElement(FullScreenLyricsScreen, {navigation: mockNav, route: mockRoute}),
        );
      });

      const allTexts = () =>
        fsTree!.root.findAllByType('Text' as any).map(n => extractText(n.children));
      expect(allTexts()).not.toContain('Karaoke');
      expect(allTexts()).not.toContain('Word Track');
      expect(allTexts()).not.toContain('← Back');
      expect(allTexts()).not.toContain('Search');
      expect(allTexts()).not.toContain('Studio');

      const findBtn = (id: string) =>
        fsTree!.root.findAllByType(Pressable).find(n => n.props.testID === id);

      const backBtn = findBtn('fullscreen-lyrics-back');
      const searchBtn = findBtn('fullscreen-lyrics-search');
      const menuBtn = findBtn('fullscreen-lyrics-menu');
      expect(backBtn).toBeTruthy();
      expect(searchBtn).toBeTruthy();
      expect(menuBtn).toBeTruthy();

      act(() => backBtn!.props.onPress());
      expect(mockNav.goBack).toHaveBeenCalledTimes(1);

      act(() => searchBtn!.props.onPress());
      expect(mockNav.navigate).toHaveBeenCalledWith('LyricsSearch');

      // Open Hamburger menu
      act(() => menuBtn!.props.onPress());
      const findView = (id: string) =>
        fsTree!.root.findAll(n => n.type === View && n.props.testID === id);
      expect(findView('fullscreen-menu-drawer')).toHaveLength(1);
      expect(findBtn('fullscreen-menu-studio')).toBeTruthy();
      expect(findBtn('fullscreen-lyrics-info-eye')).toBeTruthy();

      // Expanders start collapsed until tapped
      expect(findView('fullscreen-menu-lyrics-mode-content')).toHaveLength(0);
      expect(findView('fullscreen-menu-visual-mode-content')).toHaveLength(0);

      // Expand Lyrics Mode & switch style to Chat
      act(() => findBtn('fullscreen-menu-lyrics-mode-expander')!.props.onPress());
      expect(findView('fullscreen-menu-lyrics-mode-content')).toHaveLength(1);
      act(() => findBtn('menu-style-chat_messages')!.props.onPress());
      expect(useSettingsStore.getState().lyricsPresentation).toBe('chat_messages');
      act(() => findBtn('menu-style-orbit')!.props.onPress());
      expect(useSettingsStore.getState().lyricsPresentation).toBe('orbit');
      expect(useSettingsStore.getState().surfaces.lockscreen.presentation).toBe('orbit');
      for (const name of ['fisheye', 'fisheye_visual']) {
        act(() => findBtn(`menu-style-${name}`)!.props.onPress());
        expect(useSettingsStore.getState().lyricsPresentation).toBe(name);
        expect(useSettingsStore.getState().surfaces.lockscreen.presentation).toBe(name);
      }
      act(() => findBtn('menu-style-apple_music')!.props.onPress());
      expect(useSettingsStore.getState().lyricsPresentation).toBe('apple_music');

      // Expand Background Visuals & select the reference treatment.
      act(() => findBtn('fullscreen-menu-visual-mode-expander')!.props.onPress());
      expect(findView('fullscreen-menu-visual-mode-content')).toHaveLength(1);
      act(() => findBtn('menu-visual-reference_gradient')!.props.onPress());
      expect(useSettingsStore.getState().visualEffects.effectType).toBe('reference_gradient');
      expect(useSettingsStore.getState().visualEffects.enabled).toBe(true);

      // Navigate to Studio from menu
      act(() => findBtn('fullscreen-menu-studio')!.props.onPress());
      expect(mockNav.navigate).toHaveBeenCalledWith('LyricsAnimationStudio');
      expect(findView('fullscreen-menu-drawer')).toHaveLength(0);

      const findOverlay = () =>
        fsTree!.root.find(
          n => n.type === View && n.props.testID === 'fullscreen-lyrics-controls',
        );

      expect(findOverlay().props.pointerEvents).toBe('auto');

      // After 2500ms without touch -> still visible
      act(() => {
        jest.advanceTimersByTime(2500);
      });
      expect(findOverlay().props.pointerEvents).toBe('auto');

      // Touching resets the 3s timer
      const rootCaptureView = fsTree!.root.find(
        n => n.type === View && typeof n.props.onStartShouldSetResponderCapture === 'function',
      );
      act(() => {
        const shouldCapture = rootCaptureView.props.onStartShouldSetResponderCapture();
        expect(shouldCapture).toBe(false);
      });

      // Another 2500ms (< 3000ms since touch) -> still visible!
      act(() => {
        jest.advanceTimersByTime(2500);
      });
      expect(findOverlay().props.pointerEvents).toBe('auto');

      // Reaching 3000ms with no touch -> hides all controls cleanly
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(findOverlay().props.pointerEvents).toBe('none');

      // Touching anywhere brings controls back immediately
      act(() => {
        rootCaptureView.props.onStartShouldSetResponderCapture();
      });
      expect(findOverlay().props.pointerEvents).toBe('auto');
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
      if (fsTree) {
        act(() => fsTree!.unmount());
      }
    }
  });

  it('scales highlighted and completed text cumulatively across LINE, WORD, SYLLABLE, and PHONEME until line completion', () => {
    const resolvedWord = resolveLyricsHierarchyForDisplay(sampleLineDoc, 'word').resolvedDoc!;
    const resolvedSyl = resolveLyricsHierarchyForDisplay(sampleLineDoc, 'syllable').resolvedDoc!;
    const resolvedPhn = resolveLyricsHierarchyForDisplay(sampleLineDoc, 'phoneme').resolvedDoc!;
    const {View} = require('react-native');

    // 1. WORD mode: completed ("Under") and active ("the") both stay scaled up while upcoming ("moonlight") stays base 24
    let wordTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        wordTree = renderer.create(
          React.createElement(KaraokeLineText, {
            line: resolvedWord.lines[0]!,
            granularity: 'word',
            isActive: true,
            isPast: false,
            fontSize: 24,
            lineSpacing: 1.24,
            textAlign: 'center',
            enableGlow: true,
            basePositionMs: 2200,
            baseUpdatedAtMs: 0,
            isPlaying: false,
            playbackSpeed: 1,
            fallbackPositionMs: 2200,
          }),
        );
      });
      const spans = wordTree!.root.findAllByType('Text' as any).slice(1);
      const underFont = spans.find(s => s.props.children === 'Under')?.props.style?.fontSize;
      const theFont = spans.find(s => s.props.children === 'the')?.props.style?.fontSize;
      const moonlightFont = spans.find(s => s.props.children === 'moonlight')?.props.style?.fontSize;
      expect(underFont).toBeGreaterThan(24);
      expect(theFont).toBeGreaterThan(24);
      expect(moonlightFont).toBe(24);

      // Once line finishes (isActive: false, isPast: true) -> resets back to 24
      act(() => {
        wordTree!.update(
          React.createElement(KaraokeLineText, {
            line: resolvedWord.lines[0]!,
            granularity: 'word',
            isActive: false,
            isPast: true,
            fontSize: 24,
            lineSpacing: 1.24,
            textAlign: 'center',
            enableGlow: true,
            basePositionMs: 5000,
            baseUpdatedAtMs: 0,
            isPlaying: false,
            playbackSpeed: 1,
            fallbackPositionMs: 5000,
          }),
        );
      });
      const pastSpans = wordTree!.root.findAllByType('Text' as any).slice(1);
      expect(pastSpans.every(s => s.props.style?.fontSize === 24)).toBe(true);
    } finally {
      if (wordTree) act(() => wordTree!.unmount());
    }

    // 2. SYLLABLE mode: completed syllables stay scaled up along with active syllable while upcoming stay 24
    let sylTree: renderer.ReactTestRenderer | null = null;
    try {
      const beautifulLine = resolvedSyl.lines[2]!;
      const spec = buildKaraokeLineSpec(beautifulLine, 'syllable');
      const midSecondRange = Math.round((spec.ranges[1]!.startMs + spec.ranges[1]!.endMs) / 2);
      act(() => {
        sylTree = renderer.create(
          React.createElement(KaraokeLineText, {
            line: beautifulLine,
            granularity: 'syllable',
            isActive: true,
            isPast: false,
            fontSize: 24,
            lineSpacing: 1.24,
            textAlign: 'center',
            enableGlow: true,
            basePositionMs: midSecondRange,
            baseUpdatedAtMs: 0,
            isPlaying: false,
            playbackSpeed: 1,
            fallbackPositionMs: midSecondRange,
          }),
        );
      });
      const sylSpans = sylTree!.root.findAllByType('Text' as any).slice(1);
      const completedSylSpan = sylSpans.find(s => s.props.children === spec.ranges[0]!.text);
      const activeSylSpan = sylSpans.find(s => s.props.children === spec.ranges[1]!.text);
      const upcomingSylSpan = sylSpans.find(s => s.props.children === spec.ranges[2]!.text);
      expect(completedSylSpan?.props.style?.fontSize).toBeGreaterThan(24);
      expect(activeSylSpan?.props.style?.fontSize).toBeGreaterThan(24);
      expect(upcomingSylSpan?.props.style?.fontSize).toBe(24);
    } finally {
      if (sylTree) act(() => sylTree!.unmount());
    }

    // 3. PHONEME mode: completed & active phonemes scale up cleanly and shrink when line finishes
    let phnTree: renderer.ReactTestRenderer | null = null;
    try {
      const catWord = resolvedPhn.lines[2]!.words![1]!;
      const catPhns = catWord.syllables![0]!.phonemes!;
      const midSecondPhn = Math.round((catPhns[1]!.startTimeMs + catPhns[1]!.endTimeMs) / 2);
      act(() => {
        phnTree = renderer.create(
          React.createElement(SyllableText, {
            word: catWord,
            isActiveLine: true,
            isPastLine: false,
            isActiveWord: true,
            isCompletedWordInLine: false,
            activeSyllableIndex: 0,
            activePhonemeIndex: 1,
            phonemeProgress: 0.5,
            currentPositionMs: midSecondPhn,
            isLightTheme: false,
            fontSize: 22,
            enableGlow: true,
          }),
        );
      });
      const joinText = (node: any): string => {
        const ch = node.children ?? node.props?.children;
        if (typeof ch === 'string' || typeof ch === 'number') return String(ch);
        if (Array.isArray(ch)) return ch.map((c: any) => (typeof c === 'string' || typeof c === 'number' ? String(c) : joinText(c))).join('');
        return '';
      };
      const leaves = phnTree!.root
        .findAllByType('Text' as any)
        .filter(t => /^\/[^/]+\/$/.test(joinText(t)));
      expect(leaves[0]!.props.style?.fontSize).toBeGreaterThan(leaves[2]!.props.style?.fontSize);
      expect(leaves[1]!.props.style?.fontSize).toBeGreaterThan(leaves[2]!.props.style?.fontSize);

      // Past line resets phonemes back to base fontSize
      act(() => {
        phnTree!.update(
          React.createElement(SyllableText, {
            word: catWord,
            isActiveLine: false,
            isPastLine: true,
            isActiveWord: false,
            isCompletedWordInLine: false,
            activeSyllableIndex: -1,
            activePhonemeIndex: -1,
            phonemeProgress: 0,
            currentPositionMs: 12000,
            isLightTheme: false,
            fontSize: 22,
            enableGlow: true,
          }),
        );
      });
      const pastLeaves = phnTree!.root
        .findAllByType('Text' as any)
        .filter(t => /^\/[^/]+\/$/.test(joinText(t)));
      expect(pastLeaves[0]!.props.style?.fontSize).toBe(pastLeaves[2]!.props.style?.fontSize);
    } finally {
      if (phnTree) act(() => phnTree!.unmount());
    }

    // 4. LINE mode: scales up the entire active line (> 1) while leaving inactive/past lines at 1
    let lineViewTree: renderer.ReactTestRenderer | null = null;
    try {
      useLyricsStore.getState().setDocument(sampleLineDoc, 'line');
      useLyricsStore.getState().updatePosition(5000, 'line'); // line 1 active, line 0 past, line 2 upcoming
      act(() => {
        lineViewTree = renderer.create(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: DEFAULT_LYRICS_STYLE,
            presentation: 'apple_music',
            displayMode: 'line',
          }),
        );
      });
      const lineViews = lineViewTree!.root.findAll(
        n => n.type === View && typeof n.props.onLayout === 'function',
      );
      const getScale = (v: any) => {
        const flat: any[] = [].concat(...(Array.isArray(v.props.style) ? v.props.style : [v.props.style]));
        const tr = flat.find((s: any) => Array.isArray(s?.transform));
        return tr?.transform?.[0]?.scale;
      };
      expect(getScale(lineViews[0])).toBe(1);
      expect(getScale(lineViews[1])).toBeGreaterThan(1.04);
      expect(getScale(lineViews[2])).toBe(1);
    } finally {
      if (lineViewTree) act(() => lineViewTree!.unmount());
    }
  });

  it('renders ONLY the active word with syllable highlighting and smooth scale-up/scale-down transition in FOCUS (active_word) mode', () => {
    jest.useFakeTimers();
    const {View} = require('react-native');
    const extractText = (item: any): string => {
      if (typeof item === 'string' || typeof item === 'number') return String(item);
      if (Array.isArray(item)) return item.map(extractText).join('');
      if (item && item.children) return extractText(item.children);
      return '';
    };

    const sylWordDoc: LyricsDocument = {
      id: 'focus_doc_1',
      title: 'Focus Track',
      artist: 'Solo',
      durationMs: 12000,
      provider: 'liriqo:apple',
      syncLevel: 'syllable',
      timingSource: 'native',
      language: 'en',
      confidence: 0.96,
      plainLyrics: 'Golden moonlight\nAfterglow',
      lines: [
        {
          index: 0,
          text: 'Golden moonlight',
          startTimeMs: 1000,
          endTimeMs: 4000,
          timingOrigin: 'provider',
          words: [
            {
              id: 'w_gold',
              text: 'Golden',
              startTimeMs: 1000,
              endTimeMs: 2200,
              timingOrigin: 'provider',
              syllables: [
                {id: 's_go', text: 'Gold', startTimeMs: 1000, endTimeMs: 1600, confidence: 1, source: 'native'},
                {id: 's_en', text: 'en', startTimeMs: 1600, endTimeMs: 2200, confidence: 1, source: 'native'},
              ],
            },
            {
              id: 'w_moon',
              text: 'moonlight',
              startTimeMs: 2200,
              endTimeMs: 4000,
              timingOrigin: 'provider',
              syllables: [
                {id: 's_mo', text: 'moon', startTimeMs: 2200, endTimeMs: 3100, confidence: 1, source: 'native'},
                {id: 's_li', text: 'light', startTimeMs: 3100, endTimeMs: 4000, confidence: 1, source: 'native'},
              ],
            },
          ],
        },
        {
          index: 1,
          text: 'Afterglow',
          startTimeMs: 4200,
          endTimeMs: 6500,
          timingOrigin: 'provider',
          words: [
            {
              id: 'w_after',
              text: 'Afterglow',
              startTimeMs: 4200,
              endTimeMs: 6500,
              timingOrigin: 'provider',
              syllables: [
                {id: 's_af', text: 'Af', startTimeMs: 4200, endTimeMs: 5000, confidence: 1, source: 'native'},
                {id: 's_ter', text: 'ter', startTimeMs: 5000, endTimeMs: 5700, confidence: 1, source: 'native'},
                {id: 's_gl', text: 'glow', startTimeMs: 5700, endTimeMs: 6500, confidence: 1, source: 'native'},
              ],
            },
          ],
        },
      ],
      retrievedAt: Date.now(),
    };

    // Works even when displayMode is 'line' because ActiveWordSpotlightView resolves syllable hierarchy
    useSettingsStore.getState().updateSettings({
      lyricsPresentation: 'active_word',
      lyricsDisplayMode: 'line',
    });
    useLyricsStore.getState().setDocument(sylWordDoc, 'line');
    useLyricsStore.getState().updatePosition(1300, 'line'); // 1st syllable 'Gold' of 'Golden' active

    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: DEFAULT_LYRICS_STYLE,
            presentation: 'active_word',
            displayMode: 'line',
          }),
        );
      });

      const activeSlots = () =>
        tree!.root.findAll(n => n.type === View && n.props.testID === 'active-word-spotlight-slot');
      const exitingSlots = () =>
        tree!.root.findAll(n => n.type === View && n.props.testID === 'exiting-word-spotlight-slot');
      const renderedStrings = () =>
        tree!.root.findAllByType('Text' as any).map(n => extractText(n.children));

      // Only 'Golden' ('Gold' + 'en') is rendered — upcoming 'moonlight' & 'Afterglow' are NOT rendered
      expect(activeSlots()).toHaveLength(1);
      expect(exitingSlots()).toHaveLength(0);
      expect(extractText(activeSlots()[0]!.children)).toBe('Golden');
      expect(renderedStrings()).toContain('Gold');
      expect(renderedStrings()).toContain('en');
      expect(renderedStrings().some(t => t.includes('moon') || t.includes('After'))).toBe(false);

      // During 1st syllable ('Gold' @ 1300ms), 'Gold' is brighter/highlighted while 'en' stays dimmed
      const spansAt1300 = activeSlots()[0]!.findAllByType('Text' as any);
      const goldSpan = spansAt1300.find(n => n.props.children === 'Gold');
      const enSpan = spansAt1300.find(n => n.props.children === 'en');
      expect(goldSpan?.props.style?.fontSize).toBeGreaterThan(enSpan?.props.style?.fontSize);

      // Advance to word 2 ('moonlight' @ 2500ms):
      // 'Golden' smoothly transitions into exiting slot (scaling down), while 'moonlight' enters active slot
      act(() => {
        useLyricsStore.getState().updatePosition(2500, 'line');
        tree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: DEFAULT_LYRICS_STYLE,
            presentation: 'active_word',
            displayMode: 'line',
          }),
        );
      });
      expect(activeSlots()).toHaveLength(1);
      expect(exitingSlots()).toHaveLength(1);
      expect(extractText(activeSlots()[0]!.children)).toBe('moonlight');
      expect(extractText(exitingSlots()[0]!.children)).toBe('Golden');

      // Once exit scale-down duration completes, 'Golden' is pruned — strictly ONLY 'moonlight' remains
      act(() => {
        jest.advanceTimersByTime(240);
      });
      expect(exitingSlots()).toHaveLength(0);
      expect(activeSlots()).toHaveLength(1);
      expect(extractText(activeSlots()[0]!.children)).toBe('moonlight');
      expect(renderedStrings().some(t => t.includes('Gold') || t.includes('After'))).toBe(false);
    } finally {
      if (tree) act(() => tree!.unmount());
      jest.useRealTimers();
    }
  });

  it('renders Chat presentation mode with rich track card, alternating bubbles, word pop-in streaming, backward seek reset, and detailing', () => {
    const extractText = (item: any): string => {
      if (typeof item === 'string' || typeof item === 'number') return String(item);
      if (Array.isArray(item)) return item.map(extractText).join('');
      if (item && item.children) return extractText(item.children);
      return '';
    };

    const chatDoc: LyricsDocument = {
      id: 'chat_doc_1',
      title: 'Travesty',
      artist: 'Artist Demo',
      album: 'Night Drive',
      durationMs: 24000,
      language: 'en',
      syncLevel: 'syllable',
      provider: 'lrclib',
      confidence: 1,
      plainLyrics: 'Opening scene line\nDaily told the people\nKeep your battery charged',
      lines: [
        {
          index: 0,
          text: 'Opening scene line',
          startTimeMs: 1000,
          endTimeMs: 3000,
          words: [
            {id: 'c_w0', text: 'Opening', startTimeMs: 1000, endTimeMs: 1600},
            {id: 'c_w1', text: 'scene', startTimeMs: 1600, endTimeMs: 2200},
            {id: 'c_w2', text: 'line', startTimeMs: 2200, endTimeMs: 3000},
          ],
        },
        {
          index: 1,
          text: 'Daily told the people',
          startTimeMs: 3100,
          endTimeMs: 5100,
          words: [
            {id: 'c_w3', text: 'Daily', startTimeMs: 3100, endTimeMs: 3500},
            {id: 'c_w4', text: 'told', startTimeMs: 3500, endTimeMs: 4000},
            {id: 'c_w5', text: 'the', startTimeMs: 4000, endTimeMs: 4400},
            {id: 'c_w6', text: 'people', startTimeMs: 4400, endTimeMs: 5100},
          ],
        },
        {
          index: 2,
          text: 'Keep your battery charged',
          startTimeMs: 5200,
          endTimeMs: 7000,
          words: [
            {id: 'c_w7', text: 'Keep', startTimeMs: 5200, endTimeMs: 5600},
            {id: 'c_w8', text: 'your', startTimeMs: 5600, endTimeMs: 6000},
            {id: 'c_w9', text: 'battery', startTimeMs: 6000, endTimeMs: 6500},
            {id: 'c_w10', text: 'charged', startTimeMs: 6500, endTimeMs: 7000},
          ],
        },
        {
          index: 3,
          text: 'You know it sticks',
          startTimeMs: 7100,
          endTimeMs: 9200,
          words: [
            {id: 'c_w11', text: 'You', startTimeMs: 7100, endTimeMs: 7600},
            {id: 'c_w12', text: 'know', startTimeMs: 7600, endTimeMs: 8100},
            {id: 'c_w13', text: 'it', startTimeMs: 8100, endTimeMs: 8600},
            {id: 'c_w14', text: 'sticks', startTimeMs: 8600, endTimeMs: 9200},
          ],
        },
        {
          index: 4,
          text: 'Moving right along',
          startTimeMs: 9400,
          endTimeMs: 11200,
          words: [
            {id: 'c_w15', text: 'Moving', startTimeMs: 9400, endTimeMs: 10000},
            {id: 'c_w16', text: 'right', startTimeMs: 10000, endTimeMs: 10600},
            {id: 'c_w17', text: 'along', startTimeMs: 10600, endTimeMs: 11200},
          ],
        },
        {
          index: 5,
          text: 'Next verse after pause',
          startTimeMs: 13500,
          endTimeMs: 16000,
          words: [
            {id: 'c_w18', text: 'Next', startTimeMs: 13500, endTimeMs: 14100},
            {id: 'c_w19', text: 'verse', startTimeMs: 14100, endTimeMs: 14700},
            {id: 'c_w20', text: 'after', startTimeMs: 14700, endTimeMs: 15300},
            {id: 'c_w21', text: 'pause', startTimeMs: 15300, endTimeMs: 16000},
          ],
        },
      ],
      retrievedAt: Date.now(),
    };

    // 1. Conversation builder distributes random left/right Rich Map Cards & Apple Music cards across entire track
    // even when inter-line gaps are short, plus alternating left/right bubble groups
    const conversation = buildChatConversation(chatDoc);
    expect(conversation).toHaveLength(6);
    expect(conversation[0]?.kind).toBe('rich_card');
    // At least one more special card (Music Share / Map) appears organically across the verse
    expect(
      conversation.slice(1).some(b => b.kind === 'music_card' || b.kind === 'rich_card'),
    ).toBe(true);

    // Build a 14-line continuous song (uniform 100ms gaps) -> must spawn both Map & Music Share cards across left/right
    const continuousSong: LyricsDocument = {
      ...chatDoc,
      id: 'continuous_14_lines',
      lines: Array.from({length: 14}, (_, i) => ({
        index: i,
        text: `Continuous lyric phrase number ${i + 1}`,
        startTimeMs: i * 1000,
        endTimeMs: i * 1000 + 900,
      })),
    };
    const continuousConvo = buildChatConversation(continuousSong);
    const mapCards = continuousConvo.filter(b => b.kind === 'rich_card');
    const musicCards = continuousConvo.filter(b => b.kind === 'music_card');
    expect(mapCards.length).toBeGreaterThanOrEqual(2);
    expect(musicCards.length).toBeGreaterThanOrEqual(2);
    expect(mapCards.some(c => c.side === 'left')).toBe(true);
    expect(mapCards.some(c => c.side === 'right')).toBe(true);
    expect(musicCards.some(c => c.side === 'left')).toBe(true);
    expect(musicCards.some(c => c.side === 'right')).toBe(true);
    for (let i = 1; i < musicCards.length; i += 1) {
      expect(musicCards[i]!.musicPaletteIndex).not.toBe(
        musicCards[i - 1]!.musicPaletteIndex,
      );
    }
    expect(continuousConvo.some(b => b.kind === 'incoming')).toBe(true);
    expect(continuousConvo.some(b => b.kind === 'outgoing')).toBe(true);
    // In-between session time / New Chat separators also trigger organically across tracks
    expect(continuousConvo.some(b => Boolean(b.sessionSeparator))).toBe(true);

    expect(
      getRevealedWordCount(chatDoc.lines[1]!.words!, 3700, 'word', false, false),
    ).toBe(2); // 'Daily' & 'told' revealed at 3700ms; 'the' & 'people' still hidden

    const line1TestID = `chat-bubble-${conversation[1]!.kind}-1`;
    const line3Descriptor = conversation[3]!;
    const line3TestID =
      line3Descriptor.kind === 'rich_card'
        ? `chat-rich-card-${line3Descriptor.side}-3`
        : line3Descriptor.kind === 'music_card'
        ? `chat-music-card-${line3Descriptor.side}-3`
        : `chat-bubble-${line3Descriptor.kind}-3`;

    // 2. Selecting Chat in LyricsAnimationStudio activates 'chat_messages'
    let studioTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        studioTree = renderer.create(React.createElement(LyricsAnimationStudioScreen));
      });
      const chatModeBtn = studioTree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'studio-mode-chat_messages');
      expect(chatModeBtn).toBeTruthy();
      expect(studioTree!.root.findByProps({testID: 'studio-mode-orbit'})).toBeTruthy();
      act(() => chatModeBtn!.props.onPress());
      expect(useSettingsStore.getState().lyricsPresentation).toBe('chat_messages');
    } finally {
      if (studioTree) act(() => studioTree!.unmount());
    }

    // 3. Configure session, audio route detailing, and Raybees English font
    useMusicStore.getState().setSession({
      sessionId: 'chat-session-1',
      packageName: 'com.spotify.music',
      appName: 'Spotify',
      title: 'Travesty',
      artist: 'Artist Demo',
      album: 'Night Drive',
      artworkUri: 'https://example.com/art.jpg',
      durationMs: 24000,
      positionMs: 3700,
      isPlaying: false,
      playbackState: 'paused',
      playbackSpeed: 1,
      canPlay: true,
      canPause: true,
      canSkipNext: true,
      canSkipPrevious: true,
      canSeek: true,
      updatedAt: Date.now(),
    });
    useSystemStore.getState().setAudioOutput({
      category: 'bluetooth_headphones',
      deviceName: 'Galaxy Buds3 Pro',
      isExternal: true,
      bluetoothCodec: 'SSC UHQ',
    });
    useSettingsStore.getState().updateLyricsStyle({fontFamily: 'raybees'});
    useLyricsStore.getState().setDocument(chatDoc, 'word');
    useLyricsStore.getState().updatePosition(3700, 'word');

    let chatTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        chatTree = renderer.create(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'chat_messages',
            displayMode: 'word',
          }),
        );
      });

      const richCard0 = chatTree!.root.findAll(
        n => n.type === View && n.props.testID === `chat-rich-card-${conversation[0]!.side}-0`,
      );
      const bubble1 = chatTree!.root.findAll(
        n => n.type === View && n.props.testID === line1TestID,
      );
      const detailPill = chatTree!.root.findAll(
        n => n.type === View && n.props.testID === 'chat-session-detail-pill',
      );
      expect(richCard0).toHaveLength(1);
      expect(bubble1).toHaveLength(1);
      expect(detailPill).toHaveLength(1);

      // Map card watermark shows "Maps" brand icon/label (not "♫ Spotify") and omits lyrics provider details
      const mapBadges = richCard0[0]!.findAll(
        n => n.type === View && n.props.testID === 'chat-map-brand-badge',
      );
      expect(mapBadges).toHaveLength(1);
      expect(extractText(mapBadges[0]!.children)).toBe('Maps');
      expect(extractText(richCard0[0]!.children)).not.toContain('LRCLIB');

      // Entering active bubble applies initial cross-tilt rotation bounce
      const bubble1Transform = StyleSheet.flatten(bubble1[0]!.props.style)?.transform;
      expect(Array.isArray(bubble1Transform)).toBe(true);
      expect(
        bubble1Transform.some(
          (t: any) => typeof t?.rotate === 'string' && t.rotate.endsWith('deg'),
        ),
      ).toBe(true);

      const pillText = extractText(detailPill[0]!.children);
      expect(pillText).toContain('Travesty');
      expect(pillText).toContain('Galaxy Buds3 Pro');
      expect(pillText).not.toContain('LRCLIB');

      const dayStamp = chatTree!.root.findByProps({testID: 'chat-day-timestamp'});
      expect(extractText(dayStamp.children)).not.toContain('Spotify');

      const bubble1Text = extractText(bubble1[0]!.children);
      expect(bubble1Text).toContain('Daily');
      expect(bubble1Text).toContain('told');
      // Future unstarted words in line 1 must not appear yet
      expect(bubble1Text).not.toContain('people');

      // English Chat word text applies bundled Raybees font cleanly
      const bubble1Texts = bubble1[0]!.findAllByType('Text' as any);
      const firstWordText = bubble1Texts.find(n => extractText(n.children).includes('Daily'));
      expect(StyleSheet.flatten(firstWordText?.props.style)?.fontFamily).toBe('Raybees-Regular');

      // 4. Advance playback to line 3 bubble & test backward seek cleanup
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          positionMs: 7800,
        });
        useLyricsStore.getState().updatePosition(7800, 'word');
        chatTree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'chat_messages',
            displayMode: 'word',
          }),
        );
      });

      const bubble3 = chatTree!.root.findAll(
        n => n.type === View && n.props.testID === line3TestID,
      );
      expect(bubble3).toHaveLength(1);
      expect(extractText(bubble3[0]!.children)).toContain('You');
      expect(extractText(bubble3[0]!.children)).toContain('know');
      expect(extractText(bubble3[0]!.children)).not.toContain('sticks');

      // Backward seek to line 0 un-renders line 3 & line 1 cleanly
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          positionMs: 1200,
        });
        useLyricsStore.getState().updatePosition(1200, 'word');
        chatTree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'chat_messages',
            displayMode: 'word',
          }),
        );
      });

      expect(
        chatTree!.root.findAll(
          n => n.type === View && n.props.testID === line3TestID,
        ),
      ).toHaveLength(0);
      expect(
        chatTree!.root.findAll(
          n => n.type === View && n.props.testID === line1TestID,
        ),
      ).toHaveLength(0);

      // 5. HomeLyricsScreen also renders Chat style seamlessly
      let widgetTree: renderer.ReactTestRenderer | null = null;
      try {
        act(() => {
          widgetTree = renderer.create(
            React.createElement(HomeLyricsScreen, {
              navigation: {goBack: jest.fn(), navigate: jest.fn()} as any,
              route: {key: 'HomeLyrics', name: 'HomeLyrics'} as any,
            }),
          );
        });
        expect(
          widgetTree!.root.findAll(
            n => n.type === View && n.props.testID === 'chat-lyrics-view',
          ),
        ).toHaveLength(1);
      } finally {
        if (widgetTree) act(() => widgetTree!.unmount());
      }
    } finally {
      if (chatTree) act(() => chatTree!.unmount());
      act(() => {
        useMusicStore.getState().setSession(null);
        useSettingsStore.getState().updateLyricsStyle({fontFamily: 'poppins'});
        useSettingsStore.getState().updateSettings({lyricsPresentation: 'apple_music'});
      });
    }
  });

  it('reveals Chat lyrics smoothly syllable-by-syllable without hyphens and auto-returns after scrolling up while playing', () => {
    jest.useFakeTimers();
    const extractText = (item: any): string => {
      if (typeof item === 'string' || typeof item === 'number') return String(item);
      if (Array.isArray(item)) return item.map(extractText).join('');
      if (item && item.children) return extractText(item.children);
      return '';
    };

    const sylChatDoc: LyricsDocument = {
      id: 'syl_chat_doc',
      title: 'Beautiful Sky',
      artist: 'Demo Artist',
      album: 'Aurora EP',
      durationMs: 10000,
      language: 'en',
      syncLevel: 'syllable',
      provider: 'lrclib',
      confidence: 1,
      plainLyrics: 'beautiful morning',
      lines: [
        {
          index: 0,
          text: 'beautiful morning',
          startTimeMs: 1000,
          endTimeMs: 3000,
          words: [
            {
              id: 'w_bea',
              text: 'beautiful',
              startTimeMs: 1000,
              endTimeMs: 2200,
              syllables: [
                {id: 's0', text: 'beau', startTimeMs: 1000, endTimeMs: 1400, confidence: 1, source: 'native'},
                {id: 's1', text: 'ti', startTimeMs: 1400, endTimeMs: 1800, confidence: 1, source: 'native'},
                {id: 's2', text: 'ful', startTimeMs: 1800, endTimeMs: 2200, confidence: 1, source: 'native'},
              ],
            },
            {
              id: 'w_morn',
              text: 'morning',
              startTimeMs: 2200,
              endTimeMs: 3000,
              syllables: [
                {id: 's3', text: 'morn', startTimeMs: 2200, endTimeMs: 2600, confidence: 1, source: 'native'},
                {id: 's4', text: 'ing', startTimeMs: 2600, endTimeMs: 3000, confidence: 1, source: 'native'},
              ],
            },
          ],
        },
      ],
      retrievedAt: Date.now(),
    };

    expect(getRevealedSyllableCount(sylChatDoc.lines[0]!.words![0]!, 1150, 'syllable', false, false)).toBe(1);
    expect(getRevealedSyllableCount(sylChatDoc.lines[0]!.words![0]!, 1550, 'syllable', false, false)).toBe(2);
    expect(getRevealedSyllableCount(sylChatDoc.lines[0]!.words![0]!, 1950, 'syllable', false, false)).toBe(3);

    const startedAt = Date.now();
    useMusicStore.getState().setSession({
      sessionId: 'chat-syl-1',
      packageName: 'com.apple.android.music',
      appName: 'Apple Music',
      title: 'Beautiful Sky',
      artist: 'Demo Artist',
      album: 'Aurora EP',
      artworkUri: null,
      durationMs: 10000,
      positionMs: 1150,
      isPlaying: false,
      playbackState: 'paused',
      playbackSpeed: 1,
      canPlay: true,
      canPause: true,
      canSkipNext: true,
      canSkipPrevious: true,
      canSeek: true,
      updatedAt: startedAt,
    });
    useLyricsStore.getState().setDocument(sylChatDoc, 'syllable');
    useLyricsStore.getState().updatePosition(1150, 'syllable');

    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'chat_messages',
            displayMode: 'syllable',
          }),
        );
      });

      const convo0 = buildChatConversation(sylChatDoc)[0]!;
      const card = () =>
        tree!.root.find(
          n => n.type === View && n.props.testID === `chat-rich-card-${convo0.side}-0`,
        );

      // At 1150ms only 1st syllable ('beau') entered — NOT 'ti' or 'ful'
      const t1 = extractText(card().children);
      expect(t1).toContain('beau');
      expect(t1).not.toContain('ti');
      expect(t1).not.toContain('ful');
      expect(t1).not.toContain('beau-ti');

      // Advance to 1550ms -> 'beauti' joined smoothly without hyphens, 'ful' not yet visible
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          positionMs: 1550,
        });
        useLyricsStore.getState().updatePosition(1550, 'syllable');
        tree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'chat_messages',
            displayMode: 'syllable',
          }),
        );
      });
      const t2 = extractText(card().children);
      expect(t2).toContain('beauti');
      expect(t2).not.toContain('ful');
      expect(t2).not.toContain('-');

      // Verify FlatList is inverted (keeps newest bubble & full Map Card pinned at bottom)
      const listNode = tree!.root.findByType(FlatList);
      expect(listNode.props.inverted).toBe(true);

      // Simulate scrolling up while music is playing -> shows Scroll to bottom pill, stays put until clicked
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          isPlaying: true,
          playbackState: 'playing',
          positionMs: 1950,
          updatedAt: Date.now(),
        });
        useLyricsStore.getState().updatePosition(1950, 'syllable');
        tree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'chat_messages',
            displayMode: 'syllable',
          }),
        );
      });

      act(() => {
        listNode.props.onScroll({
          nativeEvent: {
            contentOffset: {x: 0, y: 120},
            contentSize: {width: 400, height: 900},
            layoutMeasurement: {width: 400, height: 380},
          },
        });
      });

      const jumpBtn = () =>
        tree!.root.findAll(
          n => n.type === Pressable && n.props.testID === 'chat-jump-to-live',
        );
      expect(jumpBtn()).toHaveLength(1);

      // Stays available while user reads history; tapping returns smoothly to bottom (offset 0)
      act(() => {
        jest.advanceTimersByTime(1500);
      });
      expect(jumpBtn()).toHaveLength(1);

      act(() => {
        jumpBtn()[0]!.props.onPress();
      });
      expect(jumpBtn()).toHaveLength(0);

      // Verify timeline drift guard prevents small IPC jitter from jumping position backward
      const baseTime = Date.now();
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          positionMs: 10000,
          updatedAt: baseTime,
          isPlaying: true,
        });
      });
      expect(useMusicStore.getState().interpolatedPositionMs).toBe(10000);

      // Small backward IPC jitter (-600ms) stays monotonic instead of going back and forth
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          positionMs: 9400,
          updatedAt: baseTime + 50,
          isPlaying: true,
        });
      });
      expect(useMusicStore.getState().interpolatedPositionMs).toBeGreaterThanOrEqual(10000);

      // Genuine user seek backward (> 1400ms) snaps cleanly
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          positionMs: 4000,
          updatedAt: baseTime + 100,
          isPlaying: true,
        });
      });
      expect(useMusicStore.getState().interpolatedPositionMs).toBe(4000);
    } finally {
      if (tree) act(() => tree!.unmount());
      act(() => {
        useMusicStore.getState().setSession(null);
      });
      jest.useRealTimers();
    }
  });

  it('renders Apple Music share music_card with live song title, artist/album fallback, timestamp, play button, and varied palettes while keeping Map Cards free of provider text', () => {
    const extractText = (item: any): string => {
      if (typeof item === 'string' || typeof item === 'number') return String(item);
      if (Array.isArray(item)) return item.map(extractText).join('');
      if (item && item.children) return extractText(item.children);
      return '';
    };

    const songDoc: LyricsDocument = {
      id: 'music_card_song',
      title: 'Time Has Told Me',
      artist: 'Nick Drake',
      album: 'Five Leaves Left',
      durationMs: 60000,
      language: 'en',
      syncLevel: 'line',
      provider: 'lrclib',
      confidence: 1,
      plainLyrics: 'Time has told me',
      lines: [
        {index: 0, text: 'Line zero map opener', startTimeMs: 1000, endTimeMs: 4000},
        {index: 1, text: 'Line one regular', startTimeMs: 4200, endTimeMs: 8000},
        {index: 2, text: 'Line two regular', startTimeMs: 8200, endTimeMs: 12000},
        {index: 3, text: 'Time has told me', startTimeMs: 23000, endTimeMs: 27000},
        {index: 4, text: 'Line four regular', startTimeMs: 27200, endTimeMs: 31000},
        {index: 5, text: 'Line five regular', startTimeMs: 31200, endTimeMs: 35000},
        {index: 6, text: 'Second card line', startTimeMs: 35200, endTimeMs: 39000},
        {index: 7, text: 'Line seven regular', startTimeMs: 39200, endTimeMs: 43000},
        {index: 8, text: 'Line eight regular', startTimeMs: 43200, endTimeMs: 47000},
        {index: 9, text: 'Third card line', startTimeMs: 47200, endTimeMs: 51000},
      ],
      retrievedAt: Date.now(),
    };

    const convo = buildChatConversation(songDoc);
    const musicCard = convo.find(b => b.kind === 'music_card');
    expect(musicCard).toBeDefined();

    useMusicStore.getState().setSession({
      sessionId: 'music-card-session',
      packageName: 'com.apple.android.music',
      appName: 'Apple Music',
      title: 'Time Has Told Me',
      artist: 'Nick Drake',
      album: 'Five Leaves Left',
      artworkUri: null,
      durationMs: 60000,
      positionMs: 52000,
      isPlaying: false,
      playbackState: 'paused',
      playbackSpeed: 1,
      canPlay: true,
      canPause: true,
      canSkipNext: true,
      canSkipPrevious: true,
      canSeek: true,
      updatedAt: Date.now(),
    });
    useLyricsStore.getState().setDocument(songDoc, 'line');
    useLyricsStore.getState().updatePosition(52000, 'line');

    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(SynchronizedLyricsView, {
            document: useLyricsStore.getState().document,
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'chat_messages',
            displayMode: 'line',
          }),
        );
      });

      const cardNode = tree!.root.find(
        n =>
          n.type === View &&
          n.props.testID === `chat-music-card-${musicCard!.side}-${musicCard!.lineIndex}`,
      );
      const cardText = extractText(cardNode.children);
      expect(cardText).toContain('Time Has Told Me');
      expect(cardText).toContain('Nick Drake');
      expect(cardText).toContain('Music');
      expect(cardText).toContain(musicCard!.timestampLabel);

      // Play icon button exists inside music_card
      const playBtn = cardNode.find(
        n =>
          n.type === Pressable &&
          n.props.testID === `chat-music-card-play-${musicCard!.lineIndex}`,
      );
      expect(playBtn).toBeTruthy();

      // Map card excludes LRCLIB lyrics source provider detail
      const mapCard0 = tree!.root.find(
        n =>
          n.type === View &&
          n.props.testID === `chat-rich-card-${convo[0]!.side}-0`,
      );
      expect(extractText(mapCard0.children)).not.toContain('LRCLIB');

      // When artist is missing, falls back to Album name ('Five Leaves Left')
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          artist: '',
          album: 'Five Leaves Left',
        });
        tree!.update(
          React.createElement(SynchronizedLyricsView, {
            document: {...songDoc, artist: ''},
            syncState: useLyricsStore.getState().syncState,
            styleSettings: useSettingsStore.getState().lyricsStyle,
            presentation: 'chat_messages',
            displayMode: 'line',
          }),
        );
      });

      const updatedCardText = extractText(
        tree!.root.find(
          n =>
            n.type === View &&
            n.props.testID === `chat-music-card-${musicCard!.side}-${musicCard!.lineIndex}`,
        ).children,
      );
      expect(updatedCardText).toContain('Five Leaves Left');
    } finally {
      if (tree) act(() => tree!.unmount());
      act(() => {
        useMusicStore.getState().setSession(null);
      });
    }
  });
});
