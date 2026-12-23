import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  BackHandler,
  Image,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {PREVIEW_ID, useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ExpandIcon,
  FontIcon,
  HamburgerMenuIcon,
  InfoIcon,
  NextTrackIcon,
  PauseBarsIcon,
  PlayTriangleIcon,
  PreviousTrackIcon,
  PlaylistIcon,
  SearchIcon,
  SettingsIcon,
} from '@/core/components/LyricsIcons';
import {LyrqMark, SignalSleeve} from '@/core/components/LyrqMark';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {computeContrastRatio, hexWithAlpha} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {formatDurationMs} from '@/core/utils/formatTime';
import {LyricsBackgroundPopup} from '@/features/lyrics/components/LyricsBackgroundPopup';
import {LyricsMenuDrawer} from '@/features/lyrics/components/LyricsMenuDrawer';
import {SynchronizedLyricsView} from '@/features/lyrics/components/SynchronizedLyricsView';
import {
  getAllFontOptions,
  normalizeLyricsFontFamily,
  resolveLyricsFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {resolveLyricsHierarchyForDisplay} from '@/features/lyrics/synchronization/lyricsHierarchyResolver';
import {
  cycleNextSyncMode,
  FULLSCREEN_STYLE_CYCLE,
  getFullScreenStyleLabel,
  normalizeFullScreenStyle,
  normalizePresentationDisplayMode,
  switchLyricsDisplayMode,
} from '@/features/lyrics/synchronization/lyricsModeController';
import {ArtworkCard} from '@/features/music/components/ArtworkCard';
import {AudioOutputBadge} from '@/features/music/components/AudioOutputBadge';
import {AudioQualityPanel} from '@/features/music/components/AudioQualityPanel';
import {MusicInfoPanel} from '@/features/music/components/MusicInfoPanel';
import {PlaybackControls} from '@/features/music/components/PlaybackControls';
import {MusicVisualEffectsLayer} from '@/features/visuals/components/MusicVisualEffectsLayer';
import {normalizeVisualEffectType} from '@/features/visuals/utils/lyricsEnergy';
import {getPlayerCutout, PlayerCutout} from '@/native/android/LyrqNative';
import {playerEdges} from '../components/playerEdges';
import {startPreview, stopPreview} from '../services/previewTrack';

type Props = NativeStackScreenProps<RootStackParamList, 'HomeLyrics'>;
type ExpandedPane = 'split' | 'lyrics' | 'player';
type AnimPane = 'none' | 'lyrics' | 'player';

const SYNC_NATIVE_DOT_COLOR = '#22C55E';
const SYNC_ESTIMATED_DOT_COLOR = '#FACC15';
const EXPAND_DURATION_MS = 320;
const EXPAND_EASING =
  typeof Easing?.out === 'function' && typeof Easing?.cubic === 'function'
    ? Easing.out(Easing.cubic)
    : typeof Easing?.inOut === 'function'
      ? Easing.inOut(Easing.cubic ?? Easing.quad)
      : undefined;

// The clock is the only part of the player subscribed to interpolated time.
const Timeline = React.memo(({color, ink}: {color: string; ink: string}) => {
  const position = useMusicStore(s => s.interpolatedPositionMs);
  const duration = useMusicStore(s => s.session?.durationMs ?? 0);
  const canSeek = useMusicStore(s => s.session?.canSeek);
  const trackWidth = useRef(0);
  const fraction = duration ? Math.min(1, Math.max(0, position / duration)) : 0;
  const seek = (target: number) =>
    useMusicStore
      .getState()
      .sendAction('seekTo', Math.round(Math.max(0, Math.min(duration, target))));
  return (
    <Pressable
      disabled={!canSeek || !duration}
      accessibilityRole="adjustable"
      accessibilityLabel="Song position"
      accessibilityValue={{min: 0, now: Math.round(fraction * 100), max: 100}}
      accessibilityActions={[{name: 'increment'}, {name: 'decrement'}]}
      onAccessibilityAction={e =>
        seek(position + (e.nativeEvent.actionName === 'increment' ? 10000 : -10000))
      }
      onLayout={e => {
        trackWidth.current = e.nativeEvent.layout.width;
      }}
      onPress={e =>
        trackWidth.current && seek((e.nativeEvent.locationX * duration) / trackWidth.current)
      }
      style={styles.timeline}>
      <View pointerEvents="none" style={{height: 3, backgroundColor: hexWithAlpha(ink, 0.22)}}>
        <View style={{width: `${fraction * 100}%`, backgroundColor: color, height: 3}} />
      </View>
      <View pointerEvents="none" style={styles.times}>
        <Text testID="home-player-time-elapsed" style={[styles.clock, {color: ink}]}>
          {formatDurationMs(position)}
        </Text>
        <Text testID="home-player-time-total" style={[styles.clock, {color: ink}]}>
          {formatDurationMs(duration)}
        </Text>
      </View>
    </Pressable>
  );
});

export const HomeLyricsScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  // Immersive mode can use more space than Android's window metrics report.
  const windowSize = useWindowDimensions();
  const [viewport, setViewport] = useState<{width: number; height: number} | null>(null);
  const {width, height} = viewport ?? windowSize;
  const isLandscape = width > height;
  const [camera, setCamera] = useState<PlayerCutout | null>(null);
  const [headerGap, setHeaderGap] = useState<{x: number; width: number} | null>(null);

  useEffect(() => {
    setCamera(null);
    if (!viewport) return;
    let current = true;
    getPlayerCutout()
      .then(bounds => {
        if (current) setCamera(bounds);
      })
      .catch(() => {}); // Keep the full safe inset if precise bounds are unavailable.
    return () => {
      current = false;
    };
  }, [viewport, insets.top, insets.left, insets.right]);

  const edges = playerEdges(width, height, insets, camera, headerGap);

  const session = useMusicStore(s => s.session);
  const showOutput = useSettingsStore(s => s.showAudioOutputIndicator);
  const sendAction = useMusicStore(s => s.sendAction);
  const document = useLyricsStore(s => s.document);
  const isLoading = useLyricsStore(s => s.isLoading);
  const error = useLyricsStore(s => s.error);
  const lyricsStyle = useSettingsStore(s => s.lyricsStyle);
  const presentation = useSettingsStore(s => s.lyricsPresentation);
  const rawDisplayMode = useSettingsStore(s => s.lyricsDisplayMode);
  const appFont = useSettingsStore(s => s.appFont);
  const customFonts = useSettingsStore(s => s.customFonts);
  const visualEffects = useSettingsStore(s => s.visualEffects);
  const homeControlsAutoHide = useSettingsStore(s => s.homeControlsAutoHide);
  const homeControlsAutoHideMs = useSettingsStore(s => s.homeControlsAutoHideMs);
  const permissions = useSystemStore(s => s.permissions);
  const audioOutput = useSystemStore(s => s.audioOutput);

  const [artLoadFailed, setArtLoadFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(!homeControlsAutoHide);
  const [stylesOpen, setStylesOpen] = useState(false);
  const [bgStudioOpen, setBgStudioOpen] = useState(false);
  const [expandedMenuOpen, setExpandedMenuOpen] = useState(false);
  const [expandedPane, setExpandedPane] = useState<ExpandedPane>('split');
  const [animPane, setAnimPane] = useState<AnimPane>('none');

  const [splitPlayerSize, setSplitPlayerSize] = useState<{width: number; height: number} | null>(
    null,
  );
  const [splitLyricsSize, setSplitLyricsSize] = useState<{width: number; height: number} | null>(
    null,
  );

  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expandedMenuOpenRef = useRef(false);
  expandedMenuOpenRef.current = expandedMenuOpen;

  const lyricsExpand = useSharedValue(0);
  const playerExpand = useSharedValue(0);

  useEffect(() => {
    setArtLoadFailed(false);
  }, [session?.artworkUri]);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const clearAnimTimer = useCallback(() => {
    if (animTimerRef.current) {
      clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (!homeControlsAutoHide || expandedMenuOpenRef.current) return;
    hideTimerRef.current = setTimeout(() => {
      if (!expandedMenuOpenRef.current) {
        setStylesOpen(false);
        setControlsVisible(false);
      }
      hideTimerRef.current = null;
    }, homeControlsAutoHideMs);
  }, [clearHideTimer, homeControlsAutoHide, homeControlsAutoHideMs]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    clearHideTimer();
    setStylesOpen(false);
    setControlsVisible(!homeControlsAutoHide);
    return clearHideTimer;
  }, [homeControlsAutoHide, homeControlsAutoHideMs, clearHideTimer]);

  useEffect(() => {
    if (expandedMenuOpen) {
      clearHideTimer();
      setControlsVisible(true);
    } else if (expandedPane === 'lyrics') {
      scheduleHide();
    }
  }, [expandedMenuOpen, expandedPane, clearHideTimer, scheduleHide]);

  useEffect(() => {
    return () => {
      clearHideTimer();
      clearAnimTimer();
    };
  }, [clearHideTimer, clearAnimTimer]);

  const finishAnim = useCallback(() => {
    clearAnimTimer();
    setAnimPane('none');
  }, [clearAnimTimer]);

  const scheduleAnimFinish = useCallback(() => {
    clearAnimTimer();
    animTimerRef.current = setTimeout(() => {
      setAnimPane('none');
      animTimerRef.current = null;
    }, EXPAND_DURATION_MS + 40);
  }, [clearAnimTimer]);

  const expandLyricsPane = useCallback(() => {
    setStylesOpen(false);
    setBgStudioOpen(false);
    setExpandedMenuOpen(false);
    setAnimPane('lyrics');
    setExpandedPane('lyrics');
    playerExpand.value = 0;
    lyricsExpand.value = withTiming(
      1,
      {duration: EXPAND_DURATION_MS, ...(EXPAND_EASING ? {easing: EXPAND_EASING} : {})},
      finished => {
        if (finished && typeof runOnJS === 'function') runOnJS(finishAnim)();
      },
    );
    scheduleAnimFinish();
    revealControls();
  }, [finishAnim, lyricsExpand, playerExpand, revealControls, scheduleAnimFinish]);

  const expandPlayerPane = useCallback(() => {
    setStylesOpen(false);
    setBgStudioOpen(false);
    setExpandedMenuOpen(false);
    setAnimPane('player');
    setExpandedPane('player');
    lyricsExpand.value = 0;
    playerExpand.value = withTiming(
      1,
      {duration: EXPAND_DURATION_MS, ...(EXPAND_EASING ? {easing: EXPAND_EASING} : {})},
      finished => {
        if (finished && typeof runOnJS === 'function') runOnJS(finishAnim)();
      },
    );
    scheduleAnimFinish();
  }, [finishAnim, lyricsExpand, playerExpand, scheduleAnimFinish]);

  const collapseToSplit = useCallback(() => {
    setStylesOpen(false);
    setBgStudioOpen(false);
    setExpandedMenuOpen(false);
    const currentPane = expandedPane;
    if (currentPane === 'split') return;
    setAnimPane(currentPane);
    setExpandedPane('split');
    if (currentPane === 'lyrics') {
      lyricsExpand.value = withTiming(
        0,
        {duration: EXPAND_DURATION_MS, ...(EXPAND_EASING ? {easing: EXPAND_EASING} : {})},
        finished => {
          if (finished && typeof runOnJS === 'function') runOnJS(finishAnim)();
        },
      );
    } else {
      playerExpand.value = withTiming(
        0,
        {duration: EXPAND_DURATION_MS, ...(EXPAND_EASING ? {easing: EXPAND_EASING} : {})},
        finished => {
          if (finished && typeof runOnJS === 'function') runOnJS(finishAnim)();
        },
      );
    }
    scheduleAnimFinish();
  }, [expandedPane, finishAnim, lyricsExpand, playerExpand, scheduleAnimFinish]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (bgStudioOpen) {
        setBgStudioOpen(false);
        return true;
      }
      if (expandedMenuOpen) {
        setExpandedMenuOpen(false);
        return true;
      }
      if (expandedPane !== 'split') {
        collapseToSplit();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [bgStudioOpen, expandedMenuOpen, expandedPane, collapseToSplit]);

  const controlsAnimatedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(controlsVisible ? 1 : 0, {duration: 220}),
  }));

  const effectivePresentation = normalizeFullScreenStyle(presentation);
  const displayMode = normalizePresentationDisplayMode(rawDisplayMode);
  const syncLetter =
    displayMode === 'line' ? 'L' : displayMode === 'syllable' ? 'S' : 'W';
  const effectiveVisualType = normalizeVisualEffectType(visualEffects.effectType);
  const isSolidThemeBg = effectiveVisualType === 'solid_color';

  const hierarchyInfo = useMemo(
    () => resolveLyricsHierarchyForDisplay(document, displayMode),
    [document, displayMode],
  );
  const hasNativeSelectedSync = Boolean(
    document &&
      !hierarchyInfo.modeUnavailableReason &&
      !hierarchyInfo.hasEstimatedTimings &&
      (hierarchyInfo.provenanceSummary === 'provider' ||
        hierarchyInfo.provenanceSummary === 'verified' ||
        hierarchyInfo.provenanceSummary === 'aligned'),
  );
  const syncStatusColor = hasNativeSelectedSync
    ? SYNC_NATIVE_DOT_COLOR
    : SYNC_ESTIMATED_DOT_COLOR;

  const fontOptions = getAllFontOptions(customFonts);
  const activeLyricsFontId = normalizeLyricsFontFamily(
    effectivePresentation === 'orbit' ? appFont.fontFamily : lyricsStyle.fontFamily,
    customFonts,
  );
  const activeLyricsFontOption =
    fontOptions.find(f => f.id === activeLyricsFontId) ?? fontOptions[0]!;
  const previewSampleFont = resolveLyricsFontFamily(
    activeLyricsFontId,
    'Sing along under the neon lights',
    'en',
    customFonts,
  );

  const preview = session?.sessionId === PREVIEW_ID;
  const fg = isSolidThemeBg ? theme.textPrimary : '#F6F7F3';
  const muted = hexWithAlpha(fg, 0.68);
  const rule = hexWithAlpha(fg, 0.16);
  const accent =
    isSolidThemeBg || computeContrastRatio(theme.accent, '#101110') > 3
      ? theme.accent
      : '#20DB69';
  const ink = computeContrastRatio(accent, '#101110') > 4 ? '#101110' : '#FFFFFF';
  const controlBackground = hexWithAlpha(isSolidThemeBg ? theme.background : '#101110', 0.88);
  const shadowTopColor = isSolidThemeBg
    ? hexWithAlpha(theme.background, 0.92)
    : 'rgba(6, 8, 10, 0.84)';
  const shadowMidColor = isSolidThemeBg
    ? hexWithAlpha(theme.background, 0.48)
    : 'rgba(6, 8, 10, 0.42)';
  const shadowZeroColor = isSolidThemeBg
    ? hexWithAlpha(theme.background, 0)
    : 'rgba(6, 8, 10, 0)';

  const taller = isLandscape && height - insets.top - insets.bottom > 422;
  const size = taller
    ? Math.max(100, Math.min(height - insets.top - insets.bottom - 263, width * 0.34 - 36, 335))
    : isLandscape
      ? Math.max(64, Math.min(132, height - insets.top - insets.bottom - 209, width * 0.16))
      : Math.min(110, Math.max(65, width * 0.24));
  const usableWidth = width - insets.left - insets.right;
  const playerWidth = Math.min(usableWidth * 0.52, Math.max(286, usableWidth * 0.385));

  const splitPlayerH = splitPlayerSize?.height || Math.round(height * 0.42);
  const splitPlayerW = splitPlayerSize?.width || playerWidth + insets.left;
  const splitLyricsH = splitLyricsSize?.height || Math.round(height * 0.58);
  const splitLyricsW =
    splitLyricsSize?.width || Math.max(160, width - (playerWidth + insets.left));

  const playerAnimatedStyle = useAnimatedStyle(() => {
    const lyricsPhase = expandedPane === 'lyrics' || animPane === 'lyrics';
    const playerPhase = expandedPane === 'player' || animPane === 'player';
    if (!lyricsPhase && !playerPhase) {
      return {};
    }
    if (lyricsPhase) {
      const t = Math.max(0, Math.min(1, lyricsExpand.value));
      const invFade = Math.max(0, 1 - t / 0.72);
      if (isLandscape) {
        return {
          width: splitPlayerW * (1 - t),
          opacity: invFade,
          paddingLeft: edges.left * (1 - t),
          paddingRight: edges.right * (1 - t),
          borderRightWidth: 0,
          overflow: 'hidden' as const,
        };
      }
      return {
        height: splitPlayerH * (1 - t),
        opacity: invFade,
        paddingTop: edges.top * (1 - t),
        paddingBottom: edges.bottom * (1 - t),
        overflow: 'hidden' as const,
      };
    }
    const p = Math.max(0, Math.min(1, playerExpand.value));
    if (isLandscape) {
      return {
        width: splitPlayerW + (width - splitPlayerW) * p,
        borderRightWidth: 0,
        flex: 1,
      };
    }
    return {
      flex: 1,
    };
  }, [
    expandedPane,
    animPane,
    isLandscape,
    splitPlayerH,
    splitPlayerW,
    width,
    edges.top,
    edges.bottom,
    edges.left,
    edges.right,
  ]);

  const lyricsAnimatedStyle = useAnimatedStyle(() => {
    const lyricsPhase = expandedPane === 'lyrics' || animPane === 'lyrics';
    const playerPhase = expandedPane === 'player' || animPane === 'player';
    if (!lyricsPhase && !playerPhase) {
      return {};
    }
    if (playerPhase) {
      const p = Math.max(0, Math.min(1, playerExpand.value));
      const invFade = Math.max(0, 1 - p / 0.72);
      if (isLandscape) {
        return {
          flex: 0,
          width: splitLyricsW * (1 - p),
          opacity: invFade,
          marginRight: insets.right * (1 - p),
          overflow: 'hidden' as const,
        };
      }
      return {
        flex: 0,
        height: splitLyricsH * (1 - p),
        opacity: invFade,
        marginBottom: insets.bottom * (1 - p),
        overflow: 'hidden' as const,
      };
    }
    const t = Math.max(0, Math.min(1, lyricsExpand.value));
    if (isLandscape) {
      return {
        flex: 1,
        marginTop: insets.top,
        marginLeft: insets.left * t,
      };
    }
    return {
      flex: 1,
      paddingTop: insets.top * t,
    };
  }, [
    expandedPane,
    animPane,
    isLandscape,
    splitLyricsH,
    splitLyricsW,
    insets.top,
    insets.left,
    insets.right,
    insets.bottom,
  ]);

  const type = {fontFamily: theme.appFontFamily, color: fg};
  const output = [
    audioOutput.deviceName,
    audioOutput.bluetoothCodec || audioOutput.connectionType,
    audioOutput.bitsPerSample && audioOutput.bitsPerSample + '-bit',
    audioOutput.sampleRateHz && audioOutput.sampleRateHz / 1000 + ' kHz',
  ]
    .filter(Boolean)
    .join(' · ');

  const openSearch = () => navigation.navigate('LyricsSearch');

  const button = (
    label: string,
    onPress: () => void,
    icon: React.ReactNode,
    testID?: string,
    disabled = false,
    extraStyle?: object,
  ) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.action,
        extraStyle,
        {opacity: disabled ? 0.35 : pressed ? 0.6 : 1},
      ]}>
      {icon}
    </Pressable>
  );

  const renderSyncAndDetailsBox = () => (
    <View
      testID="home-sync-details-box"
      style={[
        styles.syncDetailsGroup,
        {backgroundColor: controlBackground, borderColor: rule},
      ]}>
      <Pressable
        testID="home-sync-level-pill"
        accessibilityRole="button"
        accessibilityLabel={`${displayMode}, ${
          hasNativeSelectedSync ? 'source timing' : 'estimated or unavailable'
        }. Change timing`}
        onPress={() => switchLyricsDisplayMode(cycleNextSyncMode(displayMode))}
        style={styles.syncBadgeBtn}>
        <View
          testID="home-sync-status-dot"
          style={[styles.syncBadgeBox, {backgroundColor: syncStatusColor}]}>
          <Text testID="home-sync-letter" style={styles.syncBadgeLetter}>
            {syncLetter}
          </Text>
        </View>
      </Pressable>
      {button(
        'Lyrics details',
        () => navigation.navigate('LyricsDetails'),
        <InfoIcon size={17} color={fg} />,
        'home-lyrics-details-icon',
        false,
        styles.syncInfoBtn,
      )}
    </View>
  );

  const idle = !session && !document && !isLoading;

  const availableDetailH = Math.max(200, height - insets.top - insets.bottom - 72);
  const availableDetailW = Math.max(260, width - insets.left - insets.right - 32);
  const detailArtworkSize = isLandscape
    ? Math.round(Math.max(132, Math.min(availableDetailH * 0.62, availableDetailW * 0.34, 280)))
    : Math.round(Math.max(150, Math.min(availableDetailW * 0.62, availableDetailH * 0.34, 260)));

  const onPlayerLayout = (e: LayoutChangeEvent) => {
    if (expandedPane === 'split' && animPane === 'none') {
      const {width: w, height: h} = e.nativeEvent.layout;
      if (w > 0 && h > 0) setSplitPlayerSize({width: w, height: h});
    }
  };

  const onLyricsLayout = (e: LayoutChangeEvent) => {
    if (expandedPane === 'split' && animPane === 'none') {
      const {width: w, height: h} = e.nativeEvent.layout;
      if (w > 0 && h > 0) setSplitLyricsSize({width: w, height: h});
    }
  };

  const detailMetaContent = (
    <View style={styles.expandedDetailBody}>
      <Text style={[styles.detailAppName, {color: session?.brandColor ?? accent}]}>
        {session ? session.displayAppName.toUpperCase() : 'NO ACTIVE SESSION'}
      </Text>
      <Text style={[styles.detailTitle, type]} numberOfLines={2}>
        {session?.title || document?.title || 'Play music in Spotify or Apple Music'}
      </Text>
      <Text style={[styles.detailArtist, {color: muted}]} numberOfLines={2}>
        {session
          ? [session.artist, session.album].filter(Boolean).join(' · ')
          : document?.artist || 'Waiting for MediaSession…'}
      </Text>

      <AudioOutputBadge />
      <Timeline color={accent} ink={fg} />

      <PlaybackControls session={session} onAction={a => sendAction(a)} />

      <View style={styles.detailToolsRow}>
        {renderSyncAndDetailsBox()}
        <Pressable
          testID="home-expanded-player-bg-btn"
          accessibilityRole="button"
          accessibilityLabel="Lyrics background and font size"
          onPress={() => setBgStudioOpen(open => !open)}
          style={[
            styles.detailToolBtn,
            {backgroundColor: controlBackground, borderColor: rule},
          ]}>
          <FontIcon size={17} color={accent} />
          <Text style={[styles.label, {color: fg}]}>BG & SIZE</Text>
        </Pressable>
      </View>

      {idle ? (
        <View style={styles.detailIdleRow}>
          <Pressable onPress={startPreview} style={[styles.cta, {backgroundColor: accent}]}>
            <PlayTriangleIcon size={13} color={ink} />
            <Text style={[styles.label, {color: ink}]}>PREVIEW</Text>
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate('MusicSources')}
            style={[styles.cta, {borderWidth: 1, borderColor: rule}]}>
            <Text style={[styles.label, {color: fg}]}>MUSIC SOURCES</Text>
          </Pressable>
        </View>
      ) : null}

      <AudioQualityPanel defaultExpanded />
      <MusicInfoPanel session={session} lyrics={document} />
    </View>
  );

  return (
    <View
      testID="home-screen-root"
      onLayout={event => {
        const {width: w, height: h} = event.nativeEvent.layout;
        if (w > 0 && h > 0) setViewport({width: w, height: h});
      }}
      onStartShouldSetResponderCapture={() => {
        revealControls();
        return false;
      }}
      style={[
        styles.root,
        {
          backgroundColor: isSolidThemeBg ? theme.background : '#101110',
          flexDirection: isLandscape ? 'row' : 'column',
        },
      ]}>
      <MusicVisualEffectsLayer variant="card" />

      <Animated.View
        testID="home-player-card"
        onLayout={onPlayerLayout}
        pointerEvents={expandedPane === 'lyrics' ? 'none' : 'auto'}
        importantForAccessibility={expandedPane === 'lyrics' ? 'no-hide-descendants' : 'auto'}
        style={[
          isLandscape && styles.landscapePlayer,
          {
            width: isLandscape ? playerWidth + insets.left : '100%',
            paddingTop: edges.top,
            paddingLeft: edges.left,
            paddingRight: edges.right,
            paddingBottom: edges.bottom,
            borderColor: rule,
            borderRightWidth: isLandscape ? 1 : 0,
          },
          playerAnimatedStyle,
        ]}>
        {expandedPane === 'player' ? (
          <View testID="home-expanded-player-details" style={styles.space}>
            <View style={[styles.expandedTopBar, {marginLeft: edges.controlsMargin}]}>
              <Pressable
                testID="home-player-collapse-btn"
                accessibilityRole="button"
                accessibilityLabel="Back to split player and lyrics"
                hitSlop={10}
                onPress={collapseToSplit}
                style={[
                  styles.collapsePill,
                  {backgroundColor: controlBackground, borderColor: rule},
                ]}>
                <ChevronUpIcon size={18} color={fg} />
                <Text style={[styles.label, {color: fg}]}>PLAYER</Text>
              </Pressable>

              <View style={styles.row}>
                {button('Find lyrics', openSearch, <SearchIcon color={fg} size={19} />)}
                {button(
                  'Settings',
                  () => navigation.navigate('SettingsHub'),
                  <SettingsIcon color={fg} size={19} />,
                )}
                <Pressable
                  testID="home-player-to-lyrics-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Expand full lyrics"
                  onPress={expandLyricsPane}
                  style={[
                    styles.collapsePill,
                    {backgroundColor: controlBackground, borderColor: rule},
                  ]}>
                  <Text style={[styles.label, {color: accent}]}>LYRICS</Text>
                  <ChevronDownIcon size={16} color={accent} />
                </Pressable>
              </View>
            </View>

            {isLandscape ? (
              <View style={styles.expandedLandscapeBody}>
                <View style={styles.expandedArtCol}>
                  <ArtworkCard
                    artworkUri={session?.artworkUri ?? null}
                    size={detailArtworkSize}
                    title={session?.title}
                    glowColor={session?.isPlaying ? session.artworkAccentColor : null}
                  />
                </View>
                <ScrollView
                  style={styles.space}
                  contentContainerStyle={[
                    styles.expandedScrollContent,
                    {paddingBottom: Math.max(24, insets.bottom + 16)},
                  ]}
                  showsVerticalScrollIndicator={false}>
                  {detailMetaContent}
                </ScrollView>
              </View>
            ) : (
              <ScrollView
                style={styles.space}
                contentContainerStyle={[
                  styles.expandedScrollContent,
                  {paddingBottom: Math.max(24, insets.bottom + 16)},
                ]}
                showsVerticalScrollIndicator={false}>
                <View style={styles.expandedPortraitArtWrap}>
                  <ArtworkCard
                    artworkUri={session?.artworkUri ?? null}
                    size={detailArtworkSize}
                    title={session?.title}
                    glowColor={session?.isPlaying ? session.artworkAccentColor : null}
                  />
                </View>
                {detailMetaContent}
              </ScrollView>
            )}
          </View>
        ) : (
          <>
            <View
              style={[styles.row, {height: edges.headerHeight, marginLeft: edges.headerMargin}]}>
              <LyrqMark size={19} color={accent} />
              <Text style={[styles.brand, type]}>LYRQ</Text>
              <View
                style={styles.space}
                onLayout={e => {
                  const {x, width: gapWidth} = e.nativeEvent.layout;
                  setHeaderGap({x, width: gapWidth});
                }}
              />
              {button('Find lyrics', openSearch, <SearchIcon color={fg} size={20} />)}
              {button(
                'Saved lyrics',
                () => navigation.navigate('LyricsLibrary'),
                <PlaylistIcon color={fg} size={21} />,
              )}
              {button(
                'Settings',
                () => navigation.navigate('SettingsHub'),
                <SettingsIcon color={fg} size={20} />,
                'home-header-settings-btn',
              )}
            </View>

            <View style={[styles.hero, taller && styles.tallHero]}>
              <View style={{width: size, height: size, marginBottom: taller ? 12 : 0}}>
                <View style={[styles.shadow, {backgroundColor: hexWithAlpha('#000000', 0.55)}]} />
                {session?.artworkUri && !artLoadFailed ? (
                  <Image
                    source={{uri: session.artworkUri}}
                    style={{width: size, height: size}}
                    onError={() => setArtLoadFailed(true)}
                  />
                ) : (
                  <SignalSleeve size={size} paper={accent} ink={ink} />
                )}
              </View>
              <View style={taller ? {width: '100%'} : styles.meta}>
                <Pressable
                  testID="home-player-song-title-btn"
                  accessibilityRole="button"
                  onPress={expandPlayerPane}>
                  <Text
                    testID="home-player-title"
                    numberOfLines={taller ? 1 : 2}
                    style={[styles.songTitle, type, {fontSize: isLandscape && !taller ? 18 : 23}]}>
                    {session?.title || document?.title || 'Ready to listen'}
                  </Text>
                </Pressable>
                <Text
                  numberOfLines={1}
                  testID="home-player-artist-album"
                  style={[styles.artist, {color: accent}]}>
                  {session
                    ? [session.artist, session.album].filter(Boolean).join(' · ') ||
                      session.displayAppName
                    : document?.artist || 'Play a song in your music app'}
                </Text>
                {session && !preview && (
                  <View style={[styles.row, {marginTop: 6}]}>
                    <Text numberOfLines={1} style={[styles.detail, {color: muted}]}>
                      {session.displayAppName}
                    </Text>
                    {showOutput && (
                      <Text
                        numberOfLines={1}
                        style={[styles.detail, {color: muted, flexShrink: 1}]}>
                        {' '}
                        / {output}
                      </Text>
                    )}
                  </View>
                )}
              </View>
            </View>
            {session && <Timeline color={accent} ink={fg} />}
            {idle ? (
              <View style={[styles.idleActions, {marginLeft: edges.controlsMargin}]}>
                <Pressable onPress={startPreview} style={[styles.cta, {backgroundColor: accent}]}>
                  <PlayTriangleIcon size={13} color={ink} />
                  <Text style={[styles.label, {color: ink}]}>PREVIEW</Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    permissions.notificationListener
                      ? openSearch()
                      : navigation.navigate('PermissionSetup')
                  }
                  style={[styles.cta, {borderWidth: 1, borderColor: rule}]}>
                  <Text style={[styles.label, {color: fg}]}>
                    {permissions.notificationListener ? 'FIND LYRICS' : 'SET UP'}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View
                testID="home-player-controls-overlay"
                pointerEvents="auto"
                style={[styles.transport, {marginLeft: edges.controlsMargin}]}>
                {renderSyncAndDetailsBox()}
                {button(
                  'Previous track',
                  () => sendAction('previous'),
                  <PreviousTrackIcon size={21} color={fg} />,
                  'home-player-prev-btn',
                  !session?.canSkipPrevious,
                )}
                <Pressable
                  testID="home-player-playpause-btn"
                  accessibilityRole="button"
                  accessibilityLabel={session?.isPlaying ? 'Pause' : 'Play'}
                  disabled={!session}
                  onPress={() => sendAction(session?.isPlaying ? 'pause' : 'play')}
                  style={({pressed}) => [
                    styles.play,
                    {backgroundColor: accent, opacity: !session ? 0.4 : pressed ? 0.8 : 1},
                  ]}>
                  {session?.isPlaying ? (
                    <PauseBarsIcon size={24} color={ink} />
                  ) : (
                    <PlayTriangleIcon size={23} color={ink} />
                  )}
                </Pressable>
                {button(
                  'Next track',
                  () => sendAction('next'),
                  <NextTrackIcon size={21} color={fg} />,
                  'home-player-next-btn',
                  !session?.canSkipNext,
                )}
                <View style={styles.studio}>
                  {button(
                    'Lyrics background and size',
                    () => {
                      setStylesOpen(false);
                      setBgStudioOpen(open => !open);
                    },
                    <FontIcon size={20} color={accent} />,
                    'home-lyrics-studio-btn',
                  )}
                </View>
              </View>
            )}
          </>
        )}
      </Animated.View>

      <Animated.View
        testID="home-lyrics-tap-area"
        onLayout={onLyricsLayout}
        pointerEvents={expandedPane === 'player' ? 'none' : 'auto'}
        importantForAccessibility={expandedPane === 'player' ? 'no-hide-descendants' : 'auto'}
        style={[
          styles.space,
          {
            marginTop: isLandscape ? insets.top : 0,
            marginLeft: isLandscape ? 0 : insets.left,
            marginRight: insets.right,
            marginBottom: insets.bottom,
          },
          lyricsAnimatedStyle,
        ]}>
        {idle ? (
          <View style={styles.empty}>
            <View style={[styles.intro, {backgroundColor: accent}]}>
              <Text style={[type, styles.introTitle, {color: ink}]}>Sing along.</Text>
              <Text style={{color: ink, fontSize: 14, lineHeight: 20}}>
                {permissions.notificationListener
                  ? 'Start playback to see your lyrics here.'
                  : 'Enable notification access to follow the song playing on your phone.'}
              </Text>
            </View>
            <Pressable style={styles.shortcut} onPress={openSearch}>
              <Text style={[type, {fontSize: 17}]}>Find a song</Text>
              <SearchIcon color={accent} />
            </Pressable>
            <Pressable
              style={[styles.shortcut, {borderTopWidth: 1, borderColor: rule}]}
              onPress={() => navigation.navigate('LyricsAnimationStudio')}>
              <Text style={[type, {fontSize: 17}]}>Lyrics studio</Text>
              <FontIcon color={accent} />
            </Pressable>
          </View>
        ) : !document && !isLoading ? (
          <View style={[styles.empty, {alignItems: 'center', gap: 18}]}>
            <Text style={{color: fg}}>{error || 'No lyrics selected'}</Text>
            <Pressable onPress={openSearch} style={[styles.cta, {backgroundColor: accent}]}>
              <Text style={[styles.label, {color: ink}]}>FIND LYRICS</Text>
            </Pressable>
          </View>
        ) : (
          <SynchronizedLyricsView
            document={document}
            styleSettings={lyricsStyle}
            presentation={effectivePresentation}
            displayMode={document?.syncLevel === 'plain' ? 'line' : displayMode}
            isLoading={isLoading && !document}
            error={error}
            compact={expandedPane === 'lyrics' ? false : !isLandscape || height < 450}
          />
        )}
        {appFont.previewOnLyricsPage && (
          <View style={{paddingHorizontal: 20, paddingVertical: 8}}>
            <Text style={[styles.mode, {color: muted}]}>
              {activeLyricsFontOption.label} · {lyricsStyle.fontSize} pt
            </Text>
            <Text style={{color: fg, fontFamily: previewSampleFont, fontSize: 17}}>
              Sing along under the neon lights
            </Text>
          </View>
        )}

        {expandedPane === 'lyrics' ? (
          <Animated.View
            testID="home-expanded-lyrics-overlay"
            pointerEvents={controlsVisible ? 'auto' : 'none'}
            importantForAccessibility={controlsVisible ? 'auto' : 'no-hide-descendants'}
            style={[
              styles.expandedLyricsOverlay,
              {
                paddingTop: isLandscape ? 8 : Math.max(10, insets.top + 6),
              },
              controlsAnimatedStyle,
            ]}>
            <View pointerEvents="none" style={styles.shadowGradientWrap}>
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient id="expandedLyricsTopShadow" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={shadowTopColor} stopOpacity="1" />
                    <Stop offset="0.58" stopColor={shadowMidColor} stopOpacity="1" />
                    <Stop offset="1" stopColor={shadowZeroColor} stopOpacity="0" />
                  </LinearGradient>
                </Defs>
                <Rect
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  fill="url(#expandedLyricsTopShadow)"
                />
              </Svg>
            </View>

            <View style={styles.expandedLyricsHeader}>
              <Pressable
                testID="home-lyrics-collapse-btn"
                accessibilityRole="button"
                accessibilityLabel="Back to split view"
                hitSlop={10}
                onPress={collapseToSplit}
                style={styles.expandedIconBtn}>
                <ChevronDownIcon size={22} color={fg} />
              </Pressable>

              <View style={styles.expandedTrackInfo}>
                <View style={styles.miniArtFrame}>
                  {session?.artworkUri && !artLoadFailed ? (
                    <Image
                      source={{uri: session.artworkUri}}
                      style={styles.miniArtImg}
                      onError={() => setArtLoadFailed(true)}
                    />
                  ) : (
                    <SignalSleeve size={34} paper={accent} ink={ink} />
                  )}
                </View>
                <View style={styles.space}>
                  <Text
                    testID="home-expanded-lyrics-title"
                    numberOfLines={1}
                    style={[styles.expandedSongTitle, {color: fg}]}>
                    {session?.title || document?.title || 'Lyrics'}
                  </Text>
                  <Text numberOfLines={1} style={[styles.expandedSongArtist, {color: muted}]}>
                    {session?.artist || document?.artist || ''}
                  </Text>
                </View>
              </View>

              <View style={styles.expandedActions}>
                <Pressable
                  testID="home-expanded-lyrics-details-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Current Song Lyrics Details"
                  hitSlop={10}
                  onPress={() => {
                    setExpandedMenuOpen(false);
                    revealControls();
                    navigation.navigate('LyricsDetails');
                  }}
                  style={styles.expandedIconBtn}>
                  <InfoIcon size={19} color={fg} />
                </Pressable>
                <Pressable
                  testID="home-expanded-lyrics-search-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Search lyrics"
                  hitSlop={10}
                  onPress={() => {
                    setExpandedMenuOpen(false);
                    revealControls();
                    navigation.navigate('LyricsSearch');
                  }}
                  style={styles.expandedIconBtn}>
                  <SearchIcon size={19} color={accent} />
                </Pressable>
                <Pressable
                  testID="home-expanded-lyrics-menu-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Lyrics menu"
                  hitSlop={10}
                  onPress={() => {
                    revealControls();
                    setExpandedMenuOpen(prev => !prev);
                  }}
                  style={[
                    styles.expandedIconBtn,
                    expandedMenuOpen && {backgroundColor: hexWithAlpha(fg, 0.14)},
                  ]}>
                  <HamburgerMenuIcon size={20} color={fg} />
                </Pressable>
              </View>
            </View>
          </Animated.View>
        ) : (
          <Animated.View
            testID="home-lyrics-controls-overlay"
            pointerEvents={controlsVisible ? 'auto' : 'none'}
            importantForAccessibility={controlsVisible ? 'auto' : 'no-hide-descendants'}
            style={[styles.controlsOverlay, controlsAnimatedStyle]}>
            <View style={[styles.row, styles.controlBar]}>
              <View style={[styles.row, styles.controlGroup, {backgroundColor: controlBackground}]}>
                <Pressable
                  testID="home-lyrics-style-btn"
                  onPress={() => {
                    setBgStudioOpen(false);
                    setStylesOpen(open => !open);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Change lyrics style"
                  accessibilityState={{expanded: stylesOpen}}
                  style={[styles.row, styles.styleButton]}>
                  <View style={{width: 13, height: 3, marginRight: 9, backgroundColor: accent}} />
                  <Text style={[styles.label, {color: accent}]}>
                    {getFullScreenStyleLabel(effectivePresentation)} {stylesOpen ? '↑' : '↓'}
                  </Text>
                </Pressable>
                {preview && (
                  <Pressable onPress={stopPreview} style={{padding: 10}}>
                    <Text style={[styles.mode, {color: fg}]}>END PREVIEW</Text>
                  </Pressable>
                )}
              </View>
              <View style={[styles.row, styles.controlGroup, {backgroundColor: controlBackground}]}>
                {button(
                  'Full screen lyrics',
                  expandLyricsPane,
                  <ExpandIcon color={fg} />,
                  'home-lyrics-fullscreen-btn',
                )}
              </View>
            </View>
            {stylesOpen && (
              <View
                testID="home-lyrics-style-picker"
                style={[styles.picker, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
                {FULLSCREEN_STYLE_CYCLE.map(id => {
                  const active = id === effectivePresentation;
                  return (
                    <Pressable
                      key={id}
                      testID={`home-style-${id}`}
                      accessibilityRole="button"
                      accessibilityState={{selected: active}}
                      onPress={() => {
                        useSettingsStore.getState().updateSettings({lyricsPresentation: id});
                        setStylesOpen(false);
                      }}
                      style={[
                        styles.option,
                        {backgroundColor: active ? theme.accent : theme.background},
                      ]}>
                      <Text
                        style={[styles.mode, {color: active ? theme.onAccent : theme.textPrimary}]}>
                        {getFullScreenStyleLabel(id)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </Animated.View>
        )}
      </Animated.View>

      {expandedPane === 'lyrics' ? (
        <LyricsMenuDrawer
          visible={expandedMenuOpen}
          onClose={() => setExpandedMenuOpen(false)}
          topOffset={Math.max(58, insets.top + 46)}
          rightOffset={Math.max(14, insets.right + 12)}
          onNavigateStudio={() => navigation.navigate('LyricsAnimationStudio')}
          onNavigateDetails={() => navigation.navigate('LyricsDetails')}
          onNavigateSettings={() => navigation.navigate('SettingsHub')}
        />
      ) : null}

      {bgStudioOpen ? (
        <View style={styles.bgPopupOverlay} pointerEvents="box-none">
          <Pressable
            testID="home-bg-studio-backdrop"
            style={styles.bgPopupBackdrop}
            onPress={() => setBgStudioOpen(false)}
          />
          <View
            style={[
              styles.bgPopupSheet,
              {
                paddingLeft: Math.max(12, insets.left + 8),
                paddingRight: Math.max(12, insets.right + 8),
                paddingBottom: Math.max(18, insets.bottom + 10),
              },
            ]}
            pointerEvents="box-none">
            <View style={styles.bgPopupInner}>
              <LyricsBackgroundPopup visible onClose={() => setBgStudioOpen(false)} />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {flex: 1, overflow: 'hidden'},
  landscapePlayer: {justifyContent: 'space-between'},
  row: {alignItems: 'center', flexDirection: 'row'},
  space: {flex: 1},
  brand: {marginLeft: 8, fontSize: 18, letterSpacing: -0.9},
  action: {width: 42, height: 44, alignItems: 'center', justifyContent: 'center'},
  hero: {flexDirection: 'row', alignItems: 'center', paddingVertical: 7},
  tallHero: {flexDirection: 'column', alignItems: 'flex-start'},
  shadow: {position: 'absolute', width: '100%', height: '100%', top: 5, left: 5},
  meta: {flex: 1, paddingLeft: 17},
  songTitle: {letterSpacing: -0.8, includeFontPadding: false},
  artist: {fontWeight: '800', fontSize: 12, marginTop: 3},
  detail: {fontSize: 11},
  times: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 5},
  timeline: {paddingTop: 12, paddingBottom: 6},
  clock: {opacity: 0.68, fontSize: 10, fontVariant: ['tabular-nums']},
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  syncDetailsGroup: {
    width: 70,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 4,
    gap: 2,
  },
  syncBadgeBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncBadgeBox: {
    width: 28,
    height: 28,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncBadgeLetter: {
    color: '#08100A',
    fontSize: 13,
    fontWeight: '900',
    includeFontPadding: false,
  },
  syncInfoBtn: {
    width: 30,
    height: 28,
  },
  studio: {width: 70, flexShrink: 1, alignItems: 'flex-end'},
  mode: {fontSize: 10, fontWeight: '800', letterSpacing: 0.3},
  label: {fontSize: 10, fontWeight: '900', letterSpacing: 1.4},
  play: {alignItems: 'center', justifyContent: 'center', width: 50, height: 50},
  idleActions: {flexDirection: 'row', gap: 10, marginTop: 13, marginBottom: 5},
  cta: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    flexGrow: 1,
    maxHeight: 44,
    paddingHorizontal: 16,
    height: 44,
    gap: 9,
  },
  controlsOverlay: {position: 'absolute', top: 0, left: 0, right: 0, zIndex: 6},
  controlBar: {justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 5},
  controlGroup: {borderRadius: 8},
  styleButton: {height: 44, paddingHorizontal: 10},
  picker: {
    marginHorizontal: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 8,
    gap: 5,
    borderWidth: 1,
    elevation: 10,
  },
  option: {
    width: '23%',
    minWidth: 69,
    flexGrow: 1,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  empty: {flex: 1, justifyContent: 'center'},
  intro: {paddingHorizontal: 24, paddingVertical: 22, marginBottom: 8},
  introTitle: {fontSize: 36, lineHeight: 45, letterSpacing: -1.6, marginBottom: 5},
  shortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    marginHorizontal: 24,
  },
  expandedTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
  },
  collapsePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  expandedLandscapeBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 20,
  },
  expandedArtCol: {
    width: '38%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedPortraitArtWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    marginBottom: 12,
  },
  expandedScrollContent: {
    flexGrow: 1,
    gap: 12,
  },
  expandedDetailBody: {
    gap: 10,
  },
  detailAppName: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  detailTitle: {
    fontSize: 25,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  detailArtist: {
    fontSize: 15,
    fontWeight: '600',
  },
  detailToolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginVertical: 2,
  },
  detailToolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  detailIdleRow: {
    flexDirection: 'row',
    gap: 10,
    marginVertical: 4,
  },
  expandedLyricsOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 12,
    paddingHorizontal: 12,
    paddingBottom: 28,
  },
  shadowGradientWrap: {
    ...StyleSheet.absoluteFillObject,
  },
  expandedLyricsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  expandedIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedTrackInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniArtFrame: {
    width: 34,
    height: 34,
    overflow: 'hidden',
    borderRadius: 4,
  },
  miniArtImg: {
    width: 34,
    height: 34,
  },
  expandedSongTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  expandedSongArtist: {
    fontSize: 11,
    fontWeight: '600',
  },
  expandedActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  bgPopupOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 30,
  },
  bgPopupBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.36)',
  },
  bgPopupSheet: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bgPopupInner: {
    width: '100%',
    maxWidth: 420,
  },
});
