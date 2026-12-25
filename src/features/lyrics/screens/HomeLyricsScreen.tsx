import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  BackHandler,
  Image,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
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
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  AudioOutputCategoryIcon,
  FontIcon,
  InfoIcon,
  LyricsStyleIcon,
  NextTrackIcon,
  PaletteIcon,
  PauseBarsIcon,
  PlayTriangleIcon,
  PreviousTrackIcon,
  PlaylistIcon,
  SearchIcon,
  SettingsIcon,
  SourceAppBadgeIcon,
} from '@/core/components/LyricsIcons';
import {LyrqMark, SignalSleeve} from '@/core/components/LyrqMark';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {computeContrastRatio, hexWithAlpha, normalizeHexColor} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {isCanvasPresentation, LYRICS_PRESENTATIONS} from '@/core/types';
import {formatDurationMs} from '@/core/utils/formatTime';
import {getEffectiveDocumentLanguage} from '@/core/utils/syllabifier';
import {LyricsBackgroundPopup} from '@/features/lyrics/components/LyricsBackgroundPopup';
import {SynchronizedLyricsView} from '@/features/lyrics/components/SynchronizedLyricsView';
import {
  getAllFontOptions,
  normalizeLyricsFontFamily,
  resolveLyricsFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {resolveLyricsHierarchyForDisplay} from '@/features/lyrics/synchronization/lyricsHierarchyResolver';
import {
  cycleNextSyncMode,
  getFullScreenStyleLabel,
  normalizePresentationDisplayMode,
  switchLyricsDisplayMode,
} from '@/features/lyrics/synchronization/lyricsModeController';
import {ArtworkCard} from '@/features/music/components/ArtworkCard';
import {AudioQualityPanel} from '@/features/music/components/AudioQualityPanel';
import {MusicInfoPanel} from '@/features/music/components/MusicInfoPanel';
import {PlaybackControls} from '@/features/music/components/PlaybackControls';
import {MusicVisualEffectsLayer} from '@/features/visuals/components/MusicVisualEffectsLayer';
import {normalizeVisualEffectType} from '@/features/visuals/utils/lyricsEnergy';
import {getPlayerCutout, LyrqNative, onOpenExpandedLyrics, PlayerCutout} from '@/native/android/LyrqNative';
import {playerEdges} from '../components/playerEdges';
import {startPreview, stopPreview} from '../services/previewTrack';

type Props = NativeStackScreenProps<RootStackParamList, 'HomeLyrics'>;
type ExpandedPane = 'split' | 'lyrics' | 'player';

const SYNC_NATIVE_DOT_COLOR = '#22C55E';
const SYNC_ESTIMATED_DOT_COLOR = '#FACC15';
const TRANSITION_DURATION_MS = 180;
const TRANSITION_EASING =
  typeof Easing?.out === 'function' && typeof Easing?.cubic === 'function'
    ? Easing.out(Easing.cubic)
    : typeof Easing?.inOut === 'function'
      ? Easing.inOut(Easing.cubic ?? Easing.quad)
      : undefined;

// Dedicated animated overlay wrapper so split and full-screen overlays each own their own
// Reanimated descriptor and initialize opacity immediately on mount without stale detachments.
const FadeControlsOverlay: React.FC<{
  visible: boolean;
  overlayTestID: string;
  style: StyleProp<ViewStyle>;
  onLayout?: (e: LayoutChangeEvent) => void;
  children: React.ReactNode;
}> = ({visible, overlayTestID, style, onLayout, children}) => {
  const opacity = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    opacity.value = withTiming(visible ? 1 : 0, {
      duration: visible ? 110 : 180,
    });
  }, [visible, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      testID={overlayTestID}
      onLayout={onLayout}
      pointerEvents={visible ? 'auto' : 'none'}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[style, animStyle]}>
      {children}
    </Animated.View>
  );
};

