import React from 'react';
import {Pressable} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {DEFAULT_COLOR_PAIRS} from '@/core/constants/colorPairs';
import {createThemeFromColorPair} from '@/core/theme/themes';
import {lyricsCacheRepository} from '@/database/repositories/LyricsCacheRepository';
import {
  lyricsDiscoveryEngine,
  resolveEffectiveDisplayMode,
} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {lyricsHistoryService} from '@/features/lyrics/services/lyricsHistoryService';
import {
  getAllFontOptions,
  resolveAppFontFamily,
  resolveLyricsFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {ColorSettingsScreen} from '@/features/settings/screens/ColorSettingsScreen';
import {FontSettingsScreen} from '@/features/settings/screens/FontSettingsScreen';
import {SurfaceCustomizationScreen} from '@/features/settings/screens/SurfaceCustomizationScreen';

describe('Lyrq Color Pairs, Custom Fonts, Surfaces & Sync Auto-Selection', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    useLyricsStore.getState().clear();
    lyricsCacheRepository.clearAll();
    lyricsHistoryService.clearSearchHistory();
    lyricsHistoryService.clearDownloadHistory();
  });

  it('uses Primary as background and Secondary as text by default, swaps cleanly, and adds custom color pairs', () => {
    const store = useSettingsStore.getState();
    expect(store.colorPairs.length).toBeGreaterThanOrEqual(DEFAULT_COLOR_PAIRS.length);

    const obsidian = DEFAULT_COLOR_PAIRS[0]!;
    const normalTheme = createThemeFromColorPair(obsidian, false);
    expect(normalTheme.background).toBe(obsidian.primary);
    expect(normalTheme.textPrimary).toBe(obsidian.secondary);
    expect(normalTheme.swapped).toBe(false);

    const swappedTheme = createThemeFromColorPair(obsidian, true);
    expect(swappedTheme.background).toBe(obsidian.secondary);
    expect(swappedTheme.textPrimary).toBe(obsidian.primary);
    expect(swappedTheme.swapped).toBe(true);

    const added = store.addColorPair({
      name: 'Sunset Teal',
      primary: '#0B132B',
      secondary: '#6FFFE9',
    });
    expect(useSettingsStore.getState().selectedColorPairId).toBe(added.id);
    expect(useSettingsStore.getState().colorPairs.some(p => p.id === added.id)).toBe(true);

    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockRoute = {key: 'ColorSettings', name: 'ColorSettings'} as any;
    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(ColorSettingsScreen, {navigation: mockNav, route: mockRoute}),
        );
      });
      const swapToggle = tree!.root.findByProps({testID: 'swap-colors-toggle'});
      const before = useSettingsStore.getState().swapColors;
      act(() => swapToggle.props.onValueChange(!before));
      expect(useSettingsStore.getState().swapColors).toBe(!before);
    } finally {
      if (tree) act(() => tree!.unmount());
      useSettingsStore.getState().deleteColorPair(added.id);
      if (useSettingsStore.getState().swapColors) {
        useSettingsStore.getState().toggleSwapColors();
      }
    }
  });

  it('keeps App Font separate from Lyrics-Only Font and supports uploaded custom .ttf/.otf fonts in dropdown', () => {
    const customFont = {
      id: 'custom_101',
      name: 'Inter Display',
      nativeFontName: 'custom_101',
      filePath: 'mock://fonts/custom_101.otf',
      extension: 'otf' as const,
      addedAt: Date.now(),
    };

    useSettingsStore.getState().addCustomFont(customFont);
    const options = getAllFontOptions(useSettingsStore.getState().customFonts);
    expect(options.some(o => o.id === 'custom_101' && o.label.includes('Inter Display'))).toBe(true);

    // Changing App Font does NOT overwrite Lyrics-Only Font
    useSettingsStore.getState().updateLyricsStyle({fontFamily: 'poppins'});
    useSettingsStore.getState().updateAppFont({fontFamily: 'custom_101', fontSizeScale: 1.15});
    expect(useSettingsStore.getState().lyricsStyle.fontFamily).toBe('poppins');
    expect(
      resolveAppFontFamily(
        useSettingsStore.getState().appFont.fontFamily,
        useSettingsStore.getState().customFonts,
      ),
    ).toBe('custom_101');

    // Setting Lyrics-Only Font to custom font resolves for lyrics views
    useSettingsStore.getState().updateLyricsStyle({fontFamily: 'custom_101'});
    expect(
      resolveLyricsFontFamily(
        useSettingsStore.getState().lyricsStyle.fontFamily,
        'Hello world',
        'en',
        useSettingsStore.getState().customFonts,
      ),
    ).toBe('custom_101');

    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockRoute = {key: 'FontSettings', name: 'FontSettings'} as any;
    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(FontSettingsScreen, {navigation: mockNav, route: mockRoute}),
        );
      });
      const dropdownBtn = tree!.root.findByProps({testID: 'font-dropdown-trigger'});
      act(() => dropdownBtn.props.onPress());
      expect(tree!.root.findByProps({testID: 'font-dropdown-list'})).toBeTruthy();
    } finally {
      if (tree) act(() => tree!.unmount());
      useSettingsStore.getState().updateLyricsStyle({fontFamily: 'poppins'});
      useSettingsStore.getState().updateAppFont({fontFamily: 'poppins', fontSizeScale: 1.0});
    }
  });

  it('auto-selects highest sync level (word > line) across providers and converts to phoneme canonical JSON', async () => {
    jest.spyOn(lyricsDiscoveryEngine.lrclibProvider, 'search').mockResolvedValue([
      {
        id: 'lrclib:line1',
        title: 'Starlight',
        artist: 'Muse',
        durationMs: 240_000,
        provider: 'lrclib',
        syncLevel: 'line',
        timingSource: 'native',
        syncedLyrics: '[00:01.00] Hold you in my arms\n[00:04.50] Far away',
      },
    ]);
    jest.spyOn(lyricsDiscoveryEngine.neteaseProvider, 'search').mockResolvedValue([
      {
        id: 'netease:word1',
        title: 'Starlight',
        artist: 'Muse',
        durationMs: 240_000,
        provider: 'netease',
        syncLevel: 'word',
        timingSource: 'native',
        syllableLines: [
          {
            index: 0,
            text: 'Hold you in my arms',
            startTimeMs: 1000,
            endTimeMs: 4200,
            words: [
              {text: 'Hold', startTimeMs: 1000, endTimeMs: 1800, timingOrigin: 'provider'},
              {text: 'you', startTimeMs: 1800, endTimeMs: 2400, timingOrigin: 'provider'},
              {text: 'in', startTimeMs: 2400, endTimeMs: 2900, timingOrigin: 'provider'},
              {text: 'my', startTimeMs: 2900, endTimeMs: 3500, timingOrigin: 'provider'},
              {text: 'arms', startTimeMs: 3500, endTimeMs: 4200, timingOrigin: 'provider'},
            ],
          },
        ],
      },
    ]);
    jest.spyOn(lyricsDiscoveryEngine.lyricsOvhProvider, 'search').mockResolvedValue([]);
    jest.spyOn(lyricsDiscoveryEngine.embeddedProvider, 'search').mockResolvedValue([]);

    const result = await lyricsDiscoveryEngine.discover(
      {title: 'Starlight', artist: 'Muse', durationMs: 240_000},
      {
        bypassCache: true,
        autoSelectBestSync: true,
        preferredSyncMode: 'auto_best',
        autoConvertToPhoneme: true,
      },
    );

    expect(result.document).not.toBeNull();
    expect(result.document?.provider).toBe('netease');
    expect(result.document?.syncLevel).toBe('word');
    expect(resolveEffectiveDisplayMode(result.document, 'auto_best')).toBe('word');
    // Auto-converted canonical JSON preserves word confidence=1 and generates phoneme level
    expect(result.document?.canonicalSource?.processing.conversionSummary?.wordConfidence).toBe(1);
    expect(result.document?.canonicalSource?.processing.conversionSummary?.targetLevel).toBe(
      'phoneme',
    );
  });

  it('persists search history, download history, and configures Android surface background modes', () => {
    const sHist = lyricsHistoryService.recordSearch({
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      bestProvider: 'lrclib',
      bestSyncLevel: 'word',
      resultCount: 2,
    });
    expect(sHist[0]?.title).toBe('Blinding Lights');

    const dHist = lyricsHistoryService.recordDownload({
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      provider: 'lrclib',
      syncLevel: 'word',
      originalFormat: 'LRC',
      filePath: 'mock://Lyrq/Downloads/The_Weeknd/Blinding_Lights.json',
      filename: 'Blinding_Lights.json',
    });
    expect(dHist[0]?.filename).toBe('Blinding_Lights.json');

    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockRoute = {
      key: 'SurfaceCustomization',
      name: 'SurfaceCustomization',
      params: {surface: 'lockscreen' as const},
    } as any;
    let tree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        tree = renderer.create(
          React.createElement(SurfaceCustomizationScreen, {
            navigation: mockNav,
            route: mockRoute,
          }),
        );
      });
      const solidBtn = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'surface-bg-solid_color');
      expect(solidBtn).toBeTruthy();
      act(() => solidBtn!.props.onPress());
      expect(useSettingsStore.getState().surfaces.lockscreen.backgroundMode).toBe('solid_color');

      const transparentBtn = tree!.root
        .findAllByType(Pressable)
        .find(n => n.props.testID === 'surface-bg-transparent');
      act(() => transparentBtn!.props.onPress());
      expect(useSettingsStore.getState().surfaces.lockscreen.backgroundMode).toBe('transparent');
    } finally {
      if (tree) act(() => tree!.unmount());
    }
  });
});
