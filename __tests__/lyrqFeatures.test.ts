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
import {Dimensions, Pressable, StyleSheet, View} from 'react-native';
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

      // Tapping BG & Size icon opens the Lyrics Background + Text Size popup instead of navigating away
      const startSize = useSettingsStore.getState().lyricsStyle.fontSize;
      act(() => {
        bgBtn.props.onPress();
      });
      expect(mockNav.navigate).not.toHaveBeenCalledWith('LyricsAnimationStudio');
      const bgPopup = homeTree!.root.findByProps({testID: 'home-bg-studio-popup'});
      expect(bgPopup.findByProps({testID: 'home-bg-effect-reference_gradient'})).toBeTruthy();
      act(() => {
        bgPopup.findByProps({testID: 'home-bg-studio-fontsize-inc'}).props.onPress();
      });
      expect(useSettingsStore.getState().lyricsStyle.fontSize).toBe(Math.min(46, startSize + 2));
      act(() => {
        bgPopup.findByProps({testID: 'home-bg-studio-close'}).props.onPress();
      });
      expect(homeTree!.root.findAllByProps({testID: 'home-bg-studio-popup'})).toHaveLength(0);

      // Playback transport (Previous, Play/Pause, Next) is always visible; lyrics overlay icons start hidden
      expect(
        homeTree!.root.findByProps({testID: 'home-player-controls-overlay'}).props.pointerEvents,
      ).toBe('auto');
      expect(
        homeTree!.root.findByProps({testID: 'home-lyrics-controls-overlay'}).props.pointerEvents,
      ).toBe('none');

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

      // Opening the Style picker from the Player Card renews the auto-hide timeout
      act(() => {
        jest.advanceTimersByTime(2000);
        rootScreen.props.onStartShouldSetResponderCapture();
        selector.props.onPress();
      });
      act(() => { jest.advanceTimersByTime(2999); });
      expect(homeTree!.root.findByProps({testID: 'home-lyrics-style-picker'})).toBeTruthy();
      expect(homeTree!.root.findByProps({testID: 'home-style-orbit'})).toBeTruthy();
      expect(homeTree!.root.findByProps({testID: 'home-style-fisheye'})).toBeTruthy();
      expect(homeTree!.root.findByProps({testID: 'home-style-fisheye_visual'})).toBeTruthy();
      expect(overlay.props.pointerEvents).toBe('auto');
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
});
