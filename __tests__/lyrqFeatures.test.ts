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
      cubic: (x: number) => x,
    },
  };
});

import React from 'react';
import {Dimensions, Pressable, StyleSheet} from 'react-native';
import {SafeAreaInsetsContext} from 'react-native-safe-area-context';
import renderer, {act} from 'react-test-renderer';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {DEFAULT_COLOR_PAIRS} from '@/core/constants/colorPairs';
import {DEFAULT_LYRICS_STYLE} from '@/core/constants/defaults';
import {createThemeFromColorPair} from '@/core/theme/themes';
import {ThemeProvider} from '@/core/theme/ThemeContext';
import {lyricsCacheRepository} from '@/database/repositories/LyricsCacheRepository';
import {
  lyricsDiscoveryEngine,
  resolveEffectiveDisplayMode,
} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {HomeLyricsScreen} from '@/features/lyrics/screens/HomeLyricsScreen';
import {playerEdges} from '@/features/lyrics/components/playerEdges';
import {lyricsHistoryService} from '@/features/lyrics/services/lyricsHistoryService';
import {resolveLyricsColorsForMode} from '@/features/lyrics/synchronization/lyricsColorResolver';
import {
  getAllFontOptions,
  resolveAppFontFamily,
  resolveLyricsFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {ColorSettingsScreen} from '@/features/settings/screens/ColorSettingsScreen';
import {FontSettingsScreen} from '@/features/settings/screens/FontSettingsScreen';
import {LyricsSettingsScreen} from '@/features/settings/screens/LyricsSettingsScreen';
import {LyricsSyncSettingsScreen} from '@/features/settings/screens/LyricsSyncSettingsScreen';
import {SurfaceCustomizationScreen} from '@/features/settings/screens/SurfaceCustomizationScreen';

describe('Lyrq Color Pairs, Custom Fonts, Surfaces & Sync Auto-Selection', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    useLyricsStore.getState().clear();
    lyricsCacheRepository.clearAll();
    lyricsHistoryService.clearSearchHistory();
    for (const entry of lyricsHistoryService.getDownloadHistory()) {
      lyricsHistoryService.removeDownloadEntry(entry.filePath);
    }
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

  it('uses the portrait camera strip only when the camera fits between brand and buttons', () => {
    const camera = {width: 390, height: 844, top: 6, bottom: 28, left: 184, right: 206};
    const insets = {top: 32, left: 0, right: 0, bottom: 0};
    const gap = {x: 74, width: 154};
    expect(playerEdges(390, 844, insets, camera, gap).top).toBe(0);
    expect(playerEdges(390, 844, insets, {...camera, right: 260}, gap).top).toBe(32);
    expect(playerEdges(390, 844, insets, {...camera, left: 40}, gap).top).toBe(32);
    expect(playerEdges(390, 844, insets, camera, null).top).toBe(32);
    expect(playerEdges(390, 844, {...insets, top: 0}, camera, null).top).toBe(28);
  });

  it('extends only the landscape rows that clear the camera', () => {
    const camera = {width: 844, height: 390, top: 184, bottom: 206, left: 6, right: 28};
    const insets = {top: 0, left: 32, right: 0, bottom: 0};
    const layout = playerEdges(844, 390, insets, camera, null);
    expect(layout.left).toBe(36);
    expect(layout.left + layout.headerMargin).toBe(16);
    expect(layout.left + layout.controlsMargin).toBe(16);
    expect(playerEdges(844, 390, {...insets, left: 0}, camera, null).left).toBe(32);
    expect(playerEdges(844, 390, insets, {...camera, top: 8}, null).headerMargin).toBe(0);
    expect(playerEdges(844, 390, insets, {...camera, bottom: 360}, null).controlsMargin).toBe(0);
    expect(playerEdges(844, 390, insets, {...camera, width: 390}, null).headerMargin).toBe(0);
  });

  it.each([
    {width: 390, height: 844, top: 32, left: 0, right: 0},
    {width: 844, height: 390, top: 0, left: 32, right: 0},
    {width: 844, height: 390, top: 0, left: 0, right: 32},
  ])('keeps the background continuous around the cutout at $width × $height (left $left)', ({width, height, top, left, right}) => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({width, height, scale: 2, fontScale: 1});
    let tree!: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(React.createElement(
        SafeAreaInsetsContext.Provider, {value: {top, left, right, bottom: 0}},
        React.createElement(ThemeProvider, null,
          React.createElement(HomeLyricsScreen, {navigation: {} as any, route: {} as any}),
        ),
      ));
    });
    try {
      const style = (testID: string) => StyleSheet.flatten(tree.root.findByProps({testID}).props.style);
      const root = style('home-screen-root');
      const card = style('home-player-card');
      expect(root.paddingTop ?? 0).toBe(0);
      expect(root.paddingLeft ?? 0).toBe(0);
      expect(card.backgroundColor).toBeUndefined();
      expect(card.paddingTop).toBe(top);
      expect(card.paddingLeft).toBeGreaterThanOrEqual(left);
      expect(style('home-lyrics-tap-area').marginRight).toBe(right);
      expect(card.borderBottomWidth ?? 0).toBe(0);
      expect(card.borderRightWidth).toBe(width > height ? 1 : 0);
    } finally {
      act(() => tree.unmount());
    }
  });

  it('supports a shared player background, tap-to-reveal lyrics controls and song navigation', () => {
    jest.useFakeTimers();
    const pair = DEFAULT_COLOR_PAIRS[1]!; // Midnight Ice: primary #081426, secondary #67E8F9
    const theme = createThemeFromColorPair(pair, false);
    const solidColors = resolveLyricsColorsForMode(DEFAULT_LYRICS_STYLE, 'word', theme.isLight, true, {
      enabled: true,
      textColor: theme.textPrimary,
    });
    expect(solidColors.activeColor).toBe(pair.secondary);

    const mockNav = {goBack: jest.fn(), navigate: jest.fn()} as any;
    const mockHomeRoute = {key: 'HomeLyrics', name: 'HomeLyrics'} as any;
    const mockSettingsRoute = {key: 'LyricsSettings', name: 'LyricsSettings'} as any;

    useSettingsStore.getState().selectColorPair(pair.id);
    useSettingsStore.getState().updateVisualEffects({effectType: 'solid_color', enabled: true});
    useSettingsStore.getState().updateSettings({
      homeControlsAutoHide: true,
      homeControlsAutoHideMs: 3000,
    });
    useMusicStore.getState().setSession({
      sessionId: 's-home-1',
      packageName: 'com.spotify.music',
      appName: 'Spotify',
      title: 'Toxic',
      artist: 'Britney Spears',
      album: 'In the Zone',
      artworkUri: null,
      artworkPrimaryColor: null,
      artworkSecondaryColor: null,
      artworkAccentColor: null,
      durationMs: 199_000,
      positionMs: 74_000,
      isPlaying: true,
      playbackState: 'playing',
      playbackSpeed: 1,
      canPlay: true,
      canPause: true,
      canSkipNext: true,
      canSkipPrevious: true,
      canSeek: true,
      updatedAt: Date.now(),
    });

    let homeTree: renderer.ReactTestRenderer | null = null;
    let settingsTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        homeTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(HomeLyricsScreen, {navigation: mockNav, route: mockHomeRoute}),
          ),
        );
      });

      const rootScreen = homeTree!.root.findByProps({testID: 'home-screen-root'});
      const playerCard = homeTree!.root.findByProps({testID: 'home-player-card'});
      const lyricsArea = homeTree!.root.findByProps({testID: 'home-lyrics-tap-area'});

      // Single unified background layer sits on root behind both Player and Lyrics (no split cards)
      expect(
        rootScreen.findAllByProps({testID: 'music-effects-card-solid_color'}).length,
      ).toBeGreaterThan(0);
      expect(playerCard.findAllByProps({testID: 'music-effects-card-solid_color'})).toHaveLength(0);
      expect(lyricsArea.findAllByProps({testID: 'music-effects-card-solid_color'})).toHaveLength(0);

      // Sync & Details box holds compact L/W/S box (green/yellow) and Details (i) icon next to it inside Player Card
      expect(playerCard.findAllByProps({testID: 'home-player-mode-btn'})).toHaveLength(0);
      expect(playerCard.findAllByProps({testID: 'home-player-search-btn'})).toHaveLength(0);
      expect(playerCard.findAllByProps({testID: 'home-header-search-btn'})).toHaveLength(0);
      expect(lyricsArea.findAllByProps({testID: 'home-header-search-btn'})).toHaveLength(0);
      const syncDetailsBox = playerCard.findByProps({testID: 'home-sync-details-box'});
      expect(StyleSheet.flatten(syncDetailsBox.props.style)).toMatchObject({
        flexDirection: 'row',
        alignItems: 'center',
      });
      const sync = syncDetailsBox.findByProps({testID: 'home-sync-level-pill'});
      expect(syncDetailsBox.findByProps({testID: 'home-lyrics-details-icon'})).toBeTruthy();
      expect(playerCard.findByProps({testID: 'home-lyrics-studio-btn'})).toBeTruthy();
      // Sync box shows single letter (W / L / S) and switches dot color yellow (#FACC15) -> green (#22C55E)
      expect(syncDetailsBox.findByProps({testID: 'home-sync-letter'}).props.children).toBe('W');
      expect(
        playerCard.findByProps({testID: 'home-sync-status-dot'}).props.style[1].backgroundColor,
      ).toBe('#FACC15');

      act(() => {
        useLyricsStore.getState().setDocument(
          {
            id: 'native-word-doc',
            title: 'Toxic',
            artist: 'Britney Spears',
            durationMs: 199_000,
            provider: 'netease',
            syncLevel: 'word',
            timingSource: 'native',
            language: 'en',
            confidence: 0.99,
            plainLyrics: 'Baby',
            lines: [
              {
                index: 0,
                text: 'Baby',
                startTimeMs: 1000,
                endTimeMs: 2500,
                words: [
                  {
                    id: 'w1',
                    text: 'Baby',
                    startTimeMs: 1000,
                    endTimeMs: 2500,
                    timingOrigin: 'provider',
                  },
                ],
              },
            ],
            retrievedAt: Date.now(),
          },
          'word',
        );
      });
      expect(
        playerCard.findByProps({testID: 'home-sync-status-dot'}).props.style[1].backgroundColor,
      ).toBe('#22C55E');

      // Clicking sync box cycles W -> S -> L -> W (no phoneme in presentation switching)
      act(() => sync.props.onPress());
      expect(syncDetailsBox.findByProps({testID: 'home-sync-letter'}).props.children).toBe('S');
      act(() => sync.props.onPress());
      expect(syncDetailsBox.findByProps({testID: 'home-sync-letter'}).props.children).toBe('L');
      act(() => sync.props.onPress());
      expect(syncDetailsBox.findByProps({testID: 'home-sync-letter'}).props.children).toBe('W');

      const flatStyle = (node: any) =>
        StyleSheet.flatten(
          typeof node.props.style === 'function' ? node.props.style({pressed: false}) : node.props.style,
        );

      // Music source + Audio device boxes live inside Player Card without sample-rate kHz details,
      // and tapping Source App box redirects to the active music player's Now Playing UI
      const {LyrqNative} = require('@/native/android/LyrqNative');
      const {
        ArrowDownIcon,
        ArrowLeftIcon,
        ArrowRightIcon,
        ArrowUpIcon,
        PauseBarsIcon,
      } = require('@/core/components/LyricsIcons');
      const openSourceSpy = jest.spyOn(LyrqNative, 'openMusicSourceApp').mockResolvedValue(true);
      act(() => {
        useSystemStore.getState().setAudioOutput({
          category: 'bluetooth_headphones',
          deviceName: 'MUSTANG',
          isExternal: true,
          connectionType: 'Bluetooth',
          bluetoothCodec: 'LDAC',
          sampleRateHz: 96000,
        });
      });
      const sourceBox = playerCard.findByProps({testID: 'home-player-source-box'});
      const outputBox = playerCard.findByProps({testID: 'home-player-output-box'});
      expect(flatStyle(sourceBox).borderRadius).toBe(0);
      expect(flatStyle(outputBox).borderRadius).toBe(0);
      expect(sourceBox.findByProps({testID: 'home-player-source-name'}).props.children).toBe('Spotify');
      expect(outputBox.findByProps({testID: 'home-player-output-name'}).props.children).toBe('MUSTANG');
      act(() => {
        sourceBox.props.onPress();
      });
      expect(openSourceSpy).toHaveBeenCalledWith('com.spotify.music');
      openSourceSpy.mockClear();
      const playerTexts = playerCard
        .findAllByType('Text' as any)
        .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
      expect(playerTexts).toContain('Spotify');
      expect(playerTexts).toContain('MUSTANG');
      expect(playerTexts.some(t => t.includes('kHz'))).toBe(false);
      expect(playerTexts).not.toContain('WORD · Poppins');
      expect(homeTree!.root.findByProps({testID: 'home-player-title'}).props.children).toBe('Toxic');
      expect(homeTree!.root.findByProps({testID: 'home-player-artist-album'}).props.children).toBe(
        'Britney Spears · In the Zone',
      );
      expect(homeTree!.root.findByProps({testID: 'home-player-time-elapsed'})).toBeTruthy();

      const overlay = lyricsArea.findByProps({testID: 'home-lyrics-controls-overlay'});
      expect(StyleSheet.flatten(overlay.props.style).position).toBe('absolute');
      expect(overlay.findAllByProps({testID: 'home-lyrics-details-icon'})).toHaveLength(0);
      expect(overlay.findAllByProps({testID: 'home-lyrics-style-btn'})).toHaveLength(0);
      const expandBtn = overlay.findByProps({testID: 'home-lyrics-fullscreen-btn'});
      expect(expandBtn).toBeTruthy();
      expect(flatStyle(expandBtn).borderRadius).toBe(0);
      expect(lyricsArea.findAllByProps({testID: 'home-sync-level-pill'})).toHaveLength(0);
      expect(lyricsArea.findAllByProps({testID: 'home-lyrics-studio-btn'})).toHaveLength(0);

      // Style picker icon moved onto Player Card next to Next button with 0px corners
      const styleBgBox = playerCard.findByProps({testID: 'home-style-bg-box'});
      const selector = styleBgBox.findByProps({testID: 'home-lyrics-style-btn'});
      const bgBtn = styleBgBox.findByProps({testID: 'home-lyrics-studio-btn'});
      expect(flatStyle(selector).borderRadius).toBe(0);
      expect(flatStyle(bgBtn).borderRadius).toBe(0);
      expect(flatStyle(syncDetailsBox.findByProps({testID: 'home-lyrics-details-icon'})).borderRadius).toBe(0);
      expect(flatStyle(syncDetailsBox.findByProps({testID: 'home-sync-status-dot'})).borderRadius).toBe(0);

      // Tapping BG icon opens Lyrics Background Settings popup without text size slider (moved to Style popup)
      const startSize = useSettingsStore.getState().lyricsStyle.fontSize;
      act(() => {
        bgBtn.props.onPress();
      });
      expect(mockNav.navigate).not.toHaveBeenCalledWith('LyricsAnimationStudio');
      const bgPopup = homeTree!.root.findByProps({testID: 'home-bg-studio-popup'});
      expect(bgPopup.findByProps({testID: 'home-bg-effect-reference_gradient'})).toBeTruthy();
      expect(bgPopup.findAllByProps({testID: 'home-bg-studio-fontsize-inc'})).toHaveLength(0);
      act(() => {
        bgPopup.findByProps({testID: 'home-bg-studio-close'}).props.onPress();
      });
      expect(homeTree!.root.findAllByProps({testID: 'home-bg-studio-popup'})).toHaveLength(0);

      // Playback transport (Previous, Play/Pause, Next) is always visible; lyrics overlay icons & language button start hidden
      expect(
        homeTree!.root.findByProps({testID: 'home-player-controls-overlay'}).props.pointerEvents,
      ).toBe('auto');
      expect(
        homeTree!.root.findByProps({testID: 'home-lyrics-controls-overlay'}).props.pointerEvents,
      ).toBe('none');
      expect(
        overlay.findByProps({testID: 'home-lyrics-language-pill'}),
      ).toBeTruthy();

      // Tapping the screen reveals overlay icons and does NOT navigate away
      act(() => {
        rootScreen.props.onStartShouldSetResponderCapture();
      });
      expect(mockNav.navigate).not.toHaveBeenCalledWith('FullScreenMusicPlayer');
      expect(
        homeTree!.root.findByProps({testID: 'home-player-controls-overlay'}).props.pointerEvents,
      ).toBe('auto');
      expect(
        homeTree!.root.findByProps({testID: 'home-lyrics-controls-overlay'}).props.pointerEvents,
      ).toBe('auto');

      // Opening the Style picker from the Player Card exposes Lyrics Text Size and renews the auto-hide timeout
      act(() => {
        jest.advanceTimersByTime(2000);
        rootScreen.props.onStartShouldSetResponderCapture();
        selector.props.onPress();
      });
      act(() => { jest.advanceTimersByTime(2999); });
      const stylePopup = homeTree!.root.findByProps({testID: 'home-lyrics-style-picker'});
      expect(stylePopup).toBeTruthy();
      const offsetControl = (id: string) => stylePopup.findByProps({testID: 'home-lyrics-offset-' + id});
      act(() => { offsetControl('reset').props.onPress(); });
      act(() => {
        offsetControl('later').props.onPress();
        offsetControl('later').props.onPress();
      });
      expect(offsetControl('value').props.children).toBe('-50 ms');
      expect(useSettingsStore.getState().lyricsSyncOffsetMs).toBe(-50);
      act(() => { offsetControl('reset').props.onPress(); });
      act(() => { offsetControl('earlier').props.onPress(); });
      expect(offsetControl('value').props.children).toBe('+25 ms');
      act(() => { offsetControl('reset').props.onPress(); });
      expect(offsetControl('value').props.children).toBe('0 ms');
      act(() => {
        stylePopup.findByProps({testID: 'home-lyrics-style-fontsize-inc'}).props.onPress();
      });
      expect(useSettingsStore.getState().lyricsStyle.fontSize).toBe(Math.min(46, startSize + 2));
      expect(homeTree!.root.findByProps({testID: 'home-style-orbit'})).toBeTruthy();
      expect(homeTree!.root.findByProps({testID: 'home-style-fisheye'})).toBeTruthy();
      expect(homeTree!.root.findByProps({testID: 'home-style-fisheye_visual'})).toBeTruthy();
      expect(homeTree!.root.findByProps({testID: 'home-style-chat_messages'})).toBeTruthy();
      expect(homeTree!.root.findByProps({testID: 'home-style-chat_motion'})).toBeTruthy();
      expect(overlay.props.pointerEvents).toBe('auto');
      act(() => {
        jest.advanceTimersByTime(2999);
      });
      expect(homeTree!.root.findByProps({testID: 'home-lyrics-style-picker'})).toBeTruthy();
      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(homeTree!.root.findAllByProps({testID: 'home-lyrics-style-picker'})).toHaveLength(0);
      expect(
        homeTree!.root.findByProps({testID: 'home-player-controls-overlay'}).props.pointerEvents,
      ).toBe('auto');
      expect(
        homeTree!.root.findByProps({testID: 'home-lyrics-controls-overlay'}).props.pointerEvents,
      ).toBe('none');

      // Clicking Song Name expands Player Details with Up back arrow in portrait, vector Pause icon, and clickable source + output boxes
      act(() => {
        homeTree!.root.findByProps({testID: 'home-player-song-title-btn'}).props.onPress();
      });
      expect(mockNav.navigate).not.toHaveBeenCalledWith('FullScreenMusicPlayer');
      const expandedDetails = homeTree!.root.findByProps({testID: 'home-expanded-player-details'});
      expect(expandedDetails).toBeTruthy();
      expect(expandedDetails.findAllByProps({testID: 'home-player-to-lyrics-btn'})).toHaveLength(0);
      expect(expandedDetails.findByProps({testID: 'home-sync-details-box'})).toBeTruthy();
      expect(expandedDetails.findByProps({testID: 'home-style-bg-box'})).toBeTruthy();
      expect(
        expandedDetails.findByProps({testID: 'home-player-collapse-btn'}).findAllByType(ArrowUpIcon).length,
      ).toBe(1);
      expect(
        expandedDetails.findByProps({testID: 'details-playback-playpause-btn'}).findAllByType(PauseBarsIcon).length,
      ).toBe(1);
      expect(expandedDetails.findByProps({testID: 'home-player-source-box'})).toBeTruthy();
      expect(expandedDetails.findByProps({testID: 'home-player-output-box'})).toBeTruthy();
      act(() => {
        expandedDetails.findByProps({testID: 'home-player-source-box'}).props.onPress();
      });
      expect(openSourceSpy).toHaveBeenCalledWith('com.spotify.music');
      act(() => {
        expandedDetails.findByProps({testID: 'home-player-collapse-btn'}).props.onPress();
      });
      expect(homeTree!.root.findAllByProps({testID: 'home-expanded-player-details'})).toHaveLength(0);

      // Clicking Expand icon opens Full Lyrics with top bar hidden until screen tap,
      // exposing Play/Pause next to Sync level, Style/BG/Search/Info and Down back arrow (no prev/next, hamburger menu, or title)
      act(() => {
        homeTree!.root.findByProps({testID: 'home-lyrics-fullscreen-btn'}).props.onPress();
      });
      expect(mockNav.navigate).not.toHaveBeenCalledWith('FullScreenLyrics');
      expect(homeTree!.root.findAllByProps({testID: 'home-player-card'})).toHaveLength(0);
      const initialExpandedOverlay = homeTree!.root.findByProps({
        testID: 'home-expanded-lyrics-overlay',
      });
      expect(initialExpandedOverlay.props.pointerEvents).toBe('none');
      expect(initialExpandedOverlay.findAllByProps({testID: 'home-expanded-lyrics-title'})).toHaveLength(0);
      expect(initialExpandedOverlay.findAllByProps({testID: 'home-expanded-lyrics-menu-btn'})).toHaveLength(0);
      expect(initialExpandedOverlay.findAllByProps({testID: 'home-expanded-prev-btn'})).toHaveLength(0);
      expect(initialExpandedOverlay.findAllByProps({testID: 'home-expanded-next-btn'})).toHaveLength(0);
      expect(initialExpandedOverlay.findByProps({testID: 'home-expanded-playpause-btn'})).toBeTruthy();
      expect(initialExpandedOverlay.findByProps({testID: 'home-sync-level-pill'})).toBeTruthy();
      expect(initialExpandedOverlay.findByProps({testID: 'home-lyrics-style-btn'})).toBeTruthy();
      expect(initialExpandedOverlay.findByProps({testID: 'home-lyrics-studio-btn'})).toBeTruthy();
      expect(initialExpandedOverlay.findByProps({testID: 'home-expanded-lyrics-search-btn'})).toBeTruthy();
      expect(initialExpandedOverlay.findByProps({testID: 'home-lyrics-details-icon'})).toBeTruthy();
      expect(
        initialExpandedOverlay
          .findByProps({testID: 'home-lyrics-collapse-btn'})
          .findAllByType(ArrowDownIcon).length,
      ).toBe(1);

      // Tapping screen reveals Full Lyrics top bar, then auto-hides after delay
      act(() => {
        rootScreen.props.onStartShouldSetResponderCapture();
      });
      expect(
        homeTree!.root.findByProps({testID: 'home-expanded-lyrics-overlay'}).props.pointerEvents,
      ).toBe('auto');
      act(() => {
        jest.advanceTimersByTime(3000);
      });
      expect(
        homeTree!.root.findByProps({testID: 'home-expanded-lyrics-overlay'}).props.pointerEvents,
      ).toBe('none');
      act(() => {
        rootScreen.props.onStartShouldSetResponderCapture();
      });
      expect(
        homeTree!.root.findByProps({testID: 'home-expanded-lyrics-overlay'}).props.pointerEvents,
      ).toBe('auto');

      // Rotating to Landscape in expanded Lyrics maintains Full Lyrics with Right back arrow and no Prev/Next buttons
      act(() => {
        rootScreen.props.onLayout({nativeEvent: {layout: {width: 896, height: 411}}});
      });
      expect(StyleSheet.flatten(homeTree!.root.findByProps({testID: 'home-screen-root'}).props.style).flexDirection).toBe('row');
      expect(homeTree!.root.findAllByProps({testID: 'home-player-card'})).toHaveLength(0);
      const landscapeExpandedOverlay = homeTree!.root.findByProps({
        testID: 'home-expanded-lyrics-overlay',
      });
      expect(
        landscapeExpandedOverlay
          .findByProps({testID: 'home-lyrics-collapse-btn'})
          .findAllByType(ArrowRightIcon).length,
      ).toBe(1);
      expect(landscapeExpandedOverlay.findAllByProps({testID: 'home-expanded-prev-btn'})).toHaveLength(0);
      expect(landscapeExpandedOverlay.findAllByProps({testID: 'home-expanded-next-btn'})).toHaveLength(0);
      expect(landscapeExpandedOverlay.findByProps({testID: 'home-expanded-playpause-btn'})).toBeTruthy();

      act(() => landscapeExpandedOverlay.findByProps({testID: 'home-lyrics-style-btn'}).props.onPress());
      const widePicker = homeTree!.root.findByProps({testID: 'home-lyrics-style-picker'});
      expect(flatStyle(widePicker).maxWidth).toBe(760);
      expect(widePicker.findByProps({testID: 'home-lyrics-offset-value'}).props.children).toBe('0 ms');
      act(() => widePicker.findByProps({testID: 'home-lyrics-style-close'}).props.onPress());

      // Collapsing in Landscape returns to Default Landscape split view with Left expand arrow on the left side
      act(() => {
        homeTree!.root.findByProps({testID: 'home-lyrics-collapse-btn'}).props.onPress();
      });
      expect(homeTree!.root.findAllByProps({testID: 'home-expanded-lyrics-overlay'})).toHaveLength(0);
      const landscapeOverlay = homeTree!.root.findByProps({testID: 'home-lyrics-controls-overlay'});
      expect(landscapeOverlay.props.pointerEvents).toBe('auto');
      const landscapeControlBar = landscapeOverlay.findByProps({
        testID: 'home-lyrics-control-bar',
      });
      const firstBarChild = (landscapeControlBar.props.children as any[])[0];
      expect(firstBarChild.props.testID).toBe('home-lyrics-fullscreen-btn');
      expect(
        landscapeOverlay.findByProps({testID: 'home-lyrics-fullscreen-btn'}).findAllByType(ArrowLeftIcon).length,
      ).toBe(1);
      expect(StyleSheet.flatten(homeTree!.root.findByProps({testID: 'home-player-card'}).props.style).borderRightWidth).toBe(1);

      // Native source app icon URI renders image inside Source App box when provided
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          appIconUri: 'file:///cache/app_icons/icon_com.spotify.music.png',
        });
      });
      expect(
        homeTree!.root
          .findByProps({testID: 'home-player-source-box'})
          .findByProps({testID: 'home-player-source-app-icon-img'}).props.source.uri,
      ).toBe('file:///cache/app_icons/icon_com.spotify.music.png');

      // Switching songs maintains & restores album art colors across transient updates and track switches
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          title: 'Song A',
          artworkUri: 'https://cdn.example.com/a.jpg',
          artworkPrimaryColor: '#C83246',
          artworkSecondaryColor: '#244A72',
          artworkAccentColor: '#8B3E60',
        });
      });
      // Transient playback/metadata update on same track without colors preserves extracted colors
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          positionMs: 12000,
          artworkPrimaryColor: null,
          artworkSecondaryColor: null,
        });
      });
      expect(useMusicStore.getState().session?.artworkPrimaryColor).toBe('#C83246');
      // Switch to Song B without colors -> resolves when async colors arrive, then back to Song A -> restored immediately
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          title: 'Song B',
          artworkUri: 'https://cdn.example.com/b.jpg',
          artworkPrimaryColor: null,
          artworkSecondaryColor: null,
        });
      });
      expect(useMusicStore.getState().session?.artworkPrimaryColor).toBeNull();
      act(() => {
        useMusicStore.getState().setSession({
          ...useMusicStore.getState().session!,
          title: 'Song A',
          artworkUri: 'https://cdn.example.com/a.jpg',
          artworkPrimaryColor: null,
          artworkSecondaryColor: null,
        });
      });
      expect(useMusicStore.getState().session?.artworkPrimaryColor).toBe('#C83246');

      // Opening Song Details in Landscape puts Left back arrow next to Settings, rotates cleanly to Portrait, and collapses to Portrait Default
      act(() => {
        homeTree!.root.findByProps({testID: 'home-player-song-title-btn'}).props.onPress();
      });
      const landscapeDetails = homeTree!.root.findByProps({testID: 'home-expanded-player-details'});
      expect(landscapeDetails).toBeTruthy();
      expect(
        landscapeDetails.findByProps({testID: 'home-player-collapse-btn'}).findAllByType(ArrowLeftIcon).length,
      ).toBe(1);
      act(() => {
        rootScreen.props.onLayout({nativeEvent: {layout: {width: 411, height: 896}}});
      });
      expect(homeTree!.root.findByProps({testID: 'home-expanded-player-details'})).toBeTruthy();
      expect(homeTree!.root.findAllByProps({testID: 'home-lyrics-tap-area'})).toHaveLength(0);
      act(() => {
        homeTree!.root.findByProps({testID: 'home-player-collapse-btn'}).props.onPress();
      });
      expect(homeTree!.root.findAllByProps({testID: 'home-expanded-player-details'})).toHaveLength(0);
      expect(StyleSheet.flatten(homeTree!.root.findByProps({testID: 'home-player-card'}).props.style).borderRightWidth).toBe(0);

      // Default Sync Level settings removes Phoneme presentation choice while keeping Auto-Convert to Phoneme JSON
      let syncSettingsTree: renderer.ReactTestRenderer | null = null;
      act(() => {
        syncSettingsTree = renderer.create(
          React.createElement(LyricsSyncSettingsScreen, {
            navigation: mockNav,
            route: {key: 'LyricsSyncSettings', name: 'LyricsSyncSettings'} as any,
          }),
        );
      });
      expect(syncSettingsTree!.root.findAllByProps({testID: 'sync-pref-phoneme'})).toHaveLength(0);
      expect(syncSettingsTree!.root.findByProps({testID: 'sync-pref-syllable'})).toBeTruthy();
      expect(syncSettingsTree!.root.findByProps({testID: 'sync-auto-phoneme-switch'})).toBeTruthy();
      act(() => syncSettingsTree!.unmount());

      // Settings allows customizing auto-hide delay and toggle
      act(() => {
        settingsTree = renderer.create(
          React.createElement(LyricsSettingsScreen, {
            navigation: mockNav,
            route: mockSettingsRoute,
          }),
        );
      });
      expect(settingsTree!.root.findByProps({testID: 'music-gap-4s'}).props.accessibilityState.selected).toBe(true);
      act(() => settingsTree!.root.findByProps({testID: 'music-gap-6s'}).props.onPress());
      expect(useSettingsStore.getState().musicGapMinimumMs).toBe(6000);
      act(() => {
        settingsTree!.root.findByProps({testID: 'home-controls-delay-5s'}).props.onPress();
      });
      expect(useSettingsStore.getState().homeControlsAutoHideMs).toBe(5000);
    } finally {
      if (homeTree) act(() => homeTree!.unmount());
      if (settingsTree) act(() => settingsTree!.unmount());
      useSettingsStore.getState().selectColorPair(DEFAULT_COLOR_PAIRS[0]!.id);
      useSettingsStore
        .getState()
        .updateVisualEffects({effectType: 'reference_gradient', enabled: true});
      useSettingsStore.getState().updateSettings({
        musicGapMinimumMs: 4000,
        homeControlsAutoHide: true,
        homeControlsAutoHideMs: 3000,
      });
      useSystemStore.getState().setAudioOutput({
        category: 'phone_speaker',
        deviceName: 'Phone Speaker',
        isExternal: false,
        connectionType: 'Built-in Speaker',
      });
      jest.useRealTimers();
    }
  });

  it('renders active word/line highlights cleanly with zero text-shadow glow', () => {
    useMusicStore.getState().setSession(null);
    const {
      ActiveWordSpotlightView,
    } = require('@/features/lyrics/components/ActiveWordSpotlightView');
    const {
      SynchronizedLyricsView,
    } = require('@/features/lyrics/components/SynchronizedLyricsView');
    const {KaraokeLineText} = require('@/features/lyrics/components/KaraokeLineText');

    const redStyle = {
      ...DEFAULT_LYRICS_STYLE,
      modeColors: {
        ...DEFAULT_LYRICS_STYLE.modeColors,
        word: {activeColor: '#EF4444', completedColor: 'default'},
        syllable: {activeColor: '#EF4444', completedColor: 'default'},
        line: {activeColor: '#EF4444', completedColor: 'default'},
      },
    };
    const sampleDoc = {
      id: 'glow-check-1',
      title: 'Starboy',
      artist: 'The Weeknd',
      durationMs: 210_000,
      provider: 'lrclib',
      syncLevel: 'word' as const,
      timingSource: 'native' as const,
      language: 'en',
      confidence: 0.99,
      plainLyrics: 'All red',
      lines: [
        {
          index: 0,
          text: 'All red',
          startTimeMs: 1000,
          endTimeMs: 4000,
          words: [
            {id: 'w1', text: 'All', startTimeMs: 1000, endTimeMs: 2000, timingOrigin: 'provider' as const},
            {id: 'w2', text: 'red', startTimeMs: 2000, endTimeMs: 4000, timingOrigin: 'provider' as const},
          ],
        },
      ],
      retrievedAt: Date.now(),
    };
    useLyricsStore.getState().setDocument(sampleDoc, 'syllable');
    useLyricsStore.getState().updatePosition(2500, 'syllable');

    let spotTree: renderer.ReactTestRenderer | null = null;
    let immTree: renderer.ReactTestRenderer | null = null;
    try {
      act(() => {
        spotTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(ActiveWordSpotlightView, {
              document: sampleDoc,
              syncState: useLyricsStore.getState().syncState,
              styleSettings: redStyle,
            }),
          ),
        );
      });
      const kNode = spotTree!.root.findByType(KaraokeLineText);
      expect(kNode.props.enableGlow).toBe(false);
      expect(kNode.props.glowColorOverride).toBe('transparent');
      const spotTexts = spotTree!.root.findAllByType('Text' as any);
      spotTexts.forEach(t => {
        expect(StyleSheet.flatten(t.props.style)?.textShadowRadius ?? 0).toBe(0);
      });

      act(() => {
        immTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(SynchronizedLyricsView, {
              document: sampleDoc,
              syncState: useLyricsStore.getState().syncState,
              styleSettings: redStyle,
              presentation: 'fullscreen_immersive',
              displayMode: 'word',
            }),
          ),
        );
      });
      const immKaraoke = immTree!.root.findByType(KaraokeLineText);
      expect(immKaraoke.props.enableGlow).toBe(false);
      const immTexts = immTree!.root.findAllByType('Text' as any);
      immTexts.forEach(t => {
        expect(StyleSheet.flatten(t.props.style)?.textShadowRadius ?? 0).toBe(0);
      });
    } finally {
      if (spotTree) act(() => spotTree!.unmount());
      if (immTree) act(() => immTree!.unmount());
      useMusicStore.getState().setSession(null);
    }
  });

  it('consolidates Search results to Lyrq JSON + Source File, adds language details, omits Edit Sync, and gates Use Now to playing song returning to HomeLyrics', async () => {
    const {
      LyricsSearchScreen,
    } = require('@/features/lyrics/screens/LyricsSearchScreen');
    const {
      LyricsLibraryScreen,
    } = require('@/features/lyrics/screens/LyricsLibraryScreen');
    const {
      LyricsDetailsScreen,
    } = require('@/features/lyrics/screens/LyricsDetailsScreen');
    const {
      lyricsLocalStorageService,
    } = require('@/features/lyrics/services/lyricsLocalStorageService');
    const {lyricsSearchService} = require('@/features/lyrics/services/lyricsSearchService');
    const {LyrqNative} = require('@/native/android/LyrqNative');

    const extractText = (node: any): string => {
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(extractText).join('');
      if (node && node.children) return extractText(node.children);
      return '';
    };

    const godzillaDoc = {
      id: 'lrclib:godzilla-1',
      title: 'Godzilla',
      artist: 'Eminem, Juice WRLD',
      album: 'Music To Be Murdered By',
      durationMs: 211_000,
      provider: 'lrclib',
      originalFormat: 'LRC',
      syncLevel: 'word' as const,
      timingSource: 'native' as const,
      language: 'en',
      confidence: 0.98,
      plainLyrics: 'Ugh, you a monster',
      rawSyncedLyrics: '[00:01.00] <00:01.00>Ugh, <00:01.50>you',
      lines: [
        {
          index: 0,
          text: 'Ugh, you',
          startTimeMs: 1000,
          endTimeMs: 2500,
          words: [
            {id: 'gw1', text: 'Ugh,', startTimeMs: 1000, endTimeMs: 1500, timingOrigin: 'provider' as const},
            {id: 'gw2', text: 'you', startTimeMs: 1500, endTimeMs: 2500, timingOrigin: 'provider' as const},
          ],
        },
      ],
      retrievedAt: Date.now(),
    };

    jest.spyOn(lyricsSearchService, 'searchAllProviders').mockImplementation(async (_q, onProgress: any) => {
      const cards = [
        {
          providerId: 'lrclib',
          providerName: 'LRCLIB',
          status: 'found',
          statusMessage: 'Found (1)',
          items: [{candidate: {}, document: godzillaDoc, confidence: 0.98}],
        },
      ];
      onProgress(cards);
      return cards;
    });

    const mockNav = {
      goBack: jest.fn(),
      navigate: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    } as any;
    const mockRoute = {key: 'LyricsSearch', name: 'LyricsSearch'} as any;

    let tree: renderer.ReactTestRenderer | null = null;
    try {
      // A. No song playing (e.g. opened from Settings) -> Use Now must NOT show
      useMusicStore.getState().setSession(null);
      await act(async () => {
        tree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(LyricsSearchScreen, {navigation: mockNav, route: mockRoute}),
          ),
        );
      });
      const inputs = tree!.root.findAllByType(require('react-native').TextInput);
      act(() => {
        inputs[0]!.props.onChangeText('Godzilla');
        inputs[1]!.props.onChangeText('Eminem');
      });
      await act(async () => {
        await tree!.root.findByProps({testID: 'lyrics-search-submit-btn'}).props.onPress();
      });

      // Providers start collapsed; expand LRCLIB provider, then verify collapsed result metadata (short language code), then expand result for actions
      const textsBeforeExpand = tree!.root.findAllByType('Text' as any).map(n => extractText(n));
      expect(textsBeforeExpand.some(t => t.includes('Found (1)'))).toBe(true);
      expect(textsBeforeExpand).not.toContain('Export Source');

      act(() => {
        tree!.root.findByProps({testID: 'search-provider-expander-lrclib'}).props.onPress();
      });
      const textsAfterProvider = tree!.root.findAllByType('Text' as any).map(n => extractText(n));
      expect(textsAfterProvider.some(t => t.includes('EN · 98% · 1 lines · WORD · LRC'))).toBe(true);
      expect(textsAfterProvider).not.toContain('Add to Library');

      act(() => {
        tree!.root.findByProps({testID: 'search-result-expander-lrclib:godzilla-1'}).props.onPress();
      });
      const textsA = tree!.root.findAllByType('Text' as any).map(n => extractText(n));
      expect(textsA).toContain('Add to Library');
      expect(textsA).toContain('Lyrq JSON');
      expect(textsA).toContain('Source File');
      expect(textsA).toContain('Export Source');
      expect(textsA).not.toContain('Export Both');
      expect(textsA).not.toContain('Master JSON');
      expect(textsA).not.toContain('Edit Sync');
      expect(textsA).not.toContain('Phoneme JSON');
      expect(textsA).not.toContain('Use Now');

      // B. Song is playing matching Godzilla -> Use Now appears and returns to HomeLyrics (not FullScreenLyrics)
      act(() => {
        useMusicStore.getState().setSession({
          sessionId: 'godzilla-play',
          packageName: 'com.apple.android.music',
          appName: 'Apple Music',
          title: 'Godzilla (feat. Juice WRLD)',
          artist: 'Eminem',
          album: 'Music To Be Murdered By',
          artworkUri: null,
          durationMs: 211_000,
          positionMs: 1200,
          isPlaying: true,
          playbackState: 'playing',
          playbackSpeed: 1,
          canPlay: true,
          canPause: true,
          canSkipNext: true,
          canSkipPrevious: true,
          canSeek: true,
          updatedAt: Date.now(),
        });
      });

      // Add to Library saves BOTH Source File + Lyrq JSON offline, moves ADDED ✓ badge to top right
      const saveSourceSpy = jest.spyOn(LyrqNative, 'saveSourceFile');
      await act(async () => {
        await tree!.root.findByProps({testID: 'search-add-library-lrclib:godzilla-1'}).props.onPress();
      });
      expect(
        tree!.root.findByProps({testID: 'search-added-badge-lrclib:godzilla-1'}),
      ).toBeTruthy();

      const useNowBtn = tree!.root.findByProps({testID: 'search-use-now-lrclib:godzilla-1'});
      await act(async () => {
        await useNowBtn.props.onPress();
      });
      expect(mockNav.navigate).toHaveBeenCalledWith('HomeLyrics');
      expect(mockNav.navigate).not.toHaveBeenCalledWith('FullScreenLyrics');
      expect(saveSourceSpy).toHaveBeenCalledWith(
        'Downloads',
        'Eminem, Juice WRLD',
        'Godzilla',
        'Godzilla.lrc',
        '[00:01.00] <00:01.00>Ugh, <00:01.50>you',
      );
      const list = await lyricsLocalStorageService.listAll();
      const savedEntry = list.find((i: any) => i.title === 'Godzilla');
      expect(savedEntry).toBeTruthy();
      expect(savedEntry?.sourceFilePath).toContain('Godzilla.lrc');
      expect(savedEntry?.language).toBe('en');

      // A failed save used to take the fallback path and apply the old track.
      const {lyricsDownloadService} = require('@/features/lyrics/services/lyricsDownloadService');
      for (const fail of [false, true]) {
        const session = useMusicStore.getState().session!;
        const save = jest.spyOn(lyricsDownloadService, 'downloadProviderDocument').mockImplementationOnce(async () => {
          useMusicStore.getState().setSession({...session, title: 'New track'});
          useLyricsStore.getState().clear();
          if (fail) throw new Error('Storage full');
          return savedEntry;
        });
        mockNav.navigate.mockClear();
        try {
          await act(async () => {
            await tree!.root.findByProps({testID: 'search-use-now-lrclib:godzilla-1'}).props.onPress();
          });
          expect(save).toHaveBeenCalled();
          expect(useLyricsStore.getState().document).toBeNull();
          expect(mockNav.navigate).not.toHaveBeenCalled();
        } finally {
          save.mockRestore();
          act(() => { useMusicStore.getState().setSession(session); });
        }
      }

      // Render Library -> minimal card shows title, artist, album, DOWNLOADS, SYNC: WORD and opens LyricsDetails
      let libTree: renderer.ReactTestRenderer | null = null;
      let detailsTree: renderer.ReactTestRenderer | null = null;
      let renamedPath: string | null = null;
      try {
        await act(async () => {
          libTree = renderer.create(
            React.createElement(
              ThemeProvider,
              null,
              React.createElement(LyricsLibraryScreen, {
                navigation: mockNav,
                route: {key: 'LyricsLibrary', name: 'LyricsLibrary'} as any,
              }),
            ),
          );
        });
        const libText = extractText(libTree!.toJSON());
        expect(libText).toContain('Godzilla');
        expect(libText).toContain('Eminem, Juice WRLD');
        expect(libText).toContain('MANUAL');
        expect(libText).toContain('SYNC: WORD');
        expect(libText).not.toContain('Edit Sync');
        expect(libText).not.toContain('Export Both');

        const libCard = libTree!.root.findByProps({
          testID: `library-item-${savedEntry!.documentId}`,
        });
        act(() => libCard.props.onPress());
        expect(mockNav.navigate).toHaveBeenLastCalledWith('LyricsDetails', {
          filePath: savedEntry!.filePath,
        });
      } finally {
        if (libTree) act(() => libTree!.unmount());
      }

      try {
        // Open revamped LyricsDetails with filePath -> Common sections on top, Document Actions only Use Now/Rename/Delete,
        // and segregated SOURCE (<LEVEL>) + LYRQ tabs below
        await act(async () => {
          detailsTree = renderer.create(
            React.createElement(
              ThemeProvider,
              null,
              React.createElement(LyricsDetailsScreen, {
                navigation: mockNav,
                route: {
                  key: 'LyricsDetails',
                  name: 'LyricsDetails',
                  params: {filePath: savedEntry!.filePath},
                } as any,
              }),
            ),
          );
        });
        await act(async () => {
          await new Promise<void>(r => setTimeout(r, 20));
        });
        let allPressables = detailsTree!.root.findAllByType(Pressable);
        // Document Actions card contains ONLY Use Now / Rename / Delete
        expect(allPressables.some(n => n.props.testID === 'details-use-now-btn')).toBe(true);
        expect(allPressables.some(n => n.props.testID === 'details-rename-btn')).toBe(true);
        expect(allPressables.some(n => n.props.testID === 'details-delete-btn')).toBe(true);
        expect(allPressables.some(n => n.props.testID === 'details-export-both-btn')).toBe(false);
        expect(allPressables.some(n => n.props.accessibilityLabel === 'Back')).toBe(true);

        // Source tab (active by default) has Preview + Download Source ONLY — Edit belongs exclusively to Lyrq tab
        const sourceTab = allPressables.find(n => n.props.testID === 'details-tab-source')!;
        const lyrqTab = allPressables.find(n => n.props.testID === 'details-tab-lyrq')!;
        const sourceTabText = sourceTab
          .findAllByType('Text' as any)
          .map(n => extractText(n.children))
          .join('');
        expect(sourceTabText).toContain('SOURCE (WORD)');
        expect(allPressables.filter(n => n.props.testID === 'source-code-preview-btn')).toHaveLength(1);
        expect(allPressables.filter(n => n.props.testID === 'source-file-download-btn')).toHaveLength(1);
        expect(allPressables.some(n => n.props.testID === 'converted-lyrics-edit-btn')).toBe(false);

        // Switch to Lyrq tab -> has Edit Sync + Preview + Download Lyrq JSON ONLY (and downloading Lyrq JSON does NOT duplicate Library entry)
        act(() => lyrqTab.props.onPress());
        allPressables = detailsTree!.root.findAllByType(Pressable);
        expect(allPressables.filter(n => n.props.testID === 'converted-lyrics-edit-btn')).toHaveLength(1);
        expect(allPressables.filter(n => n.props.testID === 'converted-lyrics-preview-eye')).toHaveLength(1);
        expect(allPressables.filter(n => n.props.testID === 'converted-phoneme-download-btn')).toHaveLength(1);
        expect(allPressables.some(n => n.props.testID === 'source-file-download-btn')).toBe(false);

        const countBeforeDownload = (await lyricsLocalStorageService.listAll()).length;
        const lyrqDlBtn = allPressables.find(n => n.props.testID === 'converted-phoneme-download-btn')!;
        await act(async () => {
          await lyrqDlBtn.props.onPress();
        });
        const countAfterDownload = (await lyricsLocalStorageService.listAll()).length;
        expect(countAfterDownload).toBe(countBeforeDownload);

        const renameBtn = detailsTree!.root
          .findAllByType(Pressable)
          .find(n => n.props.testID === 'details-rename-btn')!;
        act(() => renameBtn.props.onPress());
        const renameInput = detailsTree!.root.findByProps({testID: 'details-rename-input'});
        act(() => renameInput.props.onChangeText('Godzilla_Renamed'));
        const confirmRenameBtn = detailsTree!.root.findByProps({testID: 'details-rename-confirm-btn'});
        await act(async () => {
          await confirmRenameBtn.props.onPress();
        });
        const afterRenameList = await lyricsLocalStorageService.listAll();
        const renamedItem = afterRenameList.find((i: any) => i.filename === 'Godzilla_Renamed.json');
        expect(renamedItem).toBeTruthy();
        renamedPath = renamedItem?.filePath ?? null;

        const detailsUseBtn = detailsTree!.root.findByProps({testID: 'details-use-now-btn'});
        act(() => detailsUseBtn.props.onPress());
        expect(mockNav.navigate).toHaveBeenLastCalledWith('HomeLyrics');
      } finally {
        if (detailsTree) act(() => detailsTree!.unmount());
      }

      await lyricsLocalStorageService.deleteDocument(renamedPath ?? savedEntry!.filePath);
    } finally {
      if (tree) act(() => tree!.unmount());
      useMusicStore.getState().setSession(null);
    }
  });

  it('auto-saves Source File + Lyrq JSON to Library on playback, upgrades offline tracks in background when richer sync arrives, and protects manual edits', async () => {
    useSettingsStore.getState().updateSettings({
      preferredSyncMode: 'auto_best',
      lyricsDisplayMode: 'word',
    });
    const {
      lyricsLocalStorageService,
    } = require('@/features/lyrics/services/lyricsLocalStorageService');
    const {
      lyricsDocumentService,
    } = require('@/features/lyrics/services/lyricsDocumentService');
    const {lyricsDiscoveryEngine} = require('@/features/lyrics/engine/lyricsDiscoveryEngine');
    const {LyrqNative} = require('@/native/android/LyrqNative');

    const lineDoc = {
      id: 'lrclib:neon-1',
      title: 'Neon Nights',
      artist: 'Echo',
      durationMs: 180_000,
      provider: 'lrclib',
      originalFormat: 'LRC',
      syncLevel: 'line' as const,
      timingSource: 'native' as const,
      language: 'en',
      confidence: 0.9,
      plainLyrics: 'Drive into neon',
      rawSyncedLyrics: '[00:01.00] Drive into neon',
      lines: [{index: 0, text: 'Drive into neon', startTimeMs: 1000, endTimeMs: 4000}],
      retrievedAt: Date.now(),
    };

    const wordDoc = {
      ...lineDoc,
      id: 'netease:neon-word',
      provider: 'netease',
      syncLevel: 'word' as const,
      rawSyncedLyrics: '[00:01.00] <00:01.00>Drive <00:02.00>into <00:03.00>neon',
      lines: [
        {
          index: 0,
          text: 'Drive into neon',
          startTimeMs: 1000,
          endTimeMs: 4000,
          words: [
            {id: 'nw1', text: 'Drive', startTimeMs: 1000, endTimeMs: 2000, timingOrigin: 'provider' as const},
            {id: 'nw2', text: 'into', startTimeMs: 2000, endTimeMs: 3000, timingOrigin: 'provider' as const},
            {id: 'nw3', text: 'neon', startTimeMs: 3000, endTimeMs: 4000, timingOrigin: 'provider' as const},
          ],
        },
      ],
    };

    // 1. Initial playback -> discovers LINE sync and auto-saves both Source File + Lyrq JSON to Library
    let resolveUpgrade!: (res: any) => void;
    const discoverSpy = jest
      .spyOn(lyricsDiscoveryEngine, 'discover')
      .mockResolvedValueOnce({document: lineDoc, candidatesChecked: 1, fromCache: false})
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveUpgrade = resolve;
          }),
      );

    await act(async () => {
      await useLyricsStore.getState().fetchForTrack({
        title: 'Neon Nights',
        artist: 'Echo',
        durationMs: 180_000,
      });
    });

    const afterInitialLib = (await lyricsLocalStorageService.findAllForTrack('Echo', 'Neon Nights'))[0];
    expect(afterInitialLib).not.toBeNull();
    expect(afterInitialLib?.indexItem.autoDownloaded).toBe(true);
    expect(afterInitialLib?.indexItem.sourceFilePath).toContain('.lrc');
    expect(afterInitialLib?.canonical.processing.conversionSummary?.analyzedSourceLevel).toBe('line');
    expect(afterInitialLib?.canonical.tracks[0]!.lines[0]!.words[0]!.syllables[0]!.phonemes.length).toBeGreaterThan(0);

    // 2. Replay later -> loads Library LINE immediately offline with auto_best='line' (not falsely 'syllable'),
    // then background search discovers WORD & upgrades local Source File + Lyrq JSON + active store in place
    useLyricsStore.getState().clear();
    await act(async () => {
      await useLyricsStore.getState().fetchForTrack({
        title: 'Neon Nights',
        artist: 'Echo',
        durationMs: 180_000,
      });
    });
    expect(useSettingsStore.getState().lyricsDisplayMode).toBe('line');
    expect(useLyricsStore.getState().fromCache).toBe(true);

    await act(async () => {
      resolveUpgrade({document: wordDoc, candidatesChecked: 2, fromCache: false});
      await new Promise<void>(resolve => setTimeout(resolve, 15));
    });

    expect(discoverSpy).toHaveBeenCalledTimes(2);
    expect(useLyricsStore.getState().document?.syncLevel).toBe('word');
    expect(useSettingsStore.getState().lyricsDisplayMode).toBe('word');
    const afterUpgradeLib = (await lyricsLocalStorageService.findAllForTrack('Echo', 'Neon Nights'))[0];
    expect(afterUpgradeLib?.canonical.processing.conversionSummary?.analyzedSourceLevel).toBe('word');

    // 3. Manual / Created entry in Library must NEVER be overwritten by background online search
    const manualDoc = lyricsDocumentService.createManualDocument({
      title: 'Neon Nights',
      artist: 'Echo',
      lyricsText: 'My custom manual line',
    });
    const savedManual = await lyricsLocalStorageService.saveDocument(manualDoc, 'Created');
    useLyricsStore.getState().clear();
    discoverSpy.mockResolvedValueOnce({document: wordDoc, candidatesChecked: 1, fromCache: false});
    await act(async () => {
      await useLyricsStore.getState().fetchForTrack({
        title: 'Neon Nights',
        artist: 'Echo',
        durationMs: 180_000,
      });
    });
    expect(useLyricsStore.getState().document?.plainLyrics).toContain('My custom manual line');

    // Cleanup Library files
    await lyricsLocalStorageService.deleteDocument(savedManual.filePath);
    if (afterUpgradeLib) {
      await lyricsLocalStorageService.deleteDocument(afterUpgradeLib.indexItem.filePath);
    }
    expect(await LyrqNative.listLocalLyrics()).not.toContainEqual(
      expect.objectContaining({title: 'Neon Nights'}),
    );
  });

  it('discovers soundtrack & composer-first tracks and surfaces multiple formats from a single provider', async () => {
    const {LrclibProvider} = require('@/features/lyrics/providers/LrclibProvider');
    const {NeteaseProvider} = require('@/features/lyrics/providers/NeteaseProvider');
    const {lyricsSearchService} = require('@/features/lyrics/services/lyricsSearchService');
    const {lyricsDiscoveryEngine} = require('@/features/lyrics/engine/lyricsDiscoveryEngine');

    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      // Simulate artist-filtered calls missing because LRCLIB stores "KK, Anuradha Sriram" instead of composer first,
      // while title-only fallback `/search?track_name=Appadipodu` finds a multi-format track!
      if (url.includes('artist_name=') || url.includes('Vidyasagar')) {
        return {ok: true, json: async () => []} as unknown as Response;
      }
      if (url.includes('/api/search?track_name=Appadipodu') || url.includes('/api/search?q=Appadipodu')) {
        return {
          ok: true,
          json: async () => [
            {
              id: 777,
              trackName: 'Appadipodu',
              artistName: 'KK, Anuradha Sriram',
              albumName: 'Gilli',
              duration: 291,
              syncedLyrics: '[00:01.00] Appadipodu podu\n[00:04.00] Asathal podu',
              lyricsfile: [
                "version: '1.0'",
                'lines:',
                '- text: Appadipodu podu',
                '  start_ms: 1000',
                '  end_ms: 3500',
                '  words:',
                '  - text: Appadipodu ',
                '    start_ms: 1000',
                '  - text: podu',
                '    start_ms: 2100',
              ].join('\n'),
              plainLyrics: 'Appadipodu podu\nAsathal podu',
            },
          ],
        } as unknown as Response;
      }
      if (url.includes('music.163.com/api/search/get')) {
        return {
          ok: true,
          json: async () => ({
            result: {
              songs: [
                {
                  id: 888,
                  name: 'Appadipodu',
                  duration: 291000,
                  artists: [{name: 'KK'}, {name: 'Anuradha Sriram'}],
                  album: {name: 'Gilli'},
                },
              ],
            },
          }),
        } as unknown as Response;
      }
      if (url.includes('music.163.com/api/song/lyric')) {
        return {
          ok: true,
          json: async () => ({
            yrc: {lyric: '[1000,2500](1000,1100,0)Appadipodu (2100,1400,0)podu'},
            lrc: {lyric: '[00:01.00] Appadipodu podu'},
          }),
        } as unknown as Response;
      }
      return {ok: false, json: async () => ({})} as unknown as Response;
    }) as typeof fetch;

    try {
      const cards = await lyricsSearchService.searchAllProviders(
        {
          title: 'Appadipodu - From "Gilli"',
          artist: 'Vidyasagar, KK, Anuradha Sriram, Pa. Vijay',
          durationMs: 291_000,
        },
        () => {},
      );
      const lrclibCard = cards.find((c: any) => c.providerId === 'lrclib');
      expect(lrclibCard?.status).toBe('found');
      expect(lrclibCard?.items.map((it: any) => it.document.originalFormat)).toEqual(
        expect.arrayContaining(['Lyricsfile YAML', 'LRC']),
      );

      const neteaseCard = cards.find((c: any) => c.providerId === 'netease');
      expect(neteaseCard?.status).toBe('found');
      expect(neteaseCard?.items.map((it: any) => it.document.originalFormat)).toEqual(
        expect.arrayContaining(['YRC (NetEase Karaoke)', 'LRC']),
      );

      // Discovery picks richest sync automatically
      const lrclibResults = await new LrclibProvider().search({
        title: 'Appadipodu - From "Gilli"',
        artist: 'Vidyasagar, KK, Anuradha Sriram, Pa. Vijay',
        durationMs: 291_000,
      });
      expect(lrclibResults[0]?.syncLevel).toBe('word');
      const neteaseResults = await new NeteaseProvider().search({
        title: 'Appadipodu - From "Gilli"',
        artist: 'Vidyasagar, KK, Anuradha Sriram, Pa. Vijay',
        durationMs: 291_000,
      });
      expect(neteaseResults.map((r: any) => r.originalFormat)).toEqual(
        expect.arrayContaining(['YRC (NetEase Karaoke)', 'LRC']),
      );
      expect(lyricsDiscoveryEngine).toBeTruthy();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('filters Offline Library by all four origin types (AUTO, MANUAL, CREATE, IMPORT) and language without export duplicates', async () => {
    const {
      LyricsLibraryScreen,
    } = require('@/features/lyrics/screens/LyricsLibraryScreen');
    const {
      lyricsLocalStorageService,
    } = require('@/features/lyrics/services/lyricsLocalStorageService');
    const {
      lyricsDownloadService,
    } = require('@/features/lyrics/services/lyricsDownloadService');
    const {
      lyricsDocumentService,
    } = require('@/features/lyrics/services/lyricsDocumentService');
    const {lyricsExportService} = require('@/features/lyrics/services/lyricsExportService');

    const extractText = (node: any): string => {
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(extractText).join('');
      if (node && node.children) return extractText(node.children);
      return '';
    };

    const autoSaved = await lyricsDownloadService.downloadProviderDocument(
      {
        id: 'auto_filter_1',
        title: 'Pavazha Malli',
        artist: 'Sai Abhyankkar',
        album: 'Pavazha Malli (From "Think Indie")',
        durationMs: 210_000,
        provider: 'lrclib',
        originalFormat: 'LRC',
        syncLevel: 'word',
        timingSource: 'native',
        language: 'ta',
        confidence: 0.95,
        plainLyrics: 'Pavazha malli',
        lines: [{index: 0, text: 'Pavazha malli', startTimeMs: 1000, endTimeMs: 3000}],
        retrievedAt: Date.now(),
      },
      {autoDownloaded: true},
    );

    const manualSaved = await lyricsDownloadService.downloadProviderDocument(
      {
        id: 'manual_filter_1',
        title: 'Starboy',
        artist: 'The Weeknd',
        durationMs: 230_000,
        provider: 'lrclib',
        originalFormat: 'LRC',
        syncLevel: 'line',
        timingSource: 'native',
        language: 'en',
        confidence: 0.9,
        plainLyrics: 'Look what you done',
        lines: [{index: 0, text: 'Look what you done', startTimeMs: 1000, endTimeMs: 4000}],
        retrievedAt: Date.now(),
      },
      {autoDownloaded: false},
    );

    const createdDoc = lyricsDocumentService.createManualDocument({
      title: 'Original Verse',
      artist: 'Author One',
      language: 'en',
      lyricsText: 'Handwritten line',
    });
    const createdSaved = await lyricsLocalStorageService.saveDocument(createdDoc, 'Created');

    const importedDoc = {
      ...createdDoc,
      documentId: 'doc_imported_filter_1',
      metadata: {
        ...createdDoc.metadata,
        title: 'Imported Track',
        artist: 'Import Artist',
        language: 'ta',
        sourceType: 'imported' as const,
        autoDownloaded: false,
      },
    };
    const importedSaved = await lyricsLocalStorageService.saveDocument(importedDoc, 'Downloads');

    // Exporting Lyrq JSON via lyricsExportService must NOT create an Exports duplicate entry in Library
    await lyricsExportService.exportToUserFolder(createdDoc, 'ShouldNotDuplicate');

    const mockNav = {
      goBack: jest.fn(),
      navigate: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    } as any;

    let tree: renderer.ReactTestRenderer | null = null;
    try {
      await act(async () => {
        tree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(LyricsLibraryScreen, {
              navigation: mockNav,
              route: {key: 'LyricsLibrary', name: 'LyricsLibrary'} as any,
            }),
          ),
        );
      });

      const allText = extractText(tree!.toJSON());
      expect(allText).toContain('Pavazha Malli');
      expect(allText).toContain('Starboy');
      expect(allText).toContain('Original Verse');
      expect(allText).toContain('Imported Track');
      expect(allText).toContain('AUTO');
      expect(allText).toContain('MANUAL');
      expect(allText).toContain('CREATE');
      expect(allText).toContain('IMPORT');

      // Filter by IMPORT
      act(() => tree!.root.findByProps({testID: 'library-filter-type-import'}).props.onPress());
      let visibleText = extractText(tree!.toJSON());
      expect(visibleText).toContain('Imported Track');
      expect(visibleText).not.toContain('Starboy');
      expect(visibleText).not.toContain('Original Verse');

      // Filter by CREATE
      act(() => tree!.root.findByProps({testID: 'library-filter-type-create'}).props.onPress());
      visibleText = extractText(tree!.toJSON());
      expect(visibleText).toContain('Original Verse');
      expect(visibleText).not.toContain('Imported Track');

      // Filter by AUTO + Tamil language
      act(() => tree!.root.findByProps({testID: 'library-filter-type-all'}).props.onPress());
      act(() => tree!.root.findByProps({testID: 'library-filter-lang-ta'}).props.onPress());
      visibleText = extractText(tree!.toJSON());
      expect(visibleText).toContain('Pavazha Malli');
      expect(visibleText).toContain('Imported Track');
      expect(visibleText).not.toContain('Starboy');
      expect(visibleText).not.toContain('Original Verse');
    } finally {
      if (tree) act(() => tree!.unmount());
      await lyricsLocalStorageService.deleteDocument(autoSaved.filePath);
      await lyricsLocalStorageService.deleteDocument(manualSaved.filePath);
      await lyricsLocalStorageService.deleteDocument(createdSaved.filePath);
      await lyricsLocalStorageService.deleteDocument(importedSaved.filePath);
    }
  });

  it('preserves AUTO origin inside LyricsDetailsScreen, sorts Search providers by count, and marks only the exact saved result as ADDED', async () => {
    const {LyricsDetailsScreen} = require('@/features/lyrics/screens/LyricsDetailsScreen');
    const {LyricsSearchScreen} = require('@/features/lyrics/screens/LyricsSearchScreen');
    const {lyricsDownloadService} = require('@/features/lyrics/services/lyricsDownloadService');
    const {lyricsLocalStorageService} = require('@/features/lyrics/services/lyricsLocalStorageService');
    const {lyricsSearchService} = require('@/features/lyrics/services/lyricsSearchService');

    const extractText = (node: any): string => {
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(extractText).join('');
      if (node && node.children) return extractText(node.children);
      return '';
    };

    const autoDoc = {
      id: 'lrclib:555',
      sourceTrackId: '555',
      title: 'Oorum Blood',
      artist: 'Sai Abhyankkar',
      album: 'Oorum Blood (From "Dude") - Single',
      durationMs: 240_000,
      provider: 'lrclib',
      originalFormat: 'Lyricsfile YAML',
      syncLevel: 'line' as const,
      timingSource: 'native' as const,
      language: 'ta',
      confidence: 1,
      plainLyrics: 'Oorum blood line 1',
      rawSyncedLyrics: "version: '1.0'\nlines:\n- text: Oorum blood line 1\n  start_ms: 1000\n  end_ms: 4000",
      lines: [{index: 0, text: 'Oorum blood line 1', startTimeMs: 1000, endTimeMs: 4000}],
      retrievedAt: Date.now(),
    };
    const savedAuto = await lyricsDownloadService.downloadProviderDocument(autoDoc, {
      autoDownloaded: true,
    });

    const mockNav = {
      goBack: jest.fn(),
      navigate: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    } as any;

    let detailsTree: renderer.ReactTestRenderer | null = null;
    try {
      // 1. Opening an AUTO document in LyricsDetailsScreen MUST show AUTO (not MANUAL)
      await act(async () => {
        detailsTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(LyricsDetailsScreen, {
              navigation: mockNav,
              route: {
                key: 'LyricsDetails',
                name: 'LyricsDetails',
                params: {filePath: savedAuto.filePath},
              } as any,
            }),
          ),
        );
      });
      await act(async () => {
        await new Promise<void>(r => setTimeout(r, 20));
      });
      const detailsText = extractText(detailsTree!.toJSON());
      expect(detailsText).toContain('AUTO');
      expect(detailsText).not.toContain('MANUAL');
    } finally {
      if (detailsTree) act(() => detailsTree!.unmount());
    }

    // 2. Search screen orders providers by result count desc & marks ONLY exact (provider, sourceTrackId, originalFormat) as ADDED
    const searchSpy = jest.spyOn(lyricsSearchService, 'searchAllProviders').mockImplementation(
      async (_q, onProgress: any) => {
        const cards = [
          {
            providerId: 'netease',
            providerName: 'NetEase Cloud Music',
            status: 'found',
            statusMessage: 'Found (1)',
            items: [
              {
                candidate: {},
                document: {...autoDoc, id: 'netease:555', provider: 'netease', originalFormat: 'LRC'},
                confidence: 0.9,
              },
            ],
          },
          {
            providerId: 'lrclib',
            providerName: 'LRCLIB',
            status: 'found',
            statusMessage: 'Found (3)',
            items: [
              {candidate: {}, document: autoDoc, confidence: 1},
              {
                candidate: {},
                document: {...autoDoc, id: 'lrclib:555:lrc', originalFormat: 'LRC'},
                confidence: 1,
              },
              {
                candidate: {},
                document: {...autoDoc, id: 'lrclib:666', sourceTrackId: '666', title: 'Oorum Blood - From "Dude"'},
                confidence: 0.99,
              },
            ],
          },
        ];
        onProgress(cards);
        return cards;
      },
    );

    let searchTree: renderer.ReactTestRenderer | null = null;
    try {
      await act(async () => {
        searchTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(LyricsSearchScreen, {
              navigation: mockNav,
              route: {key: 'LyricsSearch', name: 'LyricsSearch'} as any,
            }),
          ),
        );
      });
      await act(async () => {
        await new Promise<void>(r => setTimeout(r, 15));
      });
      const inputs = searchTree!.root.findAllByType(require('react-native').TextInput);
      act(() => {
        inputs[0]!.props.onChangeText('Oorum Blood');
        inputs[1]!.props.onChangeText('Sai Abhyankkar');
      });
      await act(async () => {
        await searchTree!.root.findByProps({testID: 'lyrics-search-submit-btn'}).props.onPress();
      });

      // Verify LRCLIB (3) appears BEFORE NetEase (1)
      const fullCollapsedText = extractText(searchTree!.toJSON());
      expect(fullCollapsedText.indexOf('LRCLIB')).toBeLessThan(
        fullCollapsedText.indexOf('NetEase Cloud Music'),
      );

      // Expand LRCLIB and verify ONLY lrclib:555 YAML has ADDED ✓, not lrclib:555:lrc or lrclib:666
      act(() => {
        searchTree!.root.findByProps({testID: 'search-provider-expander-lrclib'}).props.onPress();
      });
      expect(searchTree!.root.findByProps({testID: 'search-added-badge-lrclib:555'})).toBeTruthy();
      expect(
        searchTree!.root.findAllByProps({testID: 'search-added-badge-lrclib:555:lrc'}),
      ).toHaveLength(0);
      expect(
        searchTree!.root.findAllByProps({testID: 'search-added-badge-lrclib:666'}),
      ).toHaveLength(0);
    } finally {
      searchSpy.mockRestore();
      if (searchTree) act(() => searchTree!.unmount());
      await lyricsLocalStorageService.deleteDocument(savedAuto.filePath);
    }
  });

  it('auto-downloads best synced lyrics per language, switches EN/TA on Home with W green->yellow color shift, switches per-language tabs on Details, persists Use Now replacement, and configures default language in Setup & Settings', async () => {
    const {PermissionSetupScreen} = require('@/features/settings/screens/PermissionSetupScreen');
    const {LyricsSettingsScreen} = require('@/features/settings/screens/LyricsSettingsScreen');
    const {LyricsSearchScreen} = require('@/features/lyrics/screens/LyricsSearchScreen');
    const {LyricsDetailsScreen} = require('@/features/lyrics/screens/LyricsDetailsScreen');
    const {HomeLyricsScreen} = require('@/features/lyrics/screens/HomeLyricsScreen');
    const {lyricsDiscoveryEngine} = require('@/features/lyrics/engine/lyricsDiscoveryEngine');
    const {lyricsLocalStorageService} = require('@/features/lyrics/services/lyricsLocalStorageService');
    const {lyricsSearchService} = require('@/features/lyrics/services/lyricsSearchService');

    const extractText = (node: any): string => {
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(extractText).join('');
      if (node && node.children) return extractText(node.children);
      return '';
    };

    const mockNav = {
      goBack: jest.fn(),
      navigate: jest.fn(),
      replace: jest.fn(),
      canGoBack: jest.fn(() => false),
      addListener: jest.fn(() => jest.fn()),
    } as any;

    // 1. Setup page allows choosing mandatory defaultLyricsLanguage; Settings alters it anytime
    let setupTree: renderer.ReactTestRenderer | null = null;
    try {
      await act(async () => {
        setupTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(PermissionSetupScreen, {
              navigation: mockNav,
              route: {key: 'PermissionSetup', name: 'PermissionSetup'} as any,
            }),
          ),
        );
      });
      act(() => {
        setupTree!.root.findByProps({testID: 'setup-lang-ta'}).props.onPress();
      });
      expect(useSettingsStore.getState().defaultLyricsLanguage).toBe('ta');
    } finally {
      if (setupTree) act(() => setupTree!.unmount());
    }

    let settingsTree: renderer.ReactTestRenderer | null = null;
    try {
      await act(async () => {
        settingsTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(LyricsSettingsScreen, {
              navigation: mockNav,
              route: {key: 'LyricsSettings', name: 'LyricsSettings'} as any,
            }),
          ),
        );
      });
      act(() => {
        settingsTree!.root.findByProps({testID: 'settings-default-lang-en'}).props.onPress();
      });
      expect(useSettingsStore.getState().defaultLyricsLanguage).toBe('en');
    } finally {
      if (settingsTree) act(() => settingsTree!.unmount());
    }

    // 2. Discovery returns BOTH English (Word native) and Tamil (Line native) -> auto-downloads BOTH per language!
    useSettingsStore.getState().updateSettings({
      defaultLyricsLanguage: 'en',
      preferredSyncMode: 'auto_best',
      lyricsDisplayMode: 'word',
    });

    const enWordDoc = {
      id: 'lrclib:multi-en',
      sourceTrackId: '9001',
      title: 'Kaadhal Ennulle',
      artist: 'Yuvan',
      album: 'Album X',
      durationMs: 220_000,
      provider: 'lrclib',
      originalFormat: 'Lyricsfile YAML',
      syncLevel: 'word' as const,
      originalSyncLevel: 'word' as const,
      timingSource: 'native' as const,
      originalTimingSource: 'native' as const,
      language: 'en',
      confidence: 0.96,
      plainLyrics: 'Kaadhal ennulle vanthaal',
      rawSyncedLyrics: '[00:01.00] Kaadhal ennulle vanthaal',
      lines: [
        {
          index: 0,
          text: 'Kaadhal ennulle',
          startTimeMs: 1000,
          endTimeMs: 3000,
          timingOrigin: 'provider' as const,
          words: [
            {id: 'ew1', text: 'Kaadhal', startTimeMs: 1000, endTimeMs: 2000, timingOrigin: 'provider' as const},
            {id: 'ew2', text: 'ennulle', startTimeMs: 2000, endTimeMs: 3000, timingOrigin: 'provider' as const},
          ],
        },
      ],
      retrievedAt: Date.now(),
    };

    const taLineDoc = {
      id: 'lrclib:multi-ta',
      sourceTrackId: '9002',
      title: 'Kaadhal Ennulle',
      artist: 'Yuvan',
      album: 'Album X',
      durationMs: 220_000,
      provider: 'lrclib',
      originalFormat: 'LRC',
      syncLevel: 'line' as const,
      originalSyncLevel: 'line' as const,
      timingSource: 'native' as const,
      originalTimingSource: 'native' as const,
      language: 'ta',
      confidence: 0.94,
      plainLyrics: 'காதல் என்னுள்ளே',
      rawSyncedLyrics: '[00:01.00] காதல் என்னுள்ளே',
      lines: [
        {
          index: 0,
          text: 'காதல் என்னுள்ளே',
          startTimeMs: 1000,
          endTimeMs: 3000,
          timingOrigin: 'provider' as const,
        },
      ],
      retrievedAt: Date.now(),
    };

    const discoverSpy = jest.spyOn(lyricsDiscoveryEngine, 'discover').mockResolvedValue({
      document: enWordDoc,
      documentsByLanguage: {en: enWordDoc, ta: taLineDoc},
      fromCache: false,
      candidatesChecked: 2,
    });

    let homeTree: renderer.ReactTestRenderer | null = null;
    let detailsTree: renderer.ReactTestRenderer | null = null;
    let searchTree: renderer.ReactTestRenderer | null = null;

    try {
      useMusicStore.getState().setSession({
        sessionId: 'multi-lang-play',
        packageName: 'com.apple.android.music',
        appName: 'Apple Music',
        title: 'Kaadhal Ennulle',
        artist: 'Yuvan',
        album: 'Album X',
        artworkUri: null,
        durationMs: 220_000,
        positionMs: 1500,
        isPlaying: true,
        playbackState: 'playing',
        playbackSpeed: 1,
        canPlay: true,
        canPause: true,
        canSkipNext: true,
        canSkipPrevious: true,
        canSeek: true,
        updatedAt: Date.now(),
      });

      await act(async () => {
        await useLyricsStore.getState().fetchForTrack({
          title: 'Kaadhal Ennulle',
          artist: 'Yuvan',
          album: 'Album X',
          durationMs: 220_000,
        });
      });

      // Both EN and TA files saved offline separately
      const allSaved = await lyricsLocalStorageService.findAllForTrack('Yuvan', 'Kaadhal Ennulle');
      expect(allSaved.map((m: any) => m.canonical.metadata.language)).toEqual(
        expect.arrayContaining(['en', 'ta']),
      );
      expect(useLyricsStore.getState().activeLanguage).toBe('en');

      // 3. HomeLyricsScreen puts language button inside FadeControlsOverlay (hidden by default in portrait), shows EN/TA toggle, and flips W green->yellow
      await act(async () => {
        homeTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(HomeLyricsScreen, {
              navigation: mockNav,
              route: {key: 'HomeLyrics', name: 'HomeLyrics'} as any,
            }),
          ),
        );
      });

      const lyricsControlsOverlay = homeTree!.root.findByProps({testID: 'home-lyrics-controls-overlay'});
      expect(lyricsControlsOverlay.props.pointerEvents).toBe('none');
      expect(extractText(lyricsControlsOverlay.findByProps({testID: 'home-lyrics-language-code'}))).toBe('EN');
      expect(extractText(homeTree!.root.findByProps({testID: 'home-sync-letter'}))).toBe('W');
      expect(
        StyleSheet.flatten(homeTree!.root.findByProps({testID: 'home-sync-status-dot'}).props.style)
          .backgroundColor,
      ).toBe('#22C55E');

      // Tap screen to reveal overlay controls, then tap language pill in lyrics card -> switches to TA while preserving W -> dot turns YELLOW (#FACC15)!
      act(() => {
        homeTree!.root.findByProps({testID: 'home-screen-root'}).props.onStartShouldSetResponderCapture();
      });
      expect(homeTree!.root.findByProps({testID: 'home-lyrics-controls-overlay'}).props.pointerEvents).toBe('auto');
      act(() => {
        homeTree!.root.findByProps({testID: 'home-lyrics-language-pill'}).props.onPress();
      });
      expect(useLyricsStore.getState().activeLanguage).toBe('ta');
      expect(extractText(homeTree!.root.findByProps({testID: 'home-lyrics-language-code'}))).toBe('TA');
      expect(extractText(homeTree!.root.findByProps({testID: 'home-sync-letter'}))).toBe('W');
      expect(
        StyleSheet.flatten(homeTree!.root.findByProps({testID: 'home-sync-status-dot'}).props.style)
          .backgroundColor,
      ).toBe('#FACC15');

      act(() => homeTree!.unmount());
      homeTree = null;

      // 4. LyricsDetailsScreen keeps SONG INFORMATION pure and shows EN / TA tabs switching details below
      await act(async () => {
        detailsTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(LyricsDetailsScreen, {
              navigation: mockNav,
              route: {key: 'LyricsDetails', name: 'LyricsDetails'} as any,
            }),
          ),
        );
      });
      await act(async () => {
        await new Promise<void>(r => setTimeout(r, 20));
      });
      expect(detailsTree!.root.findByProps({testID: 'details-lang-tab-en'})).toBeTruthy();
      expect(detailsTree!.root.findByProps({testID: 'details-lang-tab-ta'})).toBeTruthy();

      act(() => detailsTree!.root.findByProps({testID: 'details-lang-tab-en'}).props.onPress());
      let sourceTabText = detailsTree!.root
        .findByProps({testID: 'details-tab-source'})
        .findAllByType('Text' as any)
        .map((n: any) => extractText(n.children))
        .join('');
      expect(sourceTabText).toContain('SOURCE (WORD)');

      act(() => detailsTree!.root.findByProps({testID: 'details-lang-tab-ta'}).props.onPress());
      sourceTabText = detailsTree!.root
        .findByProps({testID: 'details-tab-source'})
        .findAllByType('Text' as any)
        .map((n: any) => extractText(n.children))
        .join('');
      expect(sourceTabText).toContain('SOURCE (LINE)');

      act(() => detailsTree!.unmount());
      detailsTree = null;

      // 5. Clicking Use Now in Search on a lower-sync EN track replaces old EN entry & shows ★ BEST per language on Search results
      const altLowerEnDoc = {
        ...enWordDoc,
        id: 'lrclib:multi-en-alt',
        sourceTrackId: '9999',
        syncLevel: 'line' as const,
        originalSyncLevel: 'line' as const,
        plainLyrics: 'Alternate English lyrics chosen manually',
        rawSyncedLyrics: '[00:01.00] Alternate English lyrics chosen manually',
        lines: [
          {
            index: 0,
            text: 'Alternate English lyrics',
            startTimeMs: 1000,
            endTimeMs: 3500,
            timingOrigin: 'provider' as const,
          },
        ],
      };

      const searchSpy = jest.spyOn(lyricsSearchService, 'searchAllProviders').mockImplementation(
        async (_q, onProgress: any) => {
          const cards = [
            {
              providerId: 'lrclib',
              providerName: 'LRCLIB',
              status: 'found',
              statusMessage: 'Found (3)',
              items: [
                {candidate: {}, document: enWordDoc, confidence: 0.96},
                {candidate: {}, document: altLowerEnDoc, confidence: 0.99},
                {candidate: {}, document: taLineDoc, confidence: 0.94},
              ],
            },
          ];
          onProgress(cards);
          return cards;
        },
      );

      await act(async () => {
        searchTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(LyricsSearchScreen, {
              navigation: mockNav,
              route: {key: 'LyricsSearch', name: 'LyricsSearch'} as any,
            }),
          ),
        );
      });
      await act(async () => {
        await searchTree!.root.findByProps({testID: 'lyrics-search-submit-btn'}).props.onPress();
      });
      act(() => {
        searchTree!.root.findByProps({testID: 'search-provider-expander-lrclib'}).props.onPress();
      });
      // Both best EN (word) and best TA (line) receive ★ BEST badge & highlight; lower-sync EN does NOT
      expect(searchTree!.root.findByProps({testID: 'search-best-badge-lrclib:multi-en'})).toBeTruthy();
      expect(searchTree!.root.findByProps({testID: 'search-best-badge-lrclib:multi-ta'})).toBeTruthy();
      expect(
        searchTree!.root.findAllByProps({testID: 'search-best-badge-lrclib:multi-en-alt'}),
      ).toHaveLength(0);

      act(() => {
        searchTree!.root.findByProps({testID: 'search-result-expander-lrclib:multi-en-alt'}).props.onPress();
      });
      await act(async () => {
        await searchTree!.root.findByProps({testID: 'search-use-now-lrclib:multi-en-alt'}).props.onPress();
      });
      searchSpy.mockRestore();
      act(() => searchTree!.unmount());
      searchTree = null;

      const afterUseNowMatches = await lyricsLocalStorageService.findAllForTrack(
        'Yuvan',
        'Kaadhal Ennulle',
      );
      const enEntriesAfter = afterUseNowMatches.filter(
        (m: any) => m.canonical.metadata.language === 'en',
      );
      const taEntriesAfter = afterUseNowMatches.filter(
        (m: any) => m.canonical.metadata.language === 'ta',
      );
      expect(enEntriesAfter).toHaveLength(1);
      expect(enEntriesAfter[0]!.canonical.metadata.sourceTrackId).toBe('9999');
      expect(enEntriesAfter[0]!.canonical.metadata.userSelected).toBe(true);
      expect(taEntriesAfter).toHaveLength(1);

      // Replaying same song keeps the newly replaced EN lyrics instead of reverting to 9001!
      discoverSpy.mockResolvedValue({
        document: enWordDoc,
        documentsByLanguage: {en: enWordDoc, ta: taLineDoc},
        fromCache: false,
        candidatesChecked: 2,
      });
      useLyricsStore.getState().clear();
      await act(async () => {
        await useLyricsStore.getState().fetchForTrack({
          title: 'Kaadhal Ennulle',
          artist: 'Yuvan',
          album: 'Album X',
          durationMs: 220_000,
        });
      });
      expect(useLyricsStore.getState().document?.plainLyrics).toContain('Alternate English lyrics');

      // 6. Tapping Reset icon inside Song Information card re-fetches best online lyrics per language and replaces low-quality selection!
      await act(async () => {
        detailsTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(LyricsDetailsScreen, {
              navigation: mockNav,
              route: {key: 'LyricsDetails', name: 'LyricsDetails'} as any,
            }),
          ),
        );
      });
      await act(async () => {
        await new Promise<void>(r => setTimeout(r, 20));
      });
      // Song name/artist are NOT duplicated below "LYRICS INFORMATION" header (header -> SONG INFORMATION card has no title/artist)
      const detailsTextBeforeReset = extractText(detailsTree!.toJSON());
      const headerToCardText = detailsTextBeforeReset.slice(
        detailsTextBeforeReset.indexOf('LYRICS INFORMATION'),
        detailsTextBeforeReset.indexOf('SONG INFORMATION'),
      );
      expect(headerToCardText).not.toContain('Kaadhal Ennulle');
      expect(headerToCardText).not.toContain('Yuvan');

      const resetAlert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(() => {});
      try {
        const pressReset = () => detailsTree!.root.findByProps({testID: 'details-song-reset-btn'}).props.onPress();
        const before = discoverSpy.mock.calls.length;
        act(() => { pressReset(); });
        const buttons = resetAlert.mock.calls[0]![2] as {style: string; onPress?: () => Promise<void>}[];
        expect(buttons[0]!.style).toBe('cancel');
        await buttons[0]!.onPress?.();
        expect(discoverSpy.mock.calls).toHaveLength(before);
        expect(useLyricsStore.getState().document?.sourceTrackId).toBe('9999');
        act(() => { pressReset(); });
        const confirm = (resetAlert.mock.calls[1]![2] as typeof buttons).find(b => b.style === 'destructive');
        expect(confirm?.onPress).toBeDefined();
        await act(async () => { await confirm!.onPress!(); });
      } finally {
        resetAlert.mockRestore();
      }
      const resetMatches = await lyricsLocalStorageService.findAllForTrack('Yuvan', 'Kaadhal Ennulle');
      const resetEn = resetMatches.find((m: any) => m.canonical.metadata.language === 'en');
      expect(resetEn?.canonical.metadata.sourceTrackId).toBe('9001');
      expect(resetEn?.canonical.metadata.autoDownloaded).toBe(true);
      expect(useLyricsStore.getState().document?.sourceTrackId).toBe('9001');
    } finally {
      discoverSpy.mockRestore();
      if (homeTree) act(() => homeTree!.unmount());
      if (detailsTree) act(() => detailsTree!.unmount());
      if (searchTree) act(() => searchTree!.unmount());
      const leftovers = await lyricsLocalStorageService
        .findAllForTrack('Yuvan', 'Kaadhal Ennulle')
        .catch(() => []);
      for (const m of leftovers) {
        await lyricsLocalStorageService.deleteDocument(m.indexItem.filePath).catch(() => false);
      }
      useMusicStore.getState().setSession(null);
      useSettingsStore.getState().updateSettings({defaultLyricsLanguage: 'en'});
    }
  });

  it('maintains strictly one Library file per song per language even when artist metadata differs across results', async () => {
    const {Alert} = require('react-native');
    const {LyrqNative} = require('@/native/android/LyrqNative');
    const {useMusicStore} = require('@/app/store/useMusicStore');
    const {useLyricsStore} = require('@/app/store/useLyricsStore');
    const {lyricsLocalStorageService} = require('@/features/lyrics/services/lyricsLocalStorageService');
    const {lyricsDownloadService} = require('@/features/lyrics/services/lyricsDownloadService');
    const {lyricsSearchService} = require('@/features/lyrics/services/lyricsSearchService');
    const {LyricsSearchScreen} = require('@/features/lyrics/screens/LyricsSearchScreen');

    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    const sessionArtist = 'Vidyasagar, Udit Narayan & Shreya Ghoshal';
    const sessionAlbum = 'Kuruvi (Original Motion Picture Soundtrack) - EP';

    const autoDoc = {
      id: 'lrclib:300:yaml',
      sourceTrackId: '300',
      title: 'Thaen Thaen Thaen',
      artist: 'Vidyasagar',
      album: 'Kuruvi (Original Motion Picture Soundtrack)',
      durationMs: 245_000,
      provider: 'lrclib',
      originalFormat: 'Lyricsfile YAML',
      syncLevel: 'line' as const,
      timingSource: 'native' as const,
      language: 'ta',
      confidence: 0.98,
      plainLyrics: 'தேன் தேன் தேன்\nஉன்னைத் தேடி',
      rawSyncedLyrics: '[00:10.00] தேன் தேன் தேன்\n[00:15.00] உன்னைத் தேடி',
      lines: [
        {index: 0, text: 'தேன் தேன் தேன்', startTimeMs: 10000, endTimeMs: 15000},
        {index: 1, text: 'உன்னைத் தேடி', startTimeMs: 15000, endTimeMs: 20000},
      ],
      retrievedAt: Date.now() - 5000,
    };

    const manualDoc = {
      ...autoDoc,
      id: 'lrclib:100:yaml',
      sourceTrackId: '100',
      artist: sessionArtist,
      album: sessionAlbum,
      confidence: 1,
      retrievedAt: Date.now(),
    };

    const englishDoc = {
      ...manualDoc,
      id: 'lrclib:200:lrc',
      sourceTrackId: '200',
      originalFormat: 'LRC',
      language: 'en',
      plainLyrics: 'Honey honey honey\nSearching for you',
      rawSyncedLyrics: '[00:10.00] Honey honey honey\n[00:15.00] Searching for you',
      lines: [
        {index: 0, text: 'Honey honey honey', startTimeMs: 10000, endTimeMs: 15000},
        {index: 1, text: 'Searching for you', startTimeMs: 15000, endTimeMs: 20000},
      ],
    };

    const searchSpy = jest
      .spyOn(lyricsSearchService, 'searchAllProviders')
      .mockImplementation(async (_q: any, onProgress: any) => {
        const cardState = {
          providerId: 'lrclib',
          providerName: 'LRCLIB',
          status: 'complete',
          statusMessage: 'Found (2)',
          items: [
            {document: manualDoc, confidence: 1},
            {document: autoDoc, confidence: 0.98},
          ],
        };
        onProgress?.([cardState]);
        return [cardState];
      });

    let searchTree: renderer.ReactTestRenderer | null = null;
    try {
      useMusicStore.getState().setSession({
        packageName: 'com.apple.android.music',
        sourceAppName: 'Apple Music',
        title: 'Thaen Thaen Thaen',
        artist: sessionArtist,
        album: sessionAlbum,
        durationMs: 245_000,
        positionMs: 10000,
        isPlaying: true,
        updatedAt: Date.now(),
      });

      // 1. Auto-download saves LRCLIB result 3 ("Vidyasagar")
      const autoSaved = await lyricsDownloadService.downloadProviderDocument(autoDoc, {
        autoDownloaded: true,
        trackContext: {
          title: 'Thaen Thaen Thaen',
          artist: sessionArtist,
          album: sessionAlbum,
          durationMs: 245_000,
        },
      });
      useLyricsStore
        .getState()
        .setReplacedTrackDocument(autoDoc, autoSaved.canonical, autoSaved.filePath);

      // 2. Open Search -> only Result 3 ("300") shows ADDED ✓ initially
      await act(async () => {
        searchTree = renderer.create(
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(LyricsSearchScreen, {
              navigation: {goBack: jest.fn(), navigate: jest.fn(), addListener: jest.fn(() => jest.fn())} as any,
              route: {key: 'LyricsSearch', name: 'LyricsSearch'} as any,
            }),
          ),
        );
      });
      await act(async () => {
        await searchTree!.root.findByProps({testID: 'lyrics-search-submit-btn'}).props.onPress();
      });
      act(() => {
        searchTree!.root.findByProps({testID: 'search-provider-expander-lrclib'}).props.onPress();
      });

      expect(searchTree!.root.findByProps({testID: 'search-added-badge-lrclib:300:yaml'})).toBeTruthy();
      expect(searchTree!.root.findAllByProps({testID: 'search-added-badge-lrclib:100:yaml'})).toHaveLength(0);

      // 3. Expand Result 1 ("100", multi-artist) and click Add to Library -> replaces old Vidyasagar file!
      act(() => {
        searchTree!.root.findByProps({testID: 'search-result-expander-lrclib:100:yaml'}).props.onPress();
      });
      await act(async () => {
        await searchTree!.root.findByProps({testID: 'search-add-library-lrclib:100:yaml'}).props.onPress();
      });

      const matchesAfterAdd = await lyricsLocalStorageService.findAllForTrack(
        sessionArtist,
        'Thaen Thaen Thaen',
      );
      expect(matchesAfterAdd).toHaveLength(1);
      expect(matchesAfterAdd[0]!.canonical.metadata.sourceTrackId).toBe('100');
      expect(matchesAfterAdd[0]!.canonical.metadata.artist).toBe(sessionArtist);
      expect(searchTree!.root.findByProps({testID: 'search-added-badge-lrclib:100:yaml'})).toBeTruthy();
      expect(searchTree!.root.findAllByProps({testID: 'search-added-badge-lrclib:300:yaml'})).toHaveLength(0);

      // 4. Saving an English version keeps BOTH 1 TA and 1 EN (1 per language)
      await lyricsDownloadService.downloadProviderDocument(englishDoc, {
        autoDownloaded: false,
        userSelected: true,
        replaceExistingMatches: true,
      });
      const matchesMultiLang = await lyricsLocalStorageService.findAllForTrack(
        sessionArtist,
        'Thaen Thaen Thaen',
      );
      expect(matchesMultiLang).toHaveLength(2);
      expect(matchesMultiLang.map((m: any) => m.canonical.metadata.language).sort()).toEqual(['en', 'ta']);

      // A legacy duplicate should be hidden in the list, never deleted from disk.
      const legacy = await lyricsLocalStorageService.saveDocument(
        {
          ...autoSaved.canonical,
          documentId: 'legacy_auto_dup',
          metadata: {
            ...autoSaved.canonical.metadata,
            artist: 'Vidyasagar',
            sourceTrackId: '300',
            autoDownloaded: true,
            userSelected: false,
          },
        },
        'Downloads',
        'Thaen Thaen Thaen.json',
      );
      const afterDedup = await lyricsLocalStorageService.listAll();
      const taTrackItems = afterDedup.filter(
        (it: any) =>
          it.title === 'Thaen Thaen Thaen' && it.language === 'ta',
      );
      expect(taTrackItems).toHaveLength(1);
      expect(taTrackItems[0]!.sourceTrackId).toBe('100');
      expect(taTrackItems[0]!.autoDownloaded).toBe(false);
      expect(await LyrqNative.readLyricsJson(legacy.filePath)).toBeTruthy();
    } finally {
      alertSpy.mockRestore();
      searchSpy.mockRestore();
      if (searchTree) act(() => searchTree!.unmount());
      const leftovers = await lyricsLocalStorageService
        .findAllForTrack(sessionArtist, 'Thaen Thaen Thaen')
        .catch(() => []);
      for (const m of leftovers) {
        await lyricsLocalStorageService.deleteDocument(m.indexItem.filePath).catch(() => false);
      }
      useMusicStore.getState().setSession(null);
      useLyricsStore.getState().clear();
    }
  });
});
