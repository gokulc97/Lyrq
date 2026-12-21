import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {useAnimatedStyle, withTiming} from 'react-native-reanimated';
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
import {hexWithAlpha} from '@/core/theme/themes';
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

interface ScrubberBarProps {
  progress: number;
  fillColor: string;
  trackColor: string;
  knobColor: string;
}

const ScrubberBar: React.FC<ScrubberBarProps> = React.memo(
  ({progress, fillColor, trackColor, knobColor}) => {
    const pct = Math.max(0, Math.min(1, progress)) * 100;
    return (
      <View style={styles.scrubberOuter}>
        <View style={[styles.scrubberTrack, {backgroundColor: trackColor}]}>
          <View
            style={[
              styles.scrubberFill,
              {width: `${pct}%`, backgroundColor: fillColor},
            ]}
          />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.scrubberKnob,
            {
              left: `${pct}%`,
              backgroundColor: knobColor,
            },
          ]}
        />
      </View>
    );
  },
);

export const HomeLyricsScreen: React.FC<Props> = ({navigation}) => {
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
    opacity: withTiming(controlsVisible ? 1 : 0, {duration: 220}),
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

  // Contrast-aware palette over the unified selected background
  const fgPrimary = isSolidThemeBg ? theme.textPrimary : '#FFFFFF';
  const fgSecondary = isSolidThemeBg ? theme.textSecondary : 'rgba(255, 255, 255, 0.72)';
  const fgMuted = isSolidThemeBg ? theme.textMuted : 'rgba(255, 255, 255, 0.5)';
  const scrubberFill = isSolidThemeBg ? theme.textPrimary : 'rgba(255, 255, 255, 0.88)';
  const scrubberTrack = isSolidThemeBg
    ? hexWithAlpha(theme.textPrimary, 0.22)
    : 'rgba(255, 255, 255, 0.22)';
  const glassPillBg = isSolidThemeBg
    ? hexWithAlpha(theme.surfaceElevated, 0.88)
    : 'rgba(255, 255, 255, 0.14)';
  const glassPillBorder = isSolidThemeBg
    ? theme.cardBorder
    : 'rgba(255, 255, 255, 0.22)';
  const artPlaceholderBg = isSolidThemeBg
    ? theme.surfaceElevated
    : 'rgba(255, 255, 255, 0.08)';

  const showArtwork = Boolean(session?.artworkUri && !artLoadFailed);
  const artworkSize = isLandscape
    ? Math.round(Math.max(128, Math.min(height * 0.48, width * 0.25, 224)))
    : Math.round(Math.max(112, Math.min(width * 0.34, height * 0.17, 148)));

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
  }, [
    audioOutput.bitsPerSample,
    audioOutput.bluetoothCodec,
    audioOutput.connectionType,
    audioOutput.sampleRateHz,
  ]);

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

  // Player Details Side (floats on the exact same unified canvas — zero split box)
  const playerSide = (
    <View
      testID="home-player-card"
      style={[
        isLandscape ? styles.landscapePlayerPane : styles.portraitPlayerPane,
        {
          paddingTop: isLandscape
            ? Math.max(20, insets.top + 12)
            : Math.max(24, insets.top + 14),
          paddingLeft: isLandscape
            ? Math.max(28, insets.left + 20)
            : Math.max(20, insets.left + 16),
          paddingRight: isLandscape ? 18 : Math.max(20, insets.right + 16),
          paddingBottom: isLandscape ? Math.max(20, insets.bottom + 10) : 10,
        },
      ]}>
      <View style={isLandscape ? styles.landscapePlayerContent : styles.portraitPlayerContent}>
        {/* Artwork + Metadata Row (Portrait) / Vertical Stack (Landscape) */}
        <View style={isLandscape ? styles.landscapeHero : styles.portraitHero}>
          <View
            style={[
              styles.artworkShadowBox,
              {
                width: artworkSize,
                height: artworkSize,
                backgroundColor: artPlaceholderBg,
                borderColor: glassPillBorder,
                shadowColor: session?.artworkAccentColor || '#000000',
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
              <Text style={[styles.artworkFallbackNote, {color: fgSecondary}]}>♪</Text>
            )}
          </View>

          <View style={isLandscape ? styles.landscapeMetaCol : styles.portraitMetaCol}>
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
                  styles.songTitle,
                  {
                    color: fgPrimary,
                    fontFamily: theme.appFontFamily,
                    fontSize: isLandscape ? 19 : 19,
                    textAlign: isLandscape ? 'left' : 'center',
                  },
                ]}
                numberOfLines={2}>
                {session?.title || document?.title || 'Play a song in any music app'}
              </Text>
            </Pressable>

            <Text
              testID="home-player-artist-album"
              style={[
                styles.artistAlbumText,
                {
                  color: fgSecondary,
                  fontFamily: theme.appFontFamily,
                  textAlign: isLandscape ? 'left' : 'center',
                },
              ]}
              numberOfLines={1}>
              {session
                ? [session.artist, session.album].filter(Boolean).join(' · ') ||
                  session.displayAppName
                : document?.artist || 'Apple Music · Spotify · YouTube · YT Music'}
            </Text>

            {/* Playing Device & Output Route Details inside Player Card */}
            <View
              style={[
                styles.playerDeviceRow,
                !isLandscape && styles.playerDeviceRowCentered,
              ]}>
              <AudioOutputBadge />
              {outputSpecText ? (
                <Text
                  testID="home-player-audio-spec"
                  style={[styles.audioSpecText, {color: fgMuted}]}
                  numberOfLines={1}>
                  {outputSpecText}
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        {/* Sleek Scrubber Progress + Elapsed / Total Time */}
        {session ? (
          <View style={styles.scrubberSection}>
            <ScrubberBar
              progress={progress}
              fillColor={scrubberFill}
              trackColor={scrubberTrack}
              knobColor={fgPrimary}
            />
            <View style={styles.timeRow}>
              <Text testID="home-player-time-elapsed" style={[styles.timeText, {color: fgMuted}]}>
                {formatDurationMs(positionMs)}
              </Text>
              <Text testID="home-player-time-total" style={[styles.timeText, {color: fgMuted}]}>
                {formatDurationMs(session.durationMs)}
              </Text>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.idleActionsRow,
              !isLandscape && styles.playerDeviceRowCentered,
            ]}>
            {!permissions.notificationListener ? (
              <Pressable
                onPress={() => navigation.navigate('PermissionSetup')}
                style={[
                  styles.idlePillBtn,
                  {backgroundColor: glassPillBg, borderColor: theme.warning},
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
                {backgroundColor: glassPillBg, borderColor: glassPillBorder},
              ]}>
              <Text style={{color: fgPrimary, fontWeight: '700', fontSize: 11}}>
                Test Demo
              </Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('LyricsSearch')}
              style={[
                styles.idlePillBtn,
                {backgroundColor: fgPrimary, borderColor: fgPrimary},
              ]}>
              <Text
                style={{
                  color: isSolidThemeBg ? theme.background : '#09090E',
                  fontWeight: '800',
                  fontSize: 11,
                }}>
                Search Lyrics
              </Text>
            </Pressable>
          </View>
        )}

        {/* Auto-hidden Transport Overlay inside Player (Prev / PlayPause / Next only) */}
        <Animated.View
          testID="home-player-controls-overlay"
          pointerEvents={controlsVisible ? 'auto' : 'none'}
          style={[styles.playerTransportWrap, controlsAnimatedStyle]}>
          <Pressable
            testID="home-player-prev-btn"
            accessibilityRole="button"
            accessibilityLabel="Previous Track"
            disabled={!session?.canSkipPrevious}
            onPress={() => {
              revealControls();
              sendAction('previous');
            }}
            style={[styles.transportBtn, {opacity: session?.canSkipPrevious ? 1 : 0.36}]}>
            <PreviousTrackIcon size={24} color={fgPrimary} />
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
            style={[styles.playPauseBtn, {opacity: session ? 1 : 0.36}]}>
            {session?.isPlaying ? (
              <PauseBarsIcon size={30} color={fgPrimary} />
            ) : (
              <PlayTriangleIcon size={30} color={fgPrimary} />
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
            style={[styles.transportBtn, {opacity: session?.canSkipNext ? 1 : 0.36}]}>
            <NextTrackIcon size={24} color={fgPrimary} />
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );

  // Lyrics Side (floats seamlessly on the same canvas — zero separate bar or border)
  const lyricsSide = (
    <View
      testID="home-lyrics-tap-area"
      style={[
        isLandscape ? styles.landscapeLyricsPane : styles.portraitLyricsPane,
        {paddingRight: isLandscape ? Math.max(12, insets.right + 8) : 0},
      ]}>
      <View
        style={[
          styles.lyricsViewWrap,
          {paddingBottom: Math.max(12, insets.bottom + 8)},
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

      {appFont.previewOnLyricsPage ? (
        <View
          pointerEvents="none"
          style={[
            styles.fontPreviewBanner,
            {
              bottom: Math.max(12, insets.bottom + 8),
              backgroundColor: glassPillBg,
              borderColor: glassPillBorder,
            },
          ]}>
          <Text style={{color: fgMuted, fontSize: 10, fontWeight: '700'}}>
            FONT PREVIEW · {activeLyricsFontOption.label} ({lyricsStyle.fontSize}px)
          </Text>
          <Text
            style={{
              color: fgPrimary,
              fontSize: Math.min(20, Math.max(14, lyricsStyle.fontSize * 0.7)),
              fontFamily: previewSampleFont,
            }}>
            Sing along under the neon lights
          </Text>
        </View>
      ) : null}

      {/* Floating Tap-to-Reveal Overlay directly over Lyrics (No Separate Taskbar, zero overlap with Player) */}
      <Animated.View
        testID="home-lyrics-controls-overlay"
        pointerEvents={controlsVisible ? 'auto' : 'none'}
        style={[
          styles.screenTopOverlay,
          {
            top: isLandscape ? Math.max(12, insets.top + 8) : 6,
            left: isLandscape ? 14 : Math.max(16, insets.left + 12),
            right: Math.max(14, insets.right + 12),
          },
          controlsAnimatedStyle,
        ]}>
        <Pressable
          onPress={() => {
            revealControls();
            switchLyricsDisplayMode(cycleNextSyncMode(displayMode));
          }}
          style={[
            styles.overlayPill,
            {backgroundColor: glassPillBg, borderColor: glassPillBorder},
          ]}>
          <Text style={{color: fgPrimary, fontSize: 10, fontWeight: '800'}}>
            {displayMode.toUpperCase()} · {activeLyricsFontOption.shortLabel}
          </Text>
        </Pressable>

        <View
          style={[
            styles.overlayIconCluster,
            {backgroundColor: glassPillBg, borderColor: glassPillBorder},
          ]}>
          <Pressable
            testID="home-lyrics-details-icon"
            accessibilityRole="button"
            accessibilityLabel="Current Song Lyrics Details"
            onPress={() => {
              revealControls();
              navigation.navigate('LyricsDetails');
            }}
            style={styles.clusterBtn}>
            <InfoIcon size={17} color={fgPrimary} />
          </Pressable>
          <Pressable
            testID="home-lyrics-studio-btn"
            accessibilityRole="button"
            accessibilityLabel="Lyrics Animation Studio"
            onPress={() => {
              revealControls();
              navigation.navigate('LyricsAnimationStudio');
            }}
            style={styles.clusterBtn}>
            <FontIcon size={16} color={fgPrimary} />
          </Pressable>
          <Pressable
            testID="home-header-search-btn"
            accessibilityRole="button"
            accessibilityLabel="Search Lyrics"
            onPress={() => {
              revealControls();
              navigation.navigate('LyricsSearch');
            }}
            style={styles.clusterBtn}>
            <SearchIcon size={17} color={fgPrimary} />
          </Pressable>
          <Pressable
            testID="home-header-settings-btn"
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={() => {
              revealControls();
              navigation.navigate('SettingsHub');
            }}
            style={styles.clusterBtn}>
            <SettingsIcon size={17} color={fgPrimary} />
          </Pressable>
          <Pressable
            testID="home-lyrics-fullscreen-btn"
            accessibilityRole="button"
            accessibilityLabel="Expand Full Screen Lyrics"
            onPress={() => {
              revealControls();
              navigation.navigate('FullScreenLyrics');
            }}
            style={styles.clusterBtn}>
            <ExpandIcon size={17} color={fgPrimary} />
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );

  return (
    <View
      testID="home-screen-root"
      onStartShouldSetResponderCapture={() => {
        revealControls();
        return false;
      }}
      style={[
        styles.container,
        {
          backgroundColor: isSolidThemeBg ? theme.background : '#000000',
          flexDirection: isLandscape ? 'row' : 'column',
        },
      ]}>
      {/* Single Unified Full-Screen Lyrics/App Background based on Settings */}
      <MusicVisualEffectsLayer variant="card" />

      {playerSide}
      {lyricsSide}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  portraitPlayerPane: {
    width: '100%',
    zIndex: 2,
  },
  landscapePlayerPane: {
    width: '44%',
    height: '100%',
    justifyContent: 'center',
    zIndex: 2,
  },
  portraitPlayerContent: {
    gap: 10,
  },
  landscapePlayerContent: {
    width: '100%',
    maxWidth: 340,
    alignSelf: 'center',
    gap: 14,
  },
  portraitHero: {
    alignItems: 'center',
    gap: 12,
  },
  landscapeHero: {
    alignItems: 'flex-start',
    gap: 16,
  },
  artworkShadowBox: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.42,
    shadowRadius: 20,
    shadowOffset: {width: 0, height: 10},
    elevation: 12,
  },
  artworkImg: {
    width: '100%',
    height: '100%',
  },
  artworkFallbackNote: {
    fontSize: 42,
    fontWeight: '700',
  },
  portraitMetaCol: {
    width: '100%',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
  },
  landscapeMetaCol: {
    width: '100%',
    gap: 4,
  },
  songTitle: {
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  artistAlbumText: {
    fontSize: 13,
    fontWeight: '600',
  },
  playerDeviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  playerDeviceRowCentered: {
    justifyContent: 'center',
  },
  audioSpecText: {
    fontSize: 10,
    fontWeight: '700',
  },
  scrubberSection: {
    gap: 6,
  },
  scrubberOuter: {
    height: 12,
    justifyContent: 'center',
    position: 'relative',
  },
  scrubberTrack: {
    height: 4,
    borderRadius: 99,
    overflow: 'hidden',
  },
  scrubberFill: {
    height: '100%',
    borderRadius: 99,
  },
  scrubberKnob: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    marginLeft: -5,
    top: 1,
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
  playerTransportWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
    paddingVertical: 2,
  },
  transportBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playPauseBtn: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portraitLyricsPane: {
    flex: 1,
    position: 'relative',
    zIndex: 2,
  },
  landscapeLyricsPane: {
    flex: 1,
    height: '100%',
    position: 'relative',
    zIndex: 2,
  },
  lyricsViewWrap: {
    flex: 1,
  },
  screenTopOverlay: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    zIndex: 10,
  },
  overlayPill: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  overlayIconCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 6,
    paddingVertical: 3,
    gap: 2,
  },
  clusterBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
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
