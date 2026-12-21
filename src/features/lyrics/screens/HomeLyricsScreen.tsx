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
import Svg, {Defs, LinearGradient, RadialGradient, Rect, Stop} from 'react-native-svg';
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
  PlayTriangleIcon,
  PreviousTrackIcon,
  SearchIcon,
  SettingsIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {blendHexColors, hexWithAlpha} from '@/core/theme/themes';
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
import {normalizeVisualEffectType} from '@/features/visuals/utils/lyricsEnergy';
import {mockBridge} from '@/native/android/LyrqNative';

type Props = NativeStackScreenProps<RootStackParamList, 'HomeLyrics'>;

const WAVEFORM_BARS = [
  0.34, 0.56, 0.88, 0.48, 0.72, 0.96, 0.62, 0.42, 0.79, 0.54,
  0.91, 0.68, 0.38, 0.84, 0.58, 0.44, 0.74, 0.94, 0.52, 0.66,
  0.36, 0.82, 0.61, 0.45, 0.89, 0.55, 0.71, 0.4, 0.64, 0.77,
  0.49, 0.35, 0.59, 0.43,
];

interface WaveformProgressProps {
  progress: number;
  playedColor: string;
  unplayedColor: string;
  height?: number;
}

const WaveformProgressBar: React.FC<WaveformProgressProps> = React.memo(
  ({progress, playedColor, unplayedColor, height = 26}) => {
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
                height: Math.max(4, Math.round(amp * height)),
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
  const audioOutput = useSystemStore(s => s.audioOutput);

  const [artLoadFailed, setArtLoadFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(!homeControlsAutoHide);
  const [playerCardSize, setPlayerCardSize] = useState({
    width: isLandscape ? Math.round(width * 0.5) : width,
    height: isLandscape ? height : Math.round(height * 0.5),
  });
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
  const isSolidLyricsBg = effectiveVisualType === 'solid_color';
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

  // Player Card uses its own studio theme palette (independent of Lyrics Background settings)
  const playerTintColor =
    session?.artworkAccentColor || session?.artworkPrimaryColor || theme.accent;
  const playerBgTop = blendHexColors(theme.background, playerTintColor, 0.24);
  const playerBgBottom = theme.background;
  const playerSurfaceGlass = hexWithAlpha(theme.surfaceElevated, 0.84);
  const playerBorderGlass = hexWithAlpha(theme.textPrimary, 0.16);
  const playerOverlayBackdrop = theme.isLight
    ? 'rgba(248, 250, 252, 0.82)'
    : 'rgba(10, 12, 20, 0.72)';

  // Lyrics Card overlay pill styling adapts cleanly to active Lyrics Background
  const lyricsOverlayFg = isSolidLyricsBg ? theme.textPrimary : '#FFFFFF';
  const lyricsOverlayPill = isSolidLyricsBg
    ? hexWithAlpha(theme.surfaceElevated, 0.9)
    : 'rgba(12, 14, 22, 0.62)';
  const lyricsOverlayBorder = isSolidLyricsBg
    ? theme.cardBorder
    : 'rgba(255, 255, 255, 0.22)';

  const showArtwork = Boolean(session?.artworkUri && !artLoadFailed);
  const halfWidth = Math.max(200, Math.round(playerCardSize.width));
  const halfHeight = Math.max(200, Math.round(playerCardSize.height));

  const artworkSize = isLandscape
    ? Math.round(Math.max(92, Math.min(halfWidth * 0.34, halfHeight * 0.48, 160)))
    : Math.round(Math.max(88, Math.min(halfWidth * 0.34, halfHeight * 0.44, 152)));

  const outputSpecText = useMemo(() => {
    const parts: string[] = [];
    if (audioOutput.bluetoothCodec) {
      parts.push(audioOutput.bluetoothCodec);
    } else if (audioOutput.connectionType) {
      parts.push(audioOutput.connectionType);
    }
    if (audioOutput.bitsPerSample) {
      parts.push(`${audioOutput.bitsPerSample}-bit`);
    }
    if (audioOutput.sampleRateHz) {
      const khz = audioOutput.sampleRateHz / 1000;
      parts.push(Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`);
    }
    return parts.join(' · ');
  }, [audioOutput.bitsPerSample, audioOutput.bluetoothCodec, audioOutput.connectionType, audioOutput.sampleRateHz]);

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

  const renderSettingsButton = () => (
    <Pressable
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
        {
          backgroundColor: isLandscape ? lyricsOverlayPill : playerSurfaceGlass,
          borderColor: isLandscape ? lyricsOverlayBorder : playerBorderGlass,
        },
      ]}>
      <SettingsIcon
        size={18}
        color={isLandscape ? lyricsOverlayFg : theme.textPrimary}
      />
    </Pressable>
  );

  // Equal Section 1 (50%): Professional Music Player Card
  const playerSection = (
    <View
      testID="home-player-card"
      onLayout={e => {
        const w = Math.round(e.nativeEvent.layout.width);
        const h = Math.round(e.nativeEvent.layout.height);
        if (w > 20 && h > 20 && (Math.abs(w - playerCardSize.width) > 2 || Math.abs(h - playerCardSize.height) > 2)) {
          setPlayerCardSize({width: w, height: h});
        }
      }}
      onStartShouldSetResponderCapture={() => {
        revealControls();
        return false;
      }}
      style={[
        styles.halfSection,
        styles.playerCardRoot,
        {
          backgroundColor: playerBgBottom,
          borderBottomWidth: isLandscape ? 0 : StyleSheet.hairlineWidth,
          borderRightWidth: isLandscape ? StyleSheet.hairlineWidth : 0,
          borderColor: theme.cardBorder,
        },
      ]}>
      {/* Dedicated Pro Player Backdrop (independent of Lyrics Background settings) */}
      <Svg
        width={halfWidth}
        height={halfHeight}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`${uid}_pbg`} x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0%" stopColor={playerBgTop} stopOpacity={1} />
            <Stop offset="58%" stopColor={theme.surface} stopOpacity={1} />
            <Stop offset="100%" stopColor={playerBgBottom} stopOpacity={1} />
          </LinearGradient>
          <RadialGradient id={`${uid}_pglow`} cx="24%" cy="32%" rx="68%" ry="64%">
            <Stop offset="0%" stopColor={playerTintColor} stopOpacity={0.34} />
            <Stop offset="65%" stopColor={playerTintColor} stopOpacity={0.08} />
            <Stop offset="100%" stopColor={playerBgBottom} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={halfWidth} height={halfHeight} fill={`url(#${uid}_pbg)`} />
        <Rect x={0} y={0} width={halfWidth} height={halfHeight} fill={`url(#${uid}_pglow)`} />
      </Svg>

      {/* Subtle Ambient Blurred Art Wash behind Foreground Player */}
      {showArtwork && session?.artworkUri ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Image
            source={{uri: session.artworkUri}}
            blurRadius={38}
            style={[StyleSheet.absoluteFill, {opacity: theme.isLight ? 0.14 : 0.24}]}
            resizeMode="cover"
          />
        </View>
      ) : null}

      {/* Top-right Settings Icon in Portrait (Overlay only when controlsVisible) */}
      {!isLandscape ? (
        <Animated.View
          pointerEvents={controlsVisible ? 'auto' : 'none'}
          style={[
            styles.portraitSettingsCorner,
            {
              top: Math.max(12, insets.top + 8),
              right: Math.max(14, insets.right + 12),
            },
            controlsAnimatedStyle,
          ]}>
          {renderSettingsButton()}
        </Animated.View>
      ) : null}

      {/* Main Player Card Body */}
      <View
        style={[
          styles.playerBody,
          {
            paddingTop: Math.max(16, insets.top + 10),
            paddingLeft: Math.max(18, insets.left + 14),
            paddingRight: 18,
            paddingBottom: isLandscape ? Math.max(14, insets.bottom + 10) : 14,
          },
        ]}>
        {/* Top Row: Album Art + Track Metadata + Output Device */}
        <View style={isLandscape ? styles.landscapePlayerMain : styles.portraitPlayerMain}>
          <View
            style={[
              styles.artworkFrame,
              {
                width: artworkSize,
                height: artworkSize,
                borderColor: playerBorderGlass,
                backgroundColor: theme.surfaceElevated,
                shadowColor: playerTintColor,
              },
            ]}>
            {showArtwork && session?.artworkUri ? (
              <Image
                source={{uri: session.artworkUri}}
                onError={() => setArtLoadFailed(true)}
                style={styles.artworkImg}
                resizeMode="cover"
              />
            ) : (
              <Text style={[styles.artworkPlaceholderGlyph, {color: theme.accent}]}>♪</Text>
            )}
          </View>

          <View style={styles.trackMetaCol}>
            {/* Music Source App + Active Output Device inside Player Card */}
            <View style={styles.deviceAndSourceRow}>
              <View
                style={[
                  styles.sourceTag,
                  {backgroundColor: playerSurfaceGlass, borderColor: playerBorderGlass},
                ]}>
                <Text
                  style={[
                    styles.sourceTagText,
                    {color: session?.brandColor ?? theme.accent, fontFamily: theme.appFontFamily},
                  ]}
                  numberOfLines={1}>
                  {session ? session.displayAppName.toUpperCase() : 'LYRQ PLAYER'}
                </Text>
              </View>
              <AudioOutputBadge />
            </View>

            {/* ONLY clicking the Song Name navigates to FullScreenMusicPlayer */}
            <Pressable
              testID="home-player-song-title-btn"
              accessibilityRole="button"
              accessibilityLabel="Open Full Screen Player"
              hitSlop={6}
              onPress={() => navigation.navigate('FullScreenMusicPlayer')}>
              <Text
                testID="home-player-title"
                style={[
                  styles.playerTitle,
                  {
                    color: theme.textPrimary,
                    fontFamily: theme.appFontFamily,
                    fontSize: isLandscape ? 19 : 20,
                  },
                ]}
                numberOfLines={2}>
                {session?.title || document?.title || 'Play a song in any music app'}
              </Text>
            </Pressable>

            <Text
              testID="home-player-artist-album"
              style={[
                styles.playerArtistAlbum,
                {color: theme.textSecondary, fontFamily: theme.appFontFamily},
              ]}
              numberOfLines={1}>
              {session
                ? [session.artist, session.album].filter(Boolean).join(' · ') ||
                  session.displayAppName
                : document?.artist || 'Apple Music · Spotify · YouTube · YT Music'}
            </Text>

            {outputSpecText ? (
              <Text
                testID="home-player-audio-spec"
                style={[styles.audioSpecText, {color: theme.textMuted}]}
                numberOfLines={1}>
                {outputSpecText}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Bottom Progress Waveform & Playing Time (Always Visible) */}
        {session ? (
          <View style={styles.progressSection}>
            <WaveformProgressBar
              progress={progress}
              playedColor={theme.accent}
              unplayedColor={hexWithAlpha(theme.textPrimary, 0.22)}
              height={isLandscape ? 28 : 24}
            />
            <View style={styles.timeRow}>
              <Text testID="home-player-time-elapsed" style={[styles.timeText, {color: theme.textSecondary}]}>
                {formatDurationMs(positionMs)}
              </Text>
              <Text testID="home-player-time-total" style={[styles.timeText, {color: theme.textMuted}]}>
                {formatDurationMs(session.durationMs)}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.idleActionsRow}>
            {!permissions.notificationListener ? (
              <Pressable
                onPress={() => navigation.navigate('PermissionSetup')}
                style={[
                  styles.idlePillBtn,
                  {backgroundColor: playerSurfaceGlass, borderColor: theme.warning},
                ]}>
                <Text style={{color: theme.warning, fontWeight: '800', fontSize: 11}}>
                  Enable Listener →
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={simulateDemoSession}
              style={[
                styles.idlePillBtn,
                {backgroundColor: playerSurfaceGlass, borderColor: playerBorderGlass},
              ]}>
              <Text style={{color: theme.textPrimary, fontWeight: '700', fontSize: 11}}>
                Test Demo
              </Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('LyricsSearch')}
              style={[
                styles.idlePillBtn,
                {backgroundColor: theme.accent, borderColor: theme.accent},
              ]}>
              <Text style={{color: theme.onAccent, fontWeight: '800', fontSize: 11}}>
                Search Lyrics
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Auto-hidden Transport Overlay on Player Card (Prev / PlayPause / Next only — NO lyrics/menu icons) */}
      <Animated.View
        testID="home-player-controls-overlay"
        pointerEvents={controlsVisible ? 'auto' : 'none'}
        style={[
          styles.playerTransportOverlay,
          {bottom: isLandscape ? Math.max(16, insets.bottom + 10) : 14},
          controlsAnimatedStyle,
        ]}>
        <View
          style={[
            styles.transportPill,
            {backgroundColor: playerOverlayBackdrop, borderColor: playerBorderGlass},
          ]}>
          <Pressable
            testID="home-player-prev-btn"
            accessibilityRole="button"
            accessibilityLabel="Previous Track"
            disabled={!session?.canSkipPrevious}
            onPress={() => {
              revealControls();
              sendAction('previous');
            }}
            style={[styles.transportIconBtn, {opacity: session?.canSkipPrevious ? 1 : 0.4}]}>
            <PreviousTrackIcon size={22} color={theme.textPrimary} />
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
            style={[
              styles.playCenterBtn,
              {
                backgroundColor: theme.accent,
                opacity: session ? 1 : 0.4,
              },
            ]}>
            {session?.isPlaying ? (
              <PauseBarsIcon size={24} color={theme.onAccent} />
            ) : (
              <PlayTriangleIcon size={24} color={theme.onAccent} />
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
            style={[styles.transportIconBtn, {opacity: session?.canSkipNext ? 1 : 0.4}]}>
            <NextTrackIcon size={22} color={theme.textPrimary} />
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );

  // Equal Section 2 (50%): Lyrics Card with its own Background & Floating Tap Overlay (No Tab Bar)
  const lyricsSection = (
    <View
      testID="home-lyrics-tap-area"
      onStartShouldSetResponderCapture={() => {
        revealControls();
        return false;
      }}
      style={[
        styles.halfSection,
        styles.lyricsCardRoot,
        {backgroundColor: isSolidLyricsBg ? theme.background : '#000000'},
      ]}>
      {/* Lyrics Card owns its own selected Lyrics Background */}
      <MusicVisualEffectsLayer variant="card" />

      {/* Full-height Edge-to-Edge Lyrics View (never pushed down by a taskbar) */}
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

      {/* Optional Font Preview Floating Banner */}
      {appFont.previewOnLyricsPage ? (
        <View
          pointerEvents="none"
          style={[
            styles.fontPreviewBanner,
            {
              bottom: Math.max(12, insets.bottom + 8),
              backgroundColor: lyricsOverlayPill,
              borderColor: lyricsOverlayBorder,
            },
          ]}>
          <Text style={{color: lyricsOverlayFg, opacity: 0.72, fontSize: 10, fontWeight: '700'}}>
            FONT PREVIEW · {activeLyricsFontOption.label} ({lyricsStyle.fontSize}px)
          </Text>
          <Text
            style={{
              color: lyricsOverlayFg,
              fontSize: Math.min(20, Math.max(14, lyricsStyle.fontSize * 0.7)),
              fontFamily: previewSampleFont,
            }}>
            Sing along under the neon lights
          </Text>
        </View>
      ) : null}

      {/* Floating Overlay Icons directly on top of Lyrics (Zero Separate Tab Bar) */}
      <Animated.View
        testID="home-lyrics-controls-overlay"
        pointerEvents={controlsVisible ? 'auto' : 'none'}
        style={[
          styles.lyricsFloatingOverlay,
          {
            top: isLandscape ? Math.max(12, insets.top + 8) : 10,
            left: isLandscape ? 14 : Math.max(14, insets.left + 10),
            right: Math.max(14, insets.right + 10),
          },
          controlsAnimatedStyle,
        ]}>
        <Pressable
          onPress={() => {
            revealControls();
            switchLyricsDisplayMode(cycleNextSyncMode(displayMode));
          }}
          style={[
            styles.miniPill,
            {backgroundColor: lyricsOverlayPill, borderColor: lyricsOverlayBorder},
          ]}>
          <Text style={{color: lyricsOverlayFg, fontSize: 10, fontWeight: '800'}}>
            {displayMode.toUpperCase()} · {activeLyricsFontOption.shortLabel}
          </Text>
        </Pressable>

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
              {backgroundColor: lyricsOverlayPill, borderColor: lyricsOverlayBorder},
            ]}>
            <InfoIcon size={17} color={lyricsOverlayFg} />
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
              {backgroundColor: lyricsOverlayPill, borderColor: lyricsOverlayBorder},
            ]}>
            <FontIcon size={16} color={lyricsOverlayFg} />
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
              {backgroundColor: lyricsOverlayPill, borderColor: lyricsOverlayBorder},
            ]}>
            <SearchIcon size={17} color={lyricsOverlayFg} />
          </Pressable>
          {isLandscape ? renderSettingsButton() : null}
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
              {backgroundColor: lyricsOverlayPill, borderColor: lyricsOverlayBorder},
            ]}>
            <ExpandIcon size={17} color={lyricsOverlayFg} />
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );

  return (
    <View
      testID="home-screen-root"
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
          flexDirection: isLandscape ? 'row' : 'column',
        },
      ]}>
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
  halfSection: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  playerCardRoot: {
    justifyContent: 'space-between',
  },
  portraitSettingsCorner: {
    position: 'absolute',
    zIndex: 8,
  },
  playerBody: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 10,
    zIndex: 3,
  },
  portraitPlayerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  landscapePlayerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  artworkFrame: {
    borderRadius: radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.32,
    shadowRadius: 14,
    shadowOffset: {width: 0, height: 6},
    elevation: 6,
  },
  artworkImg: {
    width: '100%',
    height: '100%',
  },
  artworkPlaceholderGlyph: {
    fontSize: 44,
    fontWeight: '700',
  },
  trackMetaCol: {
    flex: 1,
    gap: 6,
    justifyContent: 'center',
  },
  deviceAndSourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  sourceTag: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  sourceTagText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  playerTitle: {
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  playerArtistAlbum: {
    fontSize: 13,
    fontWeight: '700',
  },
  audioSpecText: {
    fontSize: 10,
    fontWeight: '700',
  },
  progressSection: {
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
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  idleActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  idlePillBtn: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: 'center',
  },
  playerTransportOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 7,
  },
  transportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  transportIconBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCenterBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricsCardRoot: {
    position: 'relative',
  },
  lyricsViewWrap: {
    flex: 1,
  },
  lyricsFloatingOverlay: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    zIndex: 6,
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
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    padding: 8,
    borderRadius: radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    gap: 2,
    zIndex: 5,
  },
});
