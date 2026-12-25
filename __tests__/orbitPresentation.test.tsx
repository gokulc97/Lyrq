import React from 'react';
import {Image, Platform, StyleSheet, UIManager, View} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {ThemeProvider} from '@/core/theme/ThemeContext';
import {startPreview, stopPreview} from '@/features/lyrics/services/previewTrack';
import {LyrqNative} from '@/native/android/LyrqNative';

// These tests exercise the Android bridge, never the JS-only fallback.
jest.mock('@/features/lyrics/components/WavingDots', () => ({WavingDots: jest.fn()}));

it('keeps Orbit transparent over the shared album palette and follows the app font on both screens', () => {
  const os = Platform.OS;
  const settings = useSettingsStore.getState();
  const sync = jest.spyOn(LyrqNative, 'syncSurfaceConfig');
  let tree: renderer.ReactTestRenderer | undefined;
  try {
    Platform.OS = 'android';
    jest.spyOn(UIManager, 'getViewManagerConfig').mockReturnValue({Commands: {}});
    jest.spyOn(require('react-native'), 'requireNativeComponent', 'get').mockReturnValue(() => View);
    const {OrbitLyricsView, MusicBreak} = require('@/features/lyrics/components/OrbitLyricsView');
    startPreview();
    useMusicStore.getState().setSession({...useMusicStore.getState().session!, artworkUri: 'file:///cover.jpg'});
    settings.updateVisualEffects({enabled: true, effectType: 'album_art_generated'});
    settings.updateLyricsStyle({fontFamily: 'serif'});
    settings.updateSettings({lyricsPresentation: 'orbit'});
    settings.updateAppFont({fontFamily: 'poppins'});
    act(() => {
      tree = renderer.create(
        <ThemeProvider>
          <OrbitLyricsView cues={[{text: 'River', startMs: 0, endMs: 800}]} lineMode={false}
            styleSettings={useSettingsStore.getState().lyricsStyle} />
        </ThemeProvider>,
      );
    });
    const orbit = () => tree!.root.findByProps({testID: 'orbit-lyrics'});
    expect(orbit().props.fontFamily).toBe('Poppins-Bold');
    expect(orbit().props.gapTiming).toEqual([4000, useMusicStore.getState().session!.durationMs]);
    act(() => settings.updateSettings({musicGapMinimumMs: 6000}));
    expect(orbit().props.gapTiming[0]).toBe(6000);
    expect(tree!.root.findAllByType(Image)).toHaveLength(0);
    for (const view of tree!.root.findAllByType(View)) {
      expect(StyleSheet.flatten(view.props.style)?.backgroundColor).toBeUndefined();
    }
    act(() => settings.updateAppFont({fontFamily: 'mono'}));
    expect(orbit().props.fontFamily).toBe('monospace');
    const payload = JSON.parse(sync.mock.calls[sync.mock.calls.length - 1]![0]);
    expect(payload.musicGapMinimumMs).toBe(6000);
    expect(payload.lockscreen.orbitFontFamily).toBe('mono');
    expect(payload.lyricsFontFamily).toBe('serif');
    for (const presentation of ['fisheye', 'fisheye_visual'] as const) {
      act(() => {
        settings.updateSettings({lyricsPresentation: presentation});
        tree!.update(
          <ThemeProvider>
            <OrbitLyricsView cues={[{text: 'River', startMs: 0, endMs: 800}]}
              presentation={presentation} lineMode={false} syllableMode
              styleSettings={useSettingsStore.getState().lyricsStyle} />
          </ThemeProvider>,
        );
      });
      const canvas = tree!.root.findByProps({testID: `${presentation}-lyrics`});
      expect(canvas.props.presentation).toBe(presentation);
      expect(canvas.props.syllableMode).toBe(true);
      expect(canvas.props.fontFamily).toBe('monospace');
      expect(tree!.root.findAllByType(Image)).toHaveLength(0);
      const config = JSON.parse(sync.mock.calls[sync.mock.calls.length - 1]![0]);
      expect(config.lockscreen.presentation).toBe(presentation);
      expect(config.presentation).toBe(presentation);
    }
    for (const chat of [false, true]) {
      act(() => tree!.update(<MusicBreak gap={{startMs: 1200, endMs: 9200}} chat={chat} color="#ffffff" />));
      const pulse = tree!.root.findByProps({breakColor: '#ffffff'});
      expect(pulse.props.breakWindow).toEqual([1200, 9200, chat]);
      expect(pulse.props.playbackSnapshot).toHaveLength(4);
    }
  } finally {
    act(() => tree?.unmount());
    stopPreview();
    Platform.OS = os;
    jest.restoreAllMocks();
    useSettingsStore.setState(settings);
  }
});
