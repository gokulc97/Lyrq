import React from 'react';
import {Platform, UIManager, View} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {ThemeProvider} from '@/core/theme/ThemeContext';
import {startPreview, stopPreview} from '@/features/lyrics/services/previewTrack';
import {nativeLyricsLines, timedLyricsLines} from '@/features/lyrics/synchronization/nativeLyricsLines';
import {getFullScreenStyleLabel} from '@/features/lyrics/synchronization/lyricsModeController';
import type {LyricsDisplayMode} from '@/core/types';

jest.mock('@/features/lyrics/components/WavingDots', () => ({WavingDots: jest.fn()}));

it('uses one stable track for the six preview cards and changes reveal mode on the live clock', () => {
  const os = Platform.OS;
  const settings = useSettingsStore.getState();
  let tree: renderer.ReactTestRenderer | undefined;
  try {
    Platform.OS = 'android';
    jest.spyOn(UIManager, 'getViewManagerConfig').mockReturnValue({Commands: {}});
    const bridge = jest.fn(() => View);
    jest.spyOn(require('react-native'), 'requireNativeComponent', 'get').mockReturnValue(bridge);
    const {ChatMotionView} = require('@/features/lyrics/components/ChatMotionView');
    expect(bridge).toHaveBeenCalledWith('LyrqChatMotionView');
    expect(getFullScreenStyleLabel('chat_motion')).toBe('CHAT MOTION');
    expect(getFullScreenStyleLabel('chat_messages')).toBe('CHAT');
    startPreview();
    const doc = useLyricsStore.getState().document!;
    const session = useMusicStore.getState().session!;
    useSettingsStore.setState({lyricsSyncOffsetMs: -75});
    const draw = (mode: LyricsDisplayMode) => (
      <ThemeProvider><ChatMotionView document={doc} displayMode={mode}
        styleSettings={settings.lyricsStyle} /></ThemeProvider>
    );
    act(() => { tree = renderer.create(draw('line')); });
    const props = () => tree!.root.findByProps({testID: 'chat-motion-lyrics'}).props;
    const lines = props().lines;
    expect(lines).toHaveLength(6);
    expect(props().mode).toBe('line');
    expect(props().playbackSnapshot).toEqual([4025, session.updatedAt, 1, 1]);
    expect(lines[0].wordTiming.slice(-4)).toEqual([12, 17, 1750, 3800]);
    expect(lines[0].syllableTiming.slice(-8)).toEqual([12, 14, 1750, 2400, 14, 17, 2400, 3800]);
    const native = nativeLyricsLines(doc);
    native.forEach((line, i) => expect(line).toMatchObject(lines[i]));
    for (const mode of ['word', 'syllable', 'phoneme'] as const) {
      act(() => tree!.update(draw(mode)));
      expect(props().mode).toBe(mode === 'phoneme' ? 'syllable' : mode);
      expect(props().lines).toBe(lines);
    }
    act(() => useMusicStore.getState().setSession({...session, isPlaying: false,
      playbackState: 'paused', positionMs: 1100, playbackSpeed: 1.5}));
    expect(props().playbackSnapshot).toEqual([1025, session.updatedAt, 0, 1.5]);
    act(() => useMusicStore.getState().setSession({...session, playbackState: 'buffering'}));
    expect(props().playbackSnapshot[2]).toBe(0);
    expect(props().lines).toBe(lines);
  } finally {
    act(() => tree?.unmount());
    stopPreview();
    useSettingsStore.setState(settings);
    Platform.OS = os;
    jest.restoreAllMocks();
  }
});

it('preserves Tamil syllables, punctuation, silent markers and estimates missing timings', () => {
  startPreview();
  try {
    const doc = useLyricsStore.getState().document!;
    const rows = timedLyricsLines({...doc, language: 'ta', lines: [
      {index: 0, text: 'மழை!', startTimeMs: 0, endTimeMs: 950, words: [
        {text: 'மழை', startTimeMs: 0, endTimeMs: 950, syllables: [
          {text: 'ம', startTimeMs: 0, endTimeMs: 310, source: 'native', confidence: 1},
          {text: 'ழை', startTimeMs: 310, endTimeMs: 950, source: 'native', confidence: 1},
        ]},
      ]},
      {index: 1, text: '', isInstrumental: true, startTimeMs: 950, endTimeMs: 1550},
      {index: 2, text: 'நீ வா', startTimeMs: 1550, endTimeMs: 3500},
    ]});
    expect(rows[0]!.syllableTiming).toEqual([0, 1, 0, 310, 1, 3, 310, 950]);
    expect(rows[0]!.text).toBe('மழை!');
    expect(rows[1]!.text).toBe('♪');
    expect(rows[1]!.wordTiming).toBeUndefined();
    expect(rows[2]!.wordTiming).toHaveLength(8);
  } finally {
    stopPreview();
  }
});