// The clock is the only part of the player subscribed to interpolated time.
const Timeline = React.memo(({color, ink, shiftLeft = 0}: {color: string; ink: string; shiftLeft?: number}) => {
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
      style={[styles.timeline, shiftLeft !== 0 ? {marginLeft: shiftLeft} : null]}>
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

const OFFSET_STEPS = [
  {id: 'later', label: 'Later −25', hint: 'Delay lyrics by 25 milliseconds', delta: -25},
  {id: 'reset', label: 'Reset', hint: 'Reset lyrics sync offset to zero', delta: 0},
  {id: 'earlier', label: 'Earlier +25', hint: 'Advance lyrics by 25 milliseconds', delta: 25},
] as const;

function LyricsSyncOffsetControl({onAdjust}: {onAdjust: () => void}) {
  const theme = useTheme();
  const offset = useSettingsStore(s => s.lyricsSyncOffsetMs);
  return (
    <View style={[styles.offsetPanel, {borderTopColor: theme.cardBorder}]}>
      <View style={styles.pickerHeader}>
        <Text style={[styles.styleSizeLabel, {color: theme.textPrimary}]}>Lyrics Sync Offset</Text>
        <Text
          testID="home-lyrics-offset-value"
          accessibilityLiveRegion="polite"
          style={[styles.offsetValue, {color: theme.accent}]}>
          {`${offset > 0 ? '+' : ''}${offset} ms`}
        </Text>
      </View>
      <View style={styles.offsetActions}>
        {OFFSET_STEPS.map(({id, label, hint, delta}) => (
          <Pressable
            key={id}
            testID={`home-lyrics-offset-${id}`}
            accessibilityRole="button"
            accessibilityLabel={hint}
            onPress={() => {
              onAdjust();
              const settings = useSettingsStore.getState();
              settings.updateSettings({lyricsSyncOffsetMs: delta ? settings.lyricsSyncOffsetMs + delta : 0});
            }}
            style={({pressed}) => [
              styles.offsetBtn,
              {
                flex: delta ? 1.35 : 1,
                backgroundColor: pressed ? theme.accent : theme.surfaceElevated,
                borderColor: theme.cardBorder,
              },
            ]}>
            {({pressed}) => (
              <Text style={[styles.styleSizeLabel, {color: pressed ? theme.onAccent : theme.textPrimary}]}>
                {label}
              </Text>
            )}
          </Pressable>
        ))}
      </View>
      <Text style={[styles.offsetHelp, {color: theme.textSecondary}]}>
        All songs · If lyrics appear too soon, tap Later.
      </Text>
    </View>
  );
}

export const HomeLyricsScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  // Immersive mode can use more space than Android's window metrics report.
  const windowSize = useWindowDimensions();
  const windowIsLandscape = windowSize.width > windowSize.height;
  const prevWindowLandscapeRef = useRef(windowIsLandscape);
  const [viewport, setViewport] = useState<{width: number; height: number} | null>(null);
  const windowFlipped = prevWindowLandscapeRef.current !== windowIsLandscape;
  // Drop stale pre-rotation onLayout bounds immediately when window metrics flip orientation.
  const activeViewport =
    viewport && (!windowFlipped || (viewport.width > viewport.height) === windowIsLandscape)
      ? viewport
      : null;
  const {width, height} = activeViewport ?? windowSize;
  const isLandscape = width > height;
  const widePicker = isLandscape && width - insets.left - insets.right >= 640;

  useEffect(() => {
    if (prevWindowLandscapeRef.current !== windowIsLandscape) {
      prevWindowLandscapeRef.current = windowIsLandscape;
      setViewport(prev =>
        prev && (prev.width > prev.height) !== windowIsLandscape ? null : prev,
      );
    }
  }, [windowIsLandscape]);

  const [camera, setCamera] = useState<PlayerCutout | null>(null);
  const [headerGap, setHeaderGap] = useState<{x: number; width: number} | null>(null);

  useEffect(() => {
    if (!activeViewport) return;
    let current = true;
    getPlayerCutout()
      .then(bounds => {
        if (current && bounds) setCamera(bounds);
      })
      .catch(() => {}); // Keep the full safe inset if precise bounds are unavailable.
    return () => {
      current = false;
    };
  }, [activeViewport, insets.top, insets.left, insets.right]);

  const edges = playerEdges(width, height, insets, camera, headerGap);

  const session = useMusicStore(s => s.session);
  const showOutput = useSettingsStore(s => s.showAudioOutputIndicator);
  const sendAction = useMusicStore(s => s.sendAction);
  const document = useLyricsStore(s => s.document);
  const documentsByLanguage = useLyricsStore(s => s.documentsByLanguage);
  const activeLanguage = useLyricsStore(s => s.activeLanguage);
  const switchActiveLanguage = useLyricsStore(s => s.switchActiveLanguage);
  const isLoading = useLyricsStore(s => s.isLoading);
  const error = useLyricsStore(s => s.error);
  const lyricsStyle = useSettingsStore(s => s.lyricsStyle);
  const updateLyricsStyle = useSettingsStore(s => s.updateLyricsStyle);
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
  const [appIconFailed, setAppIconFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(!homeControlsAutoHide);
  const [stylesOpen, setStylesOpen] = useState(false);
  const [bgStudioOpen, setBgStudioOpen] = useState(false);
  const [expandedPane, setExpandedPane] = useState<ExpandedPane>('split');
  const [shadowHeight, setShadowHeight] = useState(96);

  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bgStudioOpenRef = useRef(false);
  bgStudioOpenRef.current = bgStudioOpen;

  // Pure GPU transform + opacity transition shared across mode switches (never resizes containers).
  const paneOpacity = useSharedValue(1);
  const paneShiftX = useSharedValue(0);
  const paneShiftY = useSharedValue(0);

  useEffect(() => {
    setArtLoadFailed(false);
  }, [session?.artworkUri]);

  useEffect(() => {
    setAppIconFailed(false);
  }, [session?.packageName, session?.appIconUri]);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (!homeControlsAutoHide || bgStudioOpenRef.current) return;
    hideTimerRef.current = setTimeout(() => {
      if (!bgStudioOpenRef.current) {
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
    if (bgStudioOpen) {
      clearHideTimer();
    } else if (controlsVisible) {
      scheduleHide();
    }
  }, [bgStudioOpen, controlsVisible, expandedPane, clearHideTimer, scheduleHide]);

  useEffect(() => {
    return () => {
      clearHideTimer();
    };
  }, [clearHideTimer]);

  const runGpuTransition = useCallback(
    (startX: number, startY: number) => {
      const timingCfg = {
        duration: TRANSITION_DURATION_MS,
        ...(TRANSITION_EASING ? {easing: TRANSITION_EASING} : {}),
      };
      paneOpacity.value = 0.72;
      paneShiftX.value = startX;
      paneShiftY.value = startY;
      paneOpacity.value = withTiming(1, timingCfg);
      paneShiftX.value = withTiming(0, timingCfg);
      paneShiftY.value = withTiming(0, timingCfg);
    },
    [paneOpacity, paneShiftX, paneShiftY],
  );

  const expandLyricsPane = useCallback(() => {
    clearHideTimer();
    setStylesOpen(false);
    setBgStudioOpen(false);
    setControlsVisible(false);
    setExpandedPane('lyrics');
    runGpuTransition(isLandscape ? 16 : 0, isLandscape ? 0 : 16);
  }, [clearHideTimer, isLandscape, runGpuTransition]);

  const openRequestedLyrics = useRef(expandLyricsPane);
  openRequestedLyrics.current = expandLyricsPane;
  useEffect(() => onOpenExpandedLyrics(() => {
    if (!navigation.isFocused()) navigation.navigate('HomeLyrics');
    openRequestedLyrics.current();
  }), [navigation]);

  const expandPlayerPane = useCallback(() => {
    setStylesOpen(false);
    setBgStudioOpen(false);
    setExpandedPane('player');
    runGpuTransition(isLandscape ? -16 : 0, isLandscape ? 0 : -16);
  }, [isLandscape, runGpuTransition]);

  const collapseToSplit = useCallback(() => {
    const prev = expandedPane;
    if (prev === 'split') return;
    setStylesOpen(false);
    setBgStudioOpen(false);
    setExpandedPane('split');
    revealControls();
    if (prev === 'lyrics') {
      runGpuTransition(isLandscape ? -14 : 0, isLandscape ? 0 : -14);
    } else {
      runGpuTransition(isLandscape ? 14 : 0, isLandscape ? 0 : 14);
    }
  }, [expandedPane, isLandscape, revealControls, runGpuTransition]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigation.isFocused?.() === false) return false;
      if (bgStudioOpen) {
        setBgStudioOpen(false);
        return true;
      }
      if (stylesOpen) {
        setStylesOpen(false);
        return true;
      }
      if (expandedPane !== 'split') {
        collapseToSplit();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [bgStudioOpen, stylesOpen, expandedPane, collapseToSplit, navigation]);

  const stageTransitionStyle = useAnimatedStyle(() => ({
    opacity: paneOpacity.value,
    transform: [{translateX: paneShiftX.value}, {translateY: paneShiftY.value}],
  }));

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
  const availableLanguages = useMemo(() => {
    const keys = Object.keys(documentsByLanguage);
    if (keys.length > 0) return keys;
    if (document) return [getEffectiveDocumentLanguage(document)];
    return [];
  }, [documentsByLanguage, document]);
  const currentLanguageCode =
    activeLanguage ?? (document ? getEffectiveDocumentLanguage(document) : null);
  const shortLangLabel = currentLanguageCode
    ? currentLanguageCode.slice(0, 2).toUpperCase()
    : '';
  const canSwitchLanguage = availableLanguages.length > 1;
  const activeLyricsFontId = normalizeLyricsFontFamily(
    isCanvasPresentation(presentation) ? appFont.fontFamily : lyricsStyle.fontFamily,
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
  const shadowHex = isSolidThemeBg ? normalizeHexColor(theme.background, '#06080A') : '#06080A';

  const taller = isLandscape && height - insets.top - insets.bottom > 422;
  const size = taller
    ? Math.max(100, Math.min(height - insets.top - insets.bottom - 263, width * 0.34 - 36, 335))
    : isLandscape
      ? Math.max(64, Math.min(132, height - insets.top - insets.bottom - 209, width * 0.16))
      : Math.min(110, Math.max(65, width * 0.24));
  const usableWidth = width - insets.left - insets.right;
  const playerWidth = Math.min(usableWidth * 0.52, Math.max(286, usableWidth * 0.385));

  const type = {fontFamily: theme.appFontFamily, color: fg};
  const outputDeviceLabel =
    audioOutput.deviceName || audioOutput.connectionType || 'Speaker';

  const openSearch = () => navigation.navigate('LyricsSearch');

  const handleCycleLanguage = () => {
    revealControls();
    if (!canSwitchLanguage || !currentLanguageCode) return;
    const idx = availableLanguages.indexOf(currentLanguageCode);
    const nextLang = availableLanguages[(idx + 1) % availableLanguages.length]!;
    switchActiveLanguage(nextLang);
  };

  const renderLanguageBadgeBox = (boxPx = 36) => {
    if (!document || !shortLangLabel) return null;
    return (
      <Pressable
        testID="home-lyrics-language-pill"
        accessibilityRole="button"
        accessibilityLabel={`Lyrics language ${shortLangLabel}${
          canSwitchLanguage ? '. Tap to switch language' : ''
        }`}
        onPress={handleCycleLanguage}
        style={({pressed}) => [
          styles.controlBox,
          {
            minWidth: boxPx,
            height: boxPx,
            paddingHorizontal: 8,
            backgroundColor: controlBackground,
            borderColor: canSwitchLanguage ? accent : rule,
            opacity: pressed ? 0.65 : 1,
          },
        ]}>
        <Text
          testID="home-lyrics-language-code"
          style={[styles.languageCodeText, {color: canSwitchLanguage ? accent : fg}]}>
          {shortLangLabel}
        </Text>
      </Pressable>
    );
  };

  const compactTransport = isLandscape && playerWidth < 340;
  const toolBoxSize = compactTransport ? 28 : 34;
  const toolGap = compactTransport ? 4 : 6;
  const transportActionWidth = compactTransport ? 30 : 40;
  const transportPlaySize = compactTransport ? 44 : 50;
  const transportCenterGap = compactTransport ? 12 : 18;
  // In landscape, align logo, artwork hero, progress bar, and bottom buttons onto one left vertical line.
  const landscapeLeftAlignShift = isLandscape ? 16 - edges.left : 0;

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

  const squareIconBoxStyle = (active: boolean, boxPx = toolBoxSize) => ({
    width: boxPx,
    height: boxPx,
    borderRadius: 0,
    borderWidth: 1,
    borderColor: accent,
    backgroundColor: active ? accent : hexWithAlpha(accent, 0.14),
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  });

  const renderLeftBoxes = (boxPx = toolBoxSize, gapPx = toolGap) => (
    <View testID="home-sync-details-box" style={[styles.toolPairRow, {gap: gapPx}]}>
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
          style={[
            styles.syncBadgeBox,
            {
              width: boxPx,
              height: boxPx,
              backgroundColor: syncStatusColor,
            },
          ]}>
          <Text testID="home-sync-letter" style={styles.syncBadgeLetter}>
            {syncLetter}
          </Text>
        </View>
      </Pressable>

      <Pressable
        testID="home-lyrics-details-icon"
        accessibilityRole="button"
        accessibilityLabel="Lyrics details"
        onPress={() => navigation.navigate('LyricsDetails')}
        style={({pressed}) => [
          squareIconBoxStyle(false, boxPx),
          {opacity: pressed ? 0.65 : 1},
        ]}>
        <InfoIcon size={Math.round(boxPx * 0.52)} color={accent} />
      </Pressable>
    </View>
  );

  const renderRightBoxes = (boxPx = toolBoxSize, gapPx = toolGap) => (
    <View testID="home-style-bg-box" style={[styles.toolPairRow, {gap: gapPx}]}>
      <Pressable
        testID="home-lyrics-style-btn"
        accessibilityRole="button"
        accessibilityLabel="Change lyrics style"
        accessibilityState={{expanded: stylesOpen}}
        onPress={() => {
          setBgStudioOpen(false);
          setStylesOpen(open => {
            const next = !open;
            if (next) revealControls();
            return next;
          });
        }}
        style={({pressed}) => [
          squareIconBoxStyle(stylesOpen, boxPx),
          {opacity: pressed ? 0.65 : 1},
        ]}>
        <LyricsStyleIcon
          size={Math.round(boxPx * 0.52)}
          color={stylesOpen ? ink : accent}
        />
      </Pressable>

      <Pressable
        testID="home-lyrics-studio-btn"
        accessibilityRole="button"
        accessibilityLabel="Lyrics background and size"
        accessibilityState={{expanded: bgStudioOpen}}
        onPress={() => {
          setStylesOpen(false);
          setBgStudioOpen(open => !open);
        }}
        style={({pressed}) => [
          squareIconBoxStyle(bgStudioOpen, boxPx),
          {opacity: pressed ? 0.65 : 1},
        ]}>
        <PaletteIcon
          size={Math.round(boxPx * 0.54)}
          color={bgStudioOpen ? ink : accent}
        />
      </Pressable>
    </View>
  );

  const renderTransportCenter = (
    prefix: 'home-player' | 'home-expanded',
    opts?: {
      actionWidth?: number;
      playSize?: number;
      gapPx?: number;
      iconSize?: number;
      playIconSize?: number;
      onActionPress?: () => void;
    },
  ) => {
    const actionWidth = opts?.actionWidth ?? transportActionWidth;
    const playSize = opts?.playSize ?? transportPlaySize;
    const gapPx = opts?.gapPx ?? transportCenterGap;
    const iconSize = opts?.iconSize ?? (compactTransport ? 19 : 21);
    const playIconSize = opts?.playIconSize ?? (compactTransport ? 20 : 23);
    const dispatch = (action: 'previous' | 'play' | 'pause' | 'next') => {
      opts?.onActionPress?.();
      sendAction(action);
    };
    return (
      <View style={[styles.transportCenter, {gap: gapPx}]}>
        {button(
          'Previous track',
          () => dispatch('previous'),
          <PreviousTrackIcon size={iconSize} color={fg} />,
          `${prefix}-prev-btn`,
          !session?.canSkipPrevious,
          {width: actionWidth},
        )}
        <Pressable
          testID={`${prefix}-playpause-btn`}
          accessibilityRole="button"
          accessibilityLabel={session?.isPlaying ? 'Pause' : 'Play'}
          disabled={!session}
          onPress={() => dispatch(session?.isPlaying ? 'pause' : 'play')}
          style={({pressed}) => [
            styles.play,
            {
              width: playSize,
              height: playSize,
              backgroundColor: accent,
              opacity: !session ? 0.4 : pressed ? 0.8 : 1,
            },
          ]}>
          {session?.isPlaying ? (
            <PauseBarsIcon size={playIconSize + 1} color={ink} />
          ) : (
            <PlayTriangleIcon size={playIconSize} color={ink} />
          )}
        </Pressable>
        {button(
          'Next track',
          () => dispatch('next'),
          <NextTrackIcon size={iconSize} color={fg} />,
          `${prefix}-next-btn`,
          !session?.canSkipNext,
          {width: actionWidth},
        )}
      </View>
    );
  };

  const renderSourceOutputBoxes = (compactSpacing = false) => {
    if (!session || preview) return null;
    return (
      <View
        testID="home-player-meta-boxes"
        style={[styles.metaBoxRow, {gap: compactSpacing ? 5 : 6}]}>
        <Pressable
          testID="home-player-source-box"
          accessibilityRole="button"
          accessibilityLabel={`Open ${session.displayAppName} now playing`}
          onPress={() => {
            LyrqNative.openMusicSourceApp(session.packageName);
          }}
          style={({pressed}) => [
            styles.metaBox,
            {
              borderColor: rule,
              backgroundColor: hexWithAlpha(fg, 0.06),
              opacity: pressed ? 0.65 : 1,
            },
          ]}>
          {session.appIconUri && !appIconFailed ? (
            <Image
              testID="home-player-source-app-icon-img"
              source={{uri: session.appIconUri}}
              style={styles.metaBoxAppImage}
              resizeMode="contain"
              onError={() => setAppIconFailed(true)}
            />
          ) : (
            <SourceAppBadgeIcon
              packageName={session.packageName}
              appName={session.displayAppName}
              size={13}
              color={session.brandColor || accent}
            />
          )}
          <Text
            testID="home-player-source-name"
            numberOfLines={1}
            style={[styles.metaBoxLabel, {color: fg}]}>
            {session.displayAppName}
          </Text>
        </Pressable>

        {showOutput ? (
          <View
            testID="home-player-output-box"
            style={[
              styles.metaBox,
              {
                borderColor: rule,
                backgroundColor: hexWithAlpha(fg, 0.06),
              },
            ]}>
            <AudioOutputCategoryIcon
              category={audioOutput.category}
              connectionType={audioOutput.connectionType}
              size={13}
              color={audioOutput.isExternal ? accent : muted}
            />
            <Text
              testID="home-player-output-name"
              numberOfLines={1}
              style={[styles.metaBoxLabel, {color: fg}]}>
              {outputDeviceLabel}
            </Text>
          </View>
        ) : null}
      </View>
    );
  };

  const idle = !session && !document && !isLoading;

  const availableDetailH = Math.max(200, height - insets.top - insets.bottom - 72);
  const availableDetailW = Math.max(260, width - insets.left - insets.right - 32);
  const detailArtworkSize = isLandscape
    ? Math.round(Math.max(132, Math.min(availableDetailH * 0.62, availableDetailW * 0.34, 280)))
    : Math.round(Math.max(150, Math.min(availableDetailW * 0.62, availableDetailH * 0.34, 260)));

  const detailMetaContent = (
    <View style={styles.expandedDetailBody}>
      <Text style={[styles.detailTitle, type]} numberOfLines={2}>
        {session?.title || document?.title || 'Play music in Spotify or Apple Music'}
      </Text>
      <Text style={[styles.detailArtist, {color: muted}]} numberOfLines={2}>
        {session
          ? [session.artist, session.album].filter(Boolean).join(' · ')
          : document?.artist || 'Waiting for MediaSession…'}
      </Text>

      {renderSourceOutputBoxes(false)}
      <Timeline color={accent} ink={fg} />

      <PlaybackControls session={session} onAction={a => sendAction(a)} />

      <View style={styles.detailToolsRow}>
        {renderLeftBoxes(36, 8)}
        {renderRightBoxes(36, 8)}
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

  const lyricsBodyContent = idle ? (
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
      presentation={presentation}
      displayMode={document?.syncLevel === 'plain' ? 'line' : displayMode}
      isLoading={isLoading && !document}
      error={error}
      compact={expandedPane === 'lyrics' ? false : !isLandscape || height < 450}
    />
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

      <Animated.View style={[styles.stageWrap, stageTransitionStyle]}>
        {expandedPane === 'player' ? (
          <View
            testID="home-expanded-player-details"
            style={[
              styles.space,
              {
                paddingTop: edges.top,
                paddingLeft: edges.left,
                paddingRight: edges.right,
                paddingBottom: edges.bottom,
              },
            ]}>
            <View style={[styles.expandedTopBar, {marginLeft: edges.controlsMargin}]}>
              {!isLandscape ? (
                <Pressable
                  testID="home-player-collapse-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Back to split player and lyrics"
                  hitSlop={10}
                  onPress={collapseToSplit}
                  style={[
                    styles.collapseIconBox,
                    {backgroundColor: controlBackground, borderColor: rule},
                  ]}>
                  <ArrowUpIcon size={19} color={fg} />
                </Pressable>
              ) : (
                <View style={styles.space} />
              )}

              <View style={styles.row}>
                {button('Find lyrics', openSearch, <SearchIcon color={fg} size={19} />)}
                {button(
                  'Settings',
                  () => navigation.navigate('SettingsHub'),
                  <SettingsIcon color={fg} size={19} />,
                )}
                {isLandscape ? (
                  <Pressable
                    testID="home-player-collapse-btn"
                    accessibilityRole="button"
                    accessibilityLabel="Back to split player and lyrics"
                    hitSlop={10}
                    onPress={collapseToSplit}
                    style={[
                      styles.collapseIconBox,
                      {backgroundColor: controlBackground, borderColor: rule, marginLeft: 6},
                    ]}>
                    <ArrowLeftIcon size={19} color={fg} />
                  </Pressable>
                ) : null}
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
        ) : expandedPane === 'lyrics' ? (
          <View
            testID="home-lyrics-tap-area"
            style={[
              styles.space,
              {
                paddingTop: isLandscape ? edges.top : insets.top,
                paddingLeft: isLandscape ? edges.left : insets.left,
                paddingRight: isLandscape ? edges.right : insets.right,
                paddingBottom: insets.bottom,
              },
            ]}>
            {lyricsBodyContent}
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

            <FadeControlsOverlay
              overlayTestID="home-expanded-lyrics-overlay"
              visible={controlsVisible}
              onLayout={e => {
                const h = Math.round(e.nativeEvent.layout.height);
                if (h > 0 && h !== shadowHeight) setShadowHeight(h);
              }}
              style={[
                styles.expandedLyricsOverlay,
                {
                  paddingTop: isLandscape ? Math.max(8, insets.top) : Math.max(10, insets.top + 6),
                  paddingLeft: isLandscape ? Math.max(12, edges.left) : Math.max(12, insets.left),
                  paddingRight: isLandscape ? Math.max(12, edges.right) : Math.max(12, insets.right),
                },
              ]}>
              <View pointerEvents="none" style={styles.shadowGradientWrap}>
                <Svg key={`shadow-${width}-${shadowHeight}-${shadowHex}`} width={width} height={shadowHeight}>
                  <Defs>
                    <LinearGradient id="expandedLyricsTopShadow" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={shadowHex} stopOpacity="0.88" />
                      <Stop offset="0.58" stopColor={shadowHex} stopOpacity="0.46" />
                      <Stop offset="1" stopColor={shadowHex} stopOpacity="0" />
                    </LinearGradient>
                  </Defs>
                  <Rect
                    x="0"
                    y="0"
                    width={width}
                    height={shadowHeight}
                    fill="url(#expandedLyricsTopShadow)"
                  />
                </Svg>
              </View>

              {(() => {
                const expandedBoxSize = isLandscape || width < 390 ? 32 : 34;
                const expandedBoxGap = 5;
                return (
                  <View
                    style={[
                      styles.expandedLyricsHeader,
                      {justifyContent: 'space-between'},
                    ]}>
                    <Pressable
                      testID="home-lyrics-collapse-btn"
                      accessibilityRole="button"
                      accessibilityLabel="Back to split view"
                      hitSlop={10}
                      onPress={collapseToSplit}
                      style={[
                        styles.expandedIconBtn,
                        {
                          width: expandedBoxSize,
                          height: expandedBoxSize,
                          borderColor: rule,
                          backgroundColor: controlBackground,
                        },
                      ]}>
                      {isLandscape ? (
                        <ArrowRightIcon size={18} color={fg} />
                      ) : (
                        <ArrowDownIcon size={18} color={fg} />
                      )}
                    </Pressable>

                    <View style={[styles.expandedActions, {gap: expandedBoxGap}]}>
                      <Pressable
                        testID="home-expanded-playpause-btn"
                        accessibilityRole="button"
                        accessibilityLabel={session?.isPlaying ? 'Pause' : 'Play'}
                        disabled={!session}
                        onPress={() => {
                          revealControls();
                          sendAction(session?.isPlaying ? 'pause' : 'play');
                        }}
                        style={({pressed}) => [
                          styles.play,
                          {
                            width: expandedBoxSize,
                            height: expandedBoxSize,
                            backgroundColor: accent,
                            opacity: !session ? 0.4 : pressed ? 0.8 : 1,
                          },
                        ]}>
                        {session?.isPlaying ? (
                          <PauseBarsIcon size={Math.round(expandedBoxSize * 0.54)} color={ink} />
                        ) : (
                          <PlayTriangleIcon size={Math.round(expandedBoxSize * 0.5)} color={ink} />
                        )}
                      </Pressable>
                      {renderLeftBoxes(expandedBoxSize, expandedBoxGap)}
                      {renderLanguageBadgeBox(expandedBoxSize)}
                      <Pressable
                        testID="home-expanded-lyrics-search-btn"
                        accessibilityRole="button"
                        accessibilityLabel="Search lyrics"
                        hitSlop={6}
                        onPress={() => {
                          revealControls();
                          navigation.navigate('LyricsSearch');
                        }}
                        style={({pressed}) => [
                          squareIconBoxStyle(false, expandedBoxSize),
                          {opacity: pressed ? 0.65 : 1},
                        ]}>
                        <SearchIcon size={Math.round(expandedBoxSize * 0.52)} color={accent} />
                      </Pressable>
                      {renderRightBoxes(expandedBoxSize, expandedBoxGap)}
                    </View>
                  </View>
                );
              })()}
            </FadeControlsOverlay>
          </View>
        ) : (
          <View style={[styles.space, {flexDirection: isLandscape ? 'row' : 'column'}]}>
            <View
              testID="home-player-card"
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
              ]}>
              <View
                style={[
                  styles.row,
                  {
                    height: edges.headerHeight,
                    marginLeft: isLandscape ? landscapeLeftAlignShift : edges.headerMargin,
                  },
                ]}>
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

              <View
                style={[
                  styles.hero,
                  taller && styles.tallHero,
                  {marginLeft: landscapeLeftAlignShift},
                ]}>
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
                  {renderSourceOutputBoxes(compactTransport)}
                </View>
              </View>
              {session && <Timeline color={accent} ink={fg} shiftLeft={landscapeLeftAlignShift} />}
              {idle ? (
                <View
                  style={[
                    styles.idleActions,
                    {marginLeft: isLandscape ? landscapeLeftAlignShift : edges.controlsMargin},
                  ]}>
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
                  style={[
                    styles.transport,
                    {marginLeft: isLandscape ? landscapeLeftAlignShift : edges.controlsMargin},
                  ]}>
                  {renderLeftBoxes()}
                  {renderTransportCenter('home-player')}
                  {renderRightBoxes()}
                </View>
              )}
            </View>

            <View
              testID="home-lyrics-tap-area"
              style={[
                styles.space,
                {
                  marginTop: isLandscape ? insets.top : 0,
                  marginLeft: isLandscape ? 0 : insets.left,
                  marginRight: insets.right,
                  marginBottom: insets.bottom,
                },
              ]}>
              {lyricsBodyContent}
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

              <FadeControlsOverlay
                overlayTestID="home-lyrics-controls-overlay"
                visible={controlsVisible}
                style={styles.controlsOverlay}>
                {(() => {
                  const previewEndBtn = preview ? (
                    <Pressable
                      onPress={stopPreview}
                      style={[
                        styles.controlBox,
                        styles.previewEndBox,
                        {
                          backgroundColor: controlBackground,
                          borderColor: rule,
                        },
                      ]}>
                      <Text style={[styles.mode, {color: fg}]}>END PREVIEW</Text>
                    </Pressable>
                  ) : null;
                  const fullscreenExpandBtn = (
                    <Pressable
                      testID="home-lyrics-fullscreen-btn"
                      accessibilityRole="button"
                      accessibilityLabel="Full screen lyrics"
                      onPress={expandLyricsPane}
                      style={({pressed}) => [
                        styles.controlBox,
                        styles.expandIconBox,
                        {
                          backgroundColor: controlBackground,
                          borderColor: rule,
                          opacity: pressed ? 0.65 : 1,
                        },
                      ]}>
                      {isLandscape ? (
                        <ArrowLeftIcon size={18} color={fg} />
                      ) : (
                        <ArrowUpIcon size={18} color={fg} />
                      )}
                    </Pressable>
                  );
                  const langPill = renderLanguageBadgeBox(38);
                  return (
                    <View testID="home-lyrics-control-bar" style={[styles.row, styles.controlBar]}>
                      {isLandscape ? (
                        fullscreenExpandBtn
                      ) : (
                        <View style={[styles.row, {gap: 8}]}>
                          {langPill}
                          {previewEndBtn}
                        </View>
                      )}
                      {isLandscape ? (
                        <View style={[styles.row, {gap: 8}]}>
                          {previewEndBtn}
                          {langPill}
                        </View>
                      ) : (
                        fullscreenExpandBtn
                      )}
                    </View>
                  );
                })()}
              </FadeControlsOverlay>
            </View>
          </View>
        )}
      </Animated.View>

      {stylesOpen ? (
        <View style={styles.popupOverlay} pointerEvents="box-none">
          <Pressable
            testID="home-lyrics-style-backdrop"
            style={styles.popupBackdrop}
            onPress={() => setStylesOpen(false)}
          />
          <View
            style={[
              styles.popupSheet,
              {
                paddingTop: Math.max(10, insets.top + 6),
                paddingLeft: Math.max(12, insets.left + 8),
                paddingRight: Math.max(12, insets.right + 8),
                paddingBottom: Math.max(18, insets.bottom + 10),
              },
            ]}
            pointerEvents="box-none">
            <View
              testID="home-lyrics-style-picker"
              style={[
                styles.picker,
                widePicker && styles.pickerWide,
                {backgroundColor: theme.surface, borderColor: theme.cardBorder},
              ]}>
              <View style={styles.pickerHeader}>
                <Text style={[styles.pickerHeading, {color: theme.textMuted}]}>
                  LYRICS PRESENTATION STYLE
                </Text>
                <Pressable
                  testID="home-lyrics-style-close"
                  accessibilityRole="button"
                  accessibilityLabel="Close presentation style picker"
                  hitSlop={10}
                  onPress={() => setStylesOpen(false)}
                  style={[styles.pickerCloseBtn, {borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.textSecondary, fontSize: 12, fontWeight: '800'}}>
                    ✕
                  </Text>
                </Pressable>
              </View>
              <ScrollView
                style={styles.pickerScroll}
                onScrollBeginDrag={clearHideTimer}
                onScrollEndDrag={revealControls}
                contentContainerStyle={[styles.pickerBody, widePicker && styles.pickerColumns]}>
                <View style={[styles.pickerGrid, widePicker && styles.pickerColumn]}>
                  {LYRICS_PRESENTATIONS.map(id => {
                    const active = id === presentation;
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
                          {
                            backgroundColor: active ? theme.accent : theme.background,
                            borderColor: active ? theme.accent : theme.cardBorder,
                          },
                        ]}>
                        <Text
                          numberOfLines={2}
                          style={[styles.mode, {textAlign: 'center', color: active ? theme.onAccent : theme.textPrimary}]}>
                          {getFullScreenStyleLabel(id)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={[styles.pickerBody, widePicker && styles.pickerColumn]}>
                  <View style={[styles.styleSizeRow, {borderTopColor: theme.cardBorder}]}>
                    <View>
                      <Text style={[styles.styleSizeLabel, {color: theme.textPrimary}]}>
                        Lyrics Text Size
                      </Text>
                      <Text
                        testID="home-lyrics-style-fontsize-value"
                        style={[styles.styleSizeValue, {color: theme.accent}]}>
                        {lyricsStyle.fontSize}px
                      </Text>
                    </View>
                    <View style={[styles.row, {gap: 8}]}>
                      <Pressable
                        testID="home-lyrics-style-fontsize-dec"
                        accessibilityRole="button"
                        accessibilityLabel="Decrease lyrics text size"
                        onPress={() => {
                          revealControls();
                          updateLyricsStyle({fontSize: Math.max(18, lyricsStyle.fontSize - 2)});
                        }}
                        style={[
                          styles.styleStepBtn,
                          {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
                        ]}>
                        <Text style={[styles.styleStepBtnText, {color: theme.textPrimary}]}>-</Text>
                      </Pressable>
                      <Pressable
                        testID="home-lyrics-style-fontsize-inc"
                        accessibilityRole="button"
                        accessibilityLabel="Increase lyrics text size"
                        onPress={() => {
                          revealControls();
                          updateLyricsStyle({fontSize: Math.min(46, lyricsStyle.fontSize + 2)});
                        }}
                        style={[
                          styles.styleStepBtn,
                          {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
                        ]}>
                        <Text style={[styles.styleStepBtnText, {color: theme.textPrimary}]}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                  <LyricsSyncOffsetControl onAdjust={revealControls} />
                </View>
              </ScrollView>
            </View>
          </View>
        </View>
      ) : null}

      {bgStudioOpen ? (
        <View style={styles.popupOverlay} pointerEvents="box-none">
          <Pressable
            testID="home-bg-studio-backdrop"
            style={styles.popupBackdrop}
            onPress={() => setBgStudioOpen(false)}
          />
          <View
            style={[
              styles.popupSheet,
              {
                paddingLeft: Math.max(12, insets.left + 8),
                paddingRight: Math.max(12, insets.right + 8),
                paddingBottom: Math.max(18, insets.bottom + 10),
              },
            ]}
            pointerEvents="box-none">
            <View style={styles.popupInner}>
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
  stageWrap: {flex: 1, width: '100%', height: '100%'},
  landscapePlayer: {justifyContent: 'space-between'},
  row: {alignItems: 'center', flexDirection: 'row'},
  space: {flex: 1},
  brand: {marginLeft: 8, fontSize: 18, letterSpacing: -0.9},
  action: {width: 40, height: 44, alignItems: 'center', justifyContent: 'center'},
  hero: {flexDirection: 'row', alignItems: 'center', paddingVertical: 7},
  tallHero: {flexDirection: 'column', alignItems: 'flex-start'},
  shadow: {position: 'absolute', width: '100%', height: '100%', top: 5, left: 5},
  meta: {flex: 1, paddingLeft: 17},
  songTitle: {letterSpacing: -0.8, includeFontPadding: false},
  artist: {fontWeight: '800', fontSize: 12, marginTop: 3},
  metaBoxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    marginTop: 7,
  },
  metaBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderWidth: 1,
    borderRadius: 0,
    flexShrink: 1,
    maxWidth: '58%',
    minWidth: 0,
  },
  metaBoxAppImage: {
    width: 14,
    height: 14,
    borderRadius: 0,
  },
  metaBoxLabel: {
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
    includeFontPadding: false,
  },
  times: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 5},
  timeline: {paddingTop: 12, paddingBottom: 6},
  clock: {opacity: 0.68, fontSize: 10, fontVariant: ['tabular-nums']},
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  transportCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolPairRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  syncBadgeBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncBadgeBox: {
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncBadgeLetter: {
    color: '#08100A',
    fontSize: 13,
    fontWeight: '900',
    includeFontPadding: false,
  },
  mode: {fontSize: 10, fontWeight: '800', letterSpacing: 0.3},
  label: {fontSize: 10, fontWeight: '900', letterSpacing: 1.4},
  play: {alignItems: 'center', justifyContent: 'center', borderRadius: 0},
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
    borderRadius: 0,
  },
  controlsOverlay: {position: 'absolute', top: 0, left: 0, right: 0, zIndex: 6},
  controlBar: {justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 8},
  controlBox: {
    borderWidth: 1,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandIconBox: {
    width: 38,
    height: 38,
  },
  previewEndBox: {
    paddingHorizontal: 10,
    height: 38,
  },
  languageCodeText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
    includeFontPadding: false,
  },
  styleSizeRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 9,
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  styleSizeLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  styleSizeValue: {
    fontSize: 11,
    fontWeight: '800',
    marginTop: 1,
  },
  styleStepBtn: {
    borderWidth: 1,
    borderRadius: 0,
    minWidth: 38,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  styleStepBtnText: {
    fontSize: 16,
    fontWeight: '900',
  },
  offsetPanel: {borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 9, gap: 7},
  offsetValue: {fontVariant: ['tabular-nums'], fontSize: 13, fontWeight: '800'},
  offsetActions: {flexDirection: 'row', gap: 6},
  offsetBtn: {minHeight: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1},
  offsetHelp: {fontSize: 11, lineHeight: 16, fontWeight: '600'},
  pickerScroll: {flexGrow: 0},
  pickerBody: {gap: 8},
  pickerWide: {maxWidth: 760},
  pickerColumns: {flexDirection: 'row', alignItems: 'center', gap: 16},
  pickerColumn: {flex: 1},
  picker: {
    maxHeight: '100%',
    width: '100%',
    maxWidth: 420,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderRadius: 0,
    elevation: 12,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pickerHeading: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  pickerCloseBtn: {
    width: 24,
    height: 24,
    borderWidth: 1,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  option: {
    width: '31%',
    minWidth: 69,
    flexGrow: 1,
    height: 42,
    borderWidth: 1,
    borderRadius: 0,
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
  collapseIconBox: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 0,
  },
  expandedLandscapeBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 20,
    minHeight: 0,
    minWidth: 0,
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
    marginVertical: 4,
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
    paddingBottom: 28,
  },
  shadowGradientWrap: {
    ...StyleSheet.absoluteFillObject,
  },
  expandedLyricsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  expandedIconBtn: {
    width: 34,
    height: 34,
    borderWidth: 1,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  popupOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 30,
  },
  popupBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.36)',
  },
  popupSheet: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  popupInner: {
    width: '100%',
    maxWidth: 420,
  },
});
