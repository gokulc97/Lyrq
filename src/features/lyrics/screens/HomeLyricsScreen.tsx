import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Image, Pressable, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import Animated, {useAnimatedStyle, withTiming} from 'react-native-reanimated';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {PREVIEW_ID, useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {
  ExpandIcon,
  FontIcon,
  InfoIcon,
  NextTrackIcon,
  PauseBarsIcon,
  PlayTriangleIcon,
  PreviousTrackIcon,
  PlaylistIcon,
  SearchIcon,
  SettingsIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {getPlayerCutout, PlayerCutout} from '@/native/android/LyrqNative';
import {playerEdges} from '../components/playerEdges';
import {computeContrastRatio, hexWithAlpha} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {LyrqMark, SignalSleeve} from '@/core/components/LyrqMark';
import {formatDurationMs} from '@/core/utils/formatTime';
import {SynchronizedLyricsView} from '@/features/lyrics/components/SynchronizedLyricsView';
import {
  getAllFontOptions,
  normalizeLyricsFontFamily,
  resolveLyricsFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {resolveLyricsHierarchyForDisplay} from '@/features/lyrics/synchronization/lyricsHierarchyResolver';
import {
  FULLSCREEN_STYLE_CYCLE,
  getFullScreenStyleLabel,
  cycleNextSyncMode,
  normalizeFullScreenStyle,
  switchLyricsDisplayMode,
} from '@/features/lyrics/synchronization/lyricsModeController';
import {startPreview, stopPreview} from '../services/previewTrack';
import {MusicVisualEffectsLayer} from '@/features/visuals/components/MusicVisualEffectsLayer';
import {normalizeVisualEffectType} from '@/features/visuals/utils/lyricsEnergy';

type Props = NativeStackScreenProps<RootStackParamList, 'HomeLyrics'>;

const SYNC_NATIVE_DOT_COLOR = '#22C55E';
const SYNC_ESTIMATED_DOT_COLOR = '#FACC15';

// The clock is the only part of the player subscribed to interpolated time.
const Timeline = React.memo(({color, ink}: {color: string; ink: string}) => {
  const position = useMusicStore((s) => s.interpolatedPositionMs);
  const duration = useMusicStore((s) => s.session?.durationMs ?? 0);
  const canSeek = useMusicStore((s) => s.session?.canSeek);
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
      onAccessibilityAction={(e) =>
        seek(position + (e.nativeEvent.actionName === 'increment' ? 10000 : -10000))
      }
      onLayout={(e) => {
        trackWidth.current = e.nativeEvent.layout.width;
      }}
      onPress={(e) =>
        trackWidth.current && seek((e.nativeEvent.locationX * duration) / trackWidth.current)
      }
      style={styles.timeline}
    >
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
    getPlayerCutout().then(bounds => {
      if (current) setCamera(bounds);
    }).catch(() => {}); // Keep the full safe inset if precise bounds are unavailable.
    return () => { current = false; };
  }, [viewport, insets.top, insets.left, insets.right]);
  const edges = playerEdges(width, height, insets, camera, headerGap);

  const session = useMusicStore((s) => s.session);
  const showOutput = useSettingsStore((s) => s.showAudioOutputIndicator);
  const sendAction = useMusicStore((s) => s.sendAction);
  const document = useLyricsStore((s) => s.document);
  const isLoading = useLyricsStore((s) => s.isLoading);
  const error = useLyricsStore((s) => s.error);
  const lyricsStyle = useSettingsStore((s) => s.lyricsStyle);
  const presentation = useSettingsStore((s) => s.lyricsPresentation);
  const displayMode = useSettingsStore((s) => s.lyricsDisplayMode);
  const appFont = useSettingsStore((s) => s.appFont);
  const customFonts = useSettingsStore((s) => s.customFonts);
  const visualEffects = useSettingsStore((s) => s.visualEffects);
  const homeControlsAutoHide = useSettingsStore((s) => s.homeControlsAutoHide);
  const homeControlsAutoHideMs = useSettingsStore((s) => s.homeControlsAutoHideMs);
  const permissions = useSystemStore((s) => s.permissions);
  const audioOutput = useSystemStore((s) => s.audioOutput);

  const [artLoadFailed, setArtLoadFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(!homeControlsAutoHide);
  const [stylesOpen, setStylesOpen] = useState(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setArtLoadFailed(false);
  }, [session?.artworkUri]);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (!homeControlsAutoHide) return;
    hideTimerRef.current = setTimeout(() => {
      setStylesOpen(false);
      setControlsVisible(false);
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

  const controlsAnimatedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(controlsVisible ? 1 : 0, {duration: 220}),
  }));

  const effectivePresentation = normalizeFullScreenStyle(presentation);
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
  const syncStatusColor = hasNativeSelectedSync ? SYNC_NATIVE_DOT_COLOR : SYNC_ESTIMATED_DOT_COLOR;

  const fontOptions = getAllFontOptions(customFonts);
  const activeLyricsFontId = normalizeLyricsFontFamily(
    effectivePresentation === 'orbit' ? appFont.fontFamily : lyricsStyle.fontFamily, customFonts,
  );
  const activeLyricsFontOption =
    fontOptions.find((f) => f.id === activeLyricsFontId) ?? fontOptions[0]!;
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
    isSolidThemeBg || computeContrastRatio(theme.accent, '#101110') > 3 ? theme.accent : '#20DB69';
  const ink = computeContrastRatio(accent, '#101110') > 4 ? '#101110' : '#FFFFFF';
  const controlBackground = hexWithAlpha(isSolidThemeBg ? theme.background : '#101110', 0.88);
  const taller = isLandscape && height - insets.top - insets.bottom > 422;
  const size = taller
    ? Math.max(100, Math.min(height - insets.top - insets.bottom - 263, width * 0.34 - 36, 335))
    : isLandscape
      ? Math.max(64, Math.min(132, height - insets.top - insets.bottom - 209, width * 0.16))
      : Math.min(110, Math.max(65, width * 0.24));
  const usableWidth = width - insets.left - insets.right;
  const playerWidth = Math.min(usableWidth * 0.52, Math.max(286, usableWidth * 0.385));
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
  ) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [styles.action, {opacity: disabled ? 0.35 : pressed ? 0.6 : 1}]}
    >
      {icon}
    </Pressable>
  );
  const idle = !session && !document && !isLoading;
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
      ]}
    >
      <MusicVisualEffectsLayer variant="card" />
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
        ]}
      >
        <View style={[styles.row, {height: edges.headerHeight, marginLeft: edges.headerMargin}]}>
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
              onPress={() => navigation.navigate(idle ? 'MusicSources' : 'FullScreenMusicPlayer')}
            >
              <Text
                testID="home-player-title"
                numberOfLines={taller ? 1 : 2}
                style={[styles.songTitle, type, {fontSize: isLandscape && !taller ? 18 : 23}]}
              >
                {session?.title || document?.title || 'Ready to listen'}
              </Text>
            </Pressable>
            <Text
              numberOfLines={1}
              testID="home-player-artist-album"
              style={[styles.artist, {color: accent}]}
            >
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
                  <Text numberOfLines={1} style={[styles.detail, {color: muted, flexShrink: 1}]}>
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
              style={[styles.cta, {borderWidth: 1, borderColor: rule}]}
            >
              <Text style={[styles.label, {color: fg}]}>
                {permissions.notificationListener ? 'FIND LYRICS' : 'SET UP'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View testID="home-player-controls-overlay" pointerEvents="auto"
            style={[styles.transport, {marginLeft: edges.controlsMargin}]}>
            <Pressable
              testID="home-sync-level-pill"
              accessibilityRole="button"
              accessibilityLabel={`${displayMode}, ${hasNativeSelectedSync ? 'source timing' : 'estimated or unavailable'}. Change timing`}
              onPress={() => switchLyricsDisplayMode(cycleNextSyncMode(displayMode))}
              style={styles.sync}
            >
              <View
                testID="home-sync-status-dot"
                style={[styles.dot, {backgroundColor: syncStatusColor}]}
              />
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.mode, styles.syncLabel, {color: fg}]}>
                {displayMode.toUpperCase()}
              </Text>
            </Pressable>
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
              ]}
            >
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
                'Lyrics studio',
                () => navigation.navigate('LyricsAnimationStudio'),
                <FontIcon size={20} color={accent} />,
                'home-lyrics-studio-btn',
              )}
            </View>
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
        ]}
      >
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
              onPress={() => navigation.navigate('LyricsAnimationStudio')}
            >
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
            compact={!isLandscape || height < 450}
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
        <Animated.View
          testID="home-lyrics-controls-overlay"
          pointerEvents={controlsVisible ? 'auto' : 'none'}
          importantForAccessibility={controlsVisible ? 'auto' : 'no-hide-descendants'}
          style={[styles.controlsOverlay, controlsAnimatedStyle]}
        >
          <View style={[styles.row, styles.controlBar]}>
            <View style={[styles.row, styles.controlGroup, {backgroundColor: controlBackground}]}>
              <Pressable
                testID="home-lyrics-style-btn"
                onPress={() => setStylesOpen(open => !open)}
                accessibilityRole="button"
                accessibilityLabel="Change lyrics style"
                accessibilityState={{expanded: stylesOpen}}
                style={[styles.row, styles.styleButton]}
              >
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
                'Lyrics details',
                () => navigation.navigate('LyricsDetails'),
                <InfoIcon color={fg} />,
                'home-lyrics-details-icon',
              )}
              {button(
                'Full screen lyrics',
                () => navigation.navigate('FullScreenLyrics'),
                <ExpandIcon color={fg} />,
                'home-lyrics-fullscreen-btn',
              )}
            </View>
          </View>
          {stylesOpen && (
            <View
              testID="home-lyrics-style-picker"
              style={[styles.picker, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}
            >
              {FULLSCREEN_STYLE_CYCLE.map((id) => {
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
                    ]}
                  >
                    <Text style={[styles.mode, {color: active ? theme.onAccent : theme.textPrimary}]}>
                      {getFullScreenStyleLabel(id)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Animated.View>
      </View>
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
  sync: {width: 74, flexShrink: 1, flexDirection: 'row', alignItems: 'center', height: 48, gap: 5},
  syncLabel: {flexShrink: 1, includeFontPadding: false},
  studio: {width: 74, flexShrink: 1, alignItems: 'flex-end'},
  dot: {height: 6, width: 6, borderRadius: 3},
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
  option: {width: '23%', minWidth: 69, flexGrow: 1, height: 44, justifyContent: 'center', alignItems: 'center'},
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
});
