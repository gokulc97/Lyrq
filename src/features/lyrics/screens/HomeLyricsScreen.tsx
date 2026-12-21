import React, {useCallback, useEffect, useId, useMemo, useRef, useState} from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {useAnimatedStyle, withTiming} from 'react-native-reanimated';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {
  ExpandIcon,
  FontIcon,
  InfoIcon,
  NextTrackIcon,
  PauseBarsIcon,
  PlaylistIcon,
  PlayTriangleIcon,
  PreviousTrackIcon,
  QuoteBubbleIcon,
  SearchIcon,
  SettingsIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {formatDurationMs} from '@/core/utils/formatTime';
import {SynchronizedLyricsView} from '@/features/lyrics/components/SynchronizedLyricsView';
import {
  getAllFontOptions,
  normalizeLyricsFontFamily,
  resolveLyricsFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {
  cycleNextSyncMode,
  normalizeFullScreenStyle,
  switchLyricsDisplayMode,
} from '@/features/lyrics/synchronization/lyricsModeController';
import {AudioOutputBadge} from '@/features/music/components/AudioOutputBadge';
import {MusicVisualEffectsLayer} from '@/features/visuals/components/MusicVisualEffectsLayer';
import {resolveCinematicPalette} from '@/features/visuals/utils/backgroundPalette';
import {normalizeVisualEffectType} from '@/features/visuals/utils/lyricsEnergy';
import {mockBridge} from '@/native/android/LyrqNative';

type Props = NativeStackScreenProps<RootStackParamList, 'HomeLyrics'>;

const WAVEFORM_BARS = [
  0.34, 0.56, 0.88, 0.48, 0.72, 0.96, 0.62, 0.42, 0.79, 0.54,
  0.91, 0.68, 0.38, 0.84, 0.58, 0.44, 0.74, 0.94, 0.52, 0.66,
  0.36, 0.82, 0.61, 0.45, 0.89, 0.55, 0.71, 0.4, 0.64, 0.77,
  0.49, 0.35, 0.59, 0.43, 0.67, 0.38,
];

interface WaveformProgressProps {
  progress: number;
  playedColor: string;
  unplayedColor: string;
  height?: number;
}

const WaveformProgressBar: React.FC<WaveformProgressProps> = React.memo(
  ({progress, playedColor, unplayedColor, height = 34}) => {
    const clamped = Math.max(0, Math.min(1, progress));
    const activeCount = Math.round(clamped * WAVEFORM_BARS.length);
    return (
      <View style={[styles.waveformRow, {height}]}>
        {WAVEFORM_BARS.map((amp, idx) => (
          <View
            key={idx}
            style={[
              styles.waveformBar,
              {
                height: Math.max(5, Math.round(amp * height)),
                backgroundColor: idx < activeCount ? playedColor : unplayedColor,
              },
            ]}
          />
        ))}
      </View>
    );
  },
);

export const HomeLyricsScreen: React.FC<Props> = ({navigation}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_]/g, '_');
  const theme = useTheme();
  const insets = useSafeInsets();
  const {width, height} = useWindowDimensions();
  const isLandscape = width > height;

  const session = useMusicStore(s => s.session);
  const positionMs = useMusicStore(s => s.interpolatedPositionMs);
  const sendAction = useMusicStore(s => s.sendAction);
  const document = useLyricsStore(s => s.document);
  const isLoading = useLyricsStore(s => s.isLoading);
  const error = useLyricsStore(s => s.error);
  const lyricsStyle = useSettingsStore(s => s.lyricsStyle);
  const presentation = useSettingsStore(s => s.lyricsPresentation);
  const displayMode = useSettingsStore(s => s.lyricsDisplayMode);
  const appFont = useSettingsStore(s => s.appFont);
  const customFonts = useSettingsStore(s => s.customFonts);
  const visualEffects = useSettingsStore(s => s.visualEffects);
  const homeControlsAutoHide = useSettingsStore(s => s.homeControlsAutoHide);
  const homeControlsAutoHideMs = useSettingsStore(s => s.homeControlsAutoHideMs);
  const permissions = useSystemStore(s => s.permissions);

  const [artLoadFailed, setArtLoadFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(!homeControlsAutoHide);
  const controlsVisibleRef = useRef(controlsVisible);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  controlsVisibleRef.current = controlsVisible;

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
      controlsVisibleRef.current = false;
      setControlsVisible(false);
      hideTimerRef.current = null;
    }, homeControlsAutoHideMs);
  }, [clearHideTimer, homeControlsAutoHide, homeControlsAutoHideMs]);

  const revealControls = useCallback(() => {
    if (!controlsVisibleRef.current) {
      controlsVisibleRef.current = true;
      setControlsVisible(true);
    }
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    if (!homeControlsAutoHide) {
      clearHideTimer();
      controlsVisibleRef.current = true;
      setControlsVisible(true);
    } else {
      clearHideTimer();
      controlsVisibleRef.current = false;
      setControlsVisible(false);
    }
    return clearHideTimer;
  }, [homeControlsAutoHide, clearHideTimer]);

  const controlsAnimatedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(controlsVisible ? 1 : 0, {duration: 200}),
  }));

  const effectivePresentation = normalizeFullScreenStyle(presentation);
  const effectiveVisualType = normalizeVisualEffectType(visualEffects.effectType);
  const isSolidThemeBg = effectiveVisualType === 'solid_color';
  const progress =
    session && session.durationMs > 0 ? Math.min(1, positionMs / session.durationMs) : 0;

  const fontOptions = getAllFontOptions(customFonts);
  const activeLyricsFontId = normalizeLyricsFontFamily(lyricsStyle.fontFamily, customFonts);
  const activeLyricsFontOption =
    fontOptions.find(f => f.id === activeLyricsFontId) ?? fontOptions[0]!;
  const previewSampleFont = resolveLyricsFontFamily(
    activeLyricsFontId,
    'Sing along under the neon lights',
    'en',
    customFonts,
  );

  const artworkIdentity =
    session?.artworkUri ||
    [
      session?.packageName ?? '',
      session?.artist ?? '',
      session?.album ?? '',
      session?.title ?? '',
    ].join(':') ||
    'missing-artwork';

  const blendColor = useMemo(() => {
    if (isSolidThemeBg) return theme.background;
    if (effectiveVisualType === 'none') return '#000000';
    const pal = resolveCinematicPalette(
      effectiveVisualType,
      visualEffects.randomPalette,
      session?.artworkPrimaryColor,
      session?.artworkSecondaryColor,
      artworkIdentity,
    );
    return pal.primary;
  }, [
    isSolidThemeBg,
    theme.background,
    effectiveVisualType,
    visualEffects.randomPalette,
    session?.artworkPrimaryColor,
    session?.artworkSecondaryColor,
    artworkIdentity,
  ]);

  const foregroundColor = isSolidThemeBg ? theme.textPrimary : '#FFFFFF';
  const secondaryTextColor = isSolidThemeBg ? theme.textSecondary : 'rgba(255,255,255,0.78)';
  const mutedTextColor = isSolidThemeBg ? theme.textMuted : 'rgba(255,255,255,0.58)';
  const playedWaveColor = isSolidThemeBg ? theme.textPrimary : '#FBBF24';
  const unplayedWaveColor = isSolidThemeBg
    ? 'rgba(148,163,184,0.34)'
    : 'rgba(255,255,255,0.32)';
  const pillSurfaceColor = isSolidThemeBg
    ? theme.surfaceElevated
    : 'rgba(255,255,255,0.22)';
  const pillBorderColor = isSolidThemeBg
    ? theme.cardBorder
    : 'rgba(255,255,255,0.32)';

  const showArtwork = Boolean(session?.artworkUri && !artLoadFailed);
  const playerWidth = isLandscape ? Math.round(width * 0.45) : width;
  const playerHeight = isLandscape ? height : Math.round(height * 0.44);

  const simulateDemoSession = () => {
    mockBridge.emitMusicSession({
      sessionId: 'demo-spotify-1',
      packageName: 'com.spotify.music',
      appName: 'Spotify',
      title: 'Midnight City',
      artist: 'M83',
      album: "Hurry Up, We're Dreaming",
      artworkUri: null,
      durationMs: 243_000,
      positionMs: 18_500,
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
  };

  const renderSettingsButton = (keyId: string) => (
    <Pressable
      key={keyId}
      testID="home-header-settings-btn"
      accessibilityRole="button"
      accessibilityLabel="Settings"
      hitSlop={10}
      onPress={() => {
        revealControls();
        navigation.navigate('SettingsHub');
      }}
      style={[
        styles.overlayIconBtn,
        {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor},
      ]}>
      <SettingsIcon size={18} color={foregroundColor} />
    </Pressable>
  );

  const playerControlsOverlay = (
    <Animated.View
      testID="home-player-controls-overlay"
      pointerEvents={controlsVisible ? 'auto' : 'none'}
      style={[styles.playerControlsRow, controlsAnimatedStyle]}>
      <Pressable
        testID="home-player-mode-btn"
        accessibilityRole="button"
        accessibilityLabel="Cycle Sync Mode"
        onPress={() => {
          revealControls();
          switchLyricsDisplayMode(cycleNextSyncMode(displayMode));
        }}
        style={[
          styles.circleActionBtn,
          {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor},
        ]}>
        <QuoteBubbleIcon size={18} color={foregroundColor} />
      </Pressable>

      <Pressable
        testID="home-player-prev-btn"
        accessibilityRole="button"
        accessibilityLabel="Previous Track"
        disabled={!session?.canSkipPrevious}
        onPress={() => {
          revealControls();
          sendAction('previous');
        }}
        style={[styles.transportIconBtn, {opacity: session?.canSkipPrevious ? 1 : 0.45}]}>
        <PreviousTrackIcon size={24} color={foregroundColor} />
      </Pressable>

      <Pressable
        testID="home-player-playpause-btn"
        accessibilityRole="button"
        accessibilityLabel={session?.isPlaying ? 'Pause' : 'Play'}
        disabled={!session}
        onPress={() => {
          revealControls();
          sendAction(session?.isPlaying ? 'pause' : 'play');
        }}
        style={[styles.playCenterBtn, {opacity: session ? 1 : 0.45}]}>
        {session?.isPlaying ? (
          <PauseBarsIcon size={32} color={foregroundColor} />
        ) : (
          <PlayTriangleIcon size={32} color={foregroundColor} />
        )}
      </Pressable>

      <Pressable
        testID="home-player-next-btn"
        accessibilityRole="button"
        accessibilityLabel="Next Track"
        disabled={!session?.canSkipNext}
        onPress={() => {
          revealControls();
          sendAction('next');
        }}
        style={[styles.transportIconBtn, {opacity: session?.canSkipNext ? 1 : 0.45}]}>
        <NextTrackIcon size={24} color={foregroundColor} />
      </Pressable>

      <Pressable
        testID="home-player-search-btn"
        accessibilityRole="button"
        accessibilityLabel="Search Lyrics"
        onPress={() => {
          revealControls();
          navigation.navigate('LyricsSearch');
        }}
        style={[
          styles.circleActionBtn,
          {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor},
        ]}>
        <PlaylistIcon size={18} color={foregroundColor} />
      </Pressable>
    </Animated.View>
  );

  const playerSection = (
    <View
      style={[
        styles.playerContainer,
        isLandscape
          ? {width: playerWidth, height: '100%'}
          : {width: '100%', height: playerHeight},
      ]}>
      {/* Full-bleed edge-to-edge clickable Player Card opening dedicated player screen */}
      <Pressable
        testID="home-player-card"
        accessibilityRole="button"
        accessibilityLabel="Open Full Screen Player"
        onPress={() => navigation.navigate('FullScreenMusicPlayer')}
        style={StyleSheet.absoluteFill}>
        {showArtwork && session?.artworkUri ? (
          <Image
            source={{uri: session.artworkUri}}
            onError={() => setArtLoadFailed(true)}
            style={styles.fullBleedArt}
            resizeMode="cover"
          />
        ) : (
          <View
            style={[
              styles.artworkFallback,
              {
                backgroundColor: isSolidThemeBg ? theme.surface : blendColor,
              },
            ]}>
            <Text style={[styles.fallbackNote, {color: foregroundColor}]}>♪</Text>
          </View>
        )}

        {/* Seamless gradient feathering into the unified lyrics backdrop */}
        <Svg
          width={playerWidth}
          height={playerHeight}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`${uid}_vfade`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={blendColor} stopOpacity={0.04} />
              <Stop offset="56%" stopColor={blendColor} stopOpacity={0.12} />
              <Stop offset="80%" stopColor={blendColor} stopOpacity={0.78} />
              <Stop offset="100%" stopColor={blendColor} stopOpacity={1} />
            </LinearGradient>
            {isLandscape ? (
              <LinearGradient id={`${uid}_hfade`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor={blendColor} stopOpacity={0} />
                <Stop offset="72%" stopColor={blendColor} stopOpacity={0} />
                <Stop offset="92%" stopColor={blendColor} stopOpacity={0.55} />
                <Stop offset="100%" stopColor={blendColor} stopOpacity={1} />
              </LinearGradient>
            ) : null}
          </Defs>
          <Rect x={0} y={0} width={playerWidth} height={playerHeight} fill={`url(#${uid}_vfade)`} />
          {isLandscape ? (
            <Rect
              x={0}
              y={0}
              width={playerWidth}
              height={playerHeight}
              fill={`url(#${uid}_hfade)`}
            />
          ) : null}
        </Svg>

        {/* Portrait top-right Settings icon (shown only when controlsVisible) */}
        {!isLandscape ? (
          <Animated.View
            pointerEvents={controlsVisible ? 'auto' : 'none'}
            style={[
              styles.portraitSettingsCorner,
              {top: Math.max(14, insets.top + 8), right: Math.max(14, insets.right + 12)},
              controlsAnimatedStyle,
            ]}>
            {renderSettingsButton('portrait-settings')}
          </Animated.View>
        ) : null}

        {/* Track Name, Album, Artist & Playing Time + Waveform (Always visible!) */}
        <View
          style={[
            styles.playerMetaStack,
            {
              paddingLeft: Math.max(16, insets.left + 12),
              paddingRight: 16,
              paddingBottom: controlsVisible ? 74 : 14,
            },
          ]}>
          {isLandscape ? (
            <WaveformProgressBar
              progress={progress}
              playedColor={playedWaveColor}
              unplayedColor={unplayedWaveColor}
              height={36}
            />
          ) : null}

          <View style={styles.metaTextBlock}>
            <Text
              testID="home-player-title"
              style={[styles.playerTitle, {color: foregroundColor, fontFamily: theme.appFontFamily}]}
              numberOfLines={1}>
              {session?.title || document?.title || 'Play a song in any music app'}
            </Text>
            <Text
              testID="home-player-artist-album"
              style={[
                styles.playerSubMeta,
                {color: secondaryTextColor, fontFamily: theme.appFontFamily},
              ]}
              numberOfLines={1}>
              {session
                ? [session.artist, session.album].filter(Boolean).join(' · ') ||
                  session.displayAppName
                : document?.artist || 'Apple Music · Spotify · YouTube · YT Music'}
            </Text>
          </View>

          {session ? (
            <View style={styles.timeAndWaveWrap}>
              {!isLandscape ? (
                <View style={[styles.slimProgressTrack, {backgroundColor: unplayedWaveColor}]}>
                  <View
                    style={[
                      styles.slimProgressFill,
                      {width: `${progress * 100}%`, backgroundColor: playedWaveColor},
                    ]}
                  />
                </View>
              ) : null}
              <View style={styles.timeRow}>
                <Text testID="home-player-time-elapsed" style={[styles.timeText, {color: mutedTextColor}]}>
                  {formatDurationMs(positionMs)}
                </Text>
                <Text testID="home-player-time-total" style={[styles.timeText, {color: mutedTextColor}]}>
                  {formatDurationMs(session.durationMs)}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      </Pressable>

      {/* Idle helpers when no song is detected yet */}
      {!session ? (
        <View style={styles.idleFloatingActions}>
          {!permissions.notificationListener ? (
            <Pressable
              onPress={() => navigation.navigate('PermissionSetup')}
              style={[styles.idlePillBtn, {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor}]}>
              <Text style={{color: theme.warning, fontWeight: '800', fontSize: 11}}>
                Enable Notification Access →
              </Text>
            </Pressable>
          ) : null}
          <View style={styles.idleBtnPair}>
            <Pressable
              onPress={simulateDemoSession}
              style={[styles.idlePillBtn, {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor}]}>
              <Text style={{color: foregroundColor, fontWeight: '700', fontSize: 11}}>
                Test Demo Track
              </Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('LyricsSearch')}
              style={[styles.idlePillBtn, {backgroundColor: theme.accent, borderColor: theme.accent}]}>
              <Text style={{color: theme.onAccent, fontWeight: '800', fontSize: 11}}>
                Search Lyrics
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Floating Transport Controls (Hidden until screen tapped) */}
      <View
        pointerEvents={controlsVisible ? 'box-none' : 'none'}
        style={[
          styles.playerControlsAnchor,
          {paddingBottom: isLandscape ? Math.max(12, insets.bottom + 8) : 12},
        ]}>
        {playerControlsOverlay}
      </View>
    </View>
  );

  const lyricsSection = (
    <View
      testID="home-lyrics-tap-area"
      onStartShouldSetResponderCapture={() => {
        revealControls();
        return false;
      }}
      style={styles.lyricsStage}>
      {/* Auto-hidden Lyrics Side Icons */}
      <Animated.View
        testID="home-lyrics-controls-overlay"
        pointerEvents={controlsVisible ? 'auto' : 'none'}
        style={[
          styles.lyricsTopStrip,
          {
            paddingTop: isLandscape ? Math.max(12, insets.top + 8) : 6,
            paddingRight: Math.max(14, insets.right + 10),
            paddingLeft: isLandscape ? 16 : Math.max(16, insets.left + 12),
          },
          controlsAnimatedStyle,
        ]}>
        <View style={styles.lyricsBadgesGroup}>
          <Pressable
            onPress={() => {
              revealControls();
              switchLyricsDisplayMode(cycleNextSyncMode(displayMode));
            }}
            style={[
              styles.miniPill,
              {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor},
            ]}>
            <Text style={{color: foregroundColor, fontSize: 10, fontWeight: '800'}}>
              {displayMode.toUpperCase()} · {activeLyricsFontOption.shortLabel}
            </Text>
          </Pressable>
          {session ? <AudioOutputBadge /> : null}
        </View>

        <View style={styles.miniActions}>
          <Pressable
            testID="home-lyrics-details-icon"
            accessibilityRole="button"
            accessibilityLabel="Current Song Lyrics Details"
            onPress={() => {
              revealControls();
              navigation.navigate('LyricsDetails');
            }}
            style={[
              styles.overlayIconBtn,
              {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor},
            ]}>
            <InfoIcon size={17} color={foregroundColor} />
          </Pressable>
          <Pressable
            testID="home-lyrics-studio-btn"
            accessibilityRole="button"
            accessibilityLabel="Lyrics Animation Studio"
            onPress={() => {
              revealControls();
              navigation.navigate('LyricsAnimationStudio');
            }}
            style={[
              styles.overlayIconBtn,
              {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor},
            ]}>
            <FontIcon size={16} color={foregroundColor} />
          </Pressable>
          <Pressable
            testID="home-header-search-btn"
            accessibilityRole="button"
            accessibilityLabel="Search Lyrics"
            onPress={() => {
              revealControls();
              navigation.navigate('LyricsSearch');
            }}
            style={[
              styles.overlayIconBtn,
              {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor},
            ]}>
            <SearchIcon size={17} color={foregroundColor} />
          </Pressable>
          {isLandscape ? renderSettingsButton('landscape-settings') : null}
          <Pressable
            testID="home-lyrics-fullscreen-btn"
            accessibilityRole="button"
            accessibilityLabel="Expand Full Screen Lyrics"
            onPress={() => {
              revealControls();
              navigation.navigate('FullScreenLyrics');
            }}
            style={[
              styles.overlayIconBtn,
              {backgroundColor: pillSurfaceColor, borderColor: pillBorderColor},
            ]}>
            <ExpandIcon size={17} color={foregroundColor} />
          </Pressable>
        </View>
      </Animated.View>

      {appFont.previewOnLyricsPage ? (
        <View style={[styles.fontPreviewBanner, {backgroundColor: pillSurfaceColor}]}>
          <Text style={{color: mutedTextColor, fontSize: 10, fontWeight: '700'}}>
            FONT PREVIEW · {activeLyricsFontOption.label} ({lyricsStyle.fontSize}px)
          </Text>
          <Text
            style={{
              color: foregroundColor,
              fontSize: Math.min(22, Math.max(14, lyricsStyle.fontSize * 0.72)),
              fontFamily: previewSampleFont,
            }}>
            Sing along under the neon lights
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.lyricsViewWrap,
          {paddingBottom: Math.max(8, insets.bottom + 4)},
        ]}>
        <SynchronizedLyricsView
          document={document}
          styleSettings={lyricsStyle}
          presentation={effectivePresentation}
          displayMode={displayMode}
          isLoading={isLoading}
          error={error}
          compact={!isLandscape}
        />
      </View>
    </View>
  );

  return (
    <View
      testID="home-screen-root"
      style={[
        styles.container,
        {
          backgroundColor: isSolidThemeBg ? theme.background : '#000000',
          flexDirection: isLandscape ? 'row' : 'column',
        },
      ]}>
      <MusicVisualEffectsLayer variant="card" />
      {playerSection}
      {lyricsSection}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  playerContainer: {
    position: 'relative',
    overflow: 'hidden',
  },
  fullBleedArt: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  artworkFallback: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackNote: {
    fontSize: 64,
    fontWeight: '700',
    opacity: 0.45,
  },
  portraitSettingsCorner: {
    position: 'absolute',
    zIndex: 6,
  },
  playerMetaStack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 8,
    zIndex: 3,
  },
  metaTextBlock: {
    gap: 2,
  },
  playerTitle: {
    fontSize: 18,
    fontWeight: '900',
  },
  playerSubMeta: {
    fontSize: 12,
    fontWeight: '700',
  },
  timeAndWaveWrap: {
    gap: 4,
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
  },
  waveformBar: {
    flex: 1,
    maxWidth: 4,
    borderRadius: 2,
  },
  slimProgressTrack: {
    height: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  slimProgressFill: {
    height: '100%',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  playerControlsAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 5,
    paddingHorizontal: 16,
  },
  playerControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  circleActionBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCenterBtn: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  idleFloatingActions: {
    position: 'absolute',
    top: 44,
    left: 16,
    right: 16,
    gap: 8,
    zIndex: 4,
  },
  idleBtnPair: {
    flexDirection: 'row',
    gap: 8,
  },
  idlePillBtn: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: 'center',
  },
  lyricsStage: {
    flex: 1,
    position: 'relative',
    zIndex: 2,
  },
  lyricsTopStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    zIndex: 5,
  },
  lyricsBadgesGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  miniPill: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  miniActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  overlayIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontPreviewBanner: {
    marginHorizontal: spacing.md,
    marginTop: 6,
    padding: 8,
    borderRadius: radii.sm,
    alignItems: 'center',
    gap: 2,
    zIndex: 4,
  },
  lyricsViewWrap: {
    flex: 1,
  },
});
