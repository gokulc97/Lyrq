import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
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
import {ArtworkCard} from '@/features/music/components/ArtworkCard';
import {AudioOutputBadge} from '@/features/music/components/AudioOutputBadge';
import {PlaybackControls} from '@/features/music/components/PlaybackControls';
import {MusicVisualEffectsLayer} from '@/features/visuals/components/MusicVisualEffectsLayer';
import {mockBridge} from '@/native/android/LyrqNative';

type Props = NativeStackScreenProps<RootStackParamList, 'HomeLyrics'>;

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
  const surfaces = useSettingsStore(s => s.surfaces);
  const permissions = useSystemStore(s => s.permissions);

  const effectivePresentation = normalizeFullScreenStyle(presentation);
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

  const trackSidebar = (
    <View style={[styles.playerCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
      <View style={styles.trackHeaderRow}>
        <Pressable onPress={() => navigation.navigate('FullScreenMusicPlayer')}>
          <ArtworkCard
            artworkUri={session?.artworkUri ?? null}
            size={isLandscape ? 88 : 56}
            title={session?.title}
            glowColor={session?.isPlaying ? session.artworkAccentColor : null}
          />
        </Pressable>
        <View style={styles.trackInfo}>
          <Text
            style={[
              styles.sourceBadge,
              {color: session?.brandColor ?? theme.accent, fontFamily: theme.appFontFamily},
            ]}
            numberOfLines={1}>
            {session ? session.displayAppName.toUpperCase() : 'NO AUDIO PLAYING'}
          </Text>
          <Text
            style={[styles.trackTitle, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}
            numberOfLines={1}>
            {session?.title || document?.title || 'Play a song in any music app'}
          </Text>
          <Text
            style={[styles.trackArtist, {color: theme.textSecondary, fontFamily: theme.appFontFamily}]}
            numberOfLines={1}>
            {session?.artist || document?.artist || 'Spotify · Apple Music · YouTube · YT Music'}
          </Text>
        </View>
      </View>

      {session ? (
        <>
          <View style={styles.progressWrap}>
            <View style={[styles.progressTrack, {backgroundColor: theme.surfaceElevated}]}>
              <View
                style={[
                  styles.progressFill,
                  {width: `${progress * 100}%`, backgroundColor: theme.accent},
                ]}
              />
            </View>
            <View style={styles.timeRow}>
              <Text style={[styles.timeText, {color: theme.textMuted}]}>
                {formatDurationMs(positionMs)}
              </Text>
              <Text style={[styles.timeText, {color: theme.textMuted}]}>
                {formatDurationMs(session.durationMs)}
              </Text>
            </View>
          </View>
          <PlaybackControls session={session} onAction={a => sendAction(a)} compact={!isLandscape} />
          <View style={styles.statusChipsRow}>
            <AudioOutputBadge />
            <Pressable
              onPress={() => switchLyricsDisplayMode(cycleNextSyncMode(displayMode))}
              style={[styles.syncBadge, {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.accent, fontSize: 10, fontWeight: '800'}}>
                SYNC: {displayMode.toUpperCase()}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={styles.idleActions}>
          {!permissions.notificationListener ? (
            <Pressable
              onPress={() => navigation.navigate('PermissionSetup')}
              style={[styles.permBanner, {borderColor: theme.warning, backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.warning, fontWeight: '800', fontSize: 12}}>
                Enable Notification Access for automatic song detection →
              </Text>
            </Pressable>
          ) : null}
          <View style={styles.idleBtnRow}>
            <Pressable
              onPress={simulateDemoSession}
              style={[styles.smallBtn, {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>
                Test Demo Track
              </Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('LyricsSearch')}
              style={[styles.smallBtn, {borderColor: theme.accent, backgroundColor: theme.accent}]}>
              <Text style={{color: theme.onAccent, fontSize: 12, fontWeight: '800'}}>
                Search Lyrics
              </Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );

  const activeSurfacesLabels = [
    surfaces.widget.enabled ? 'Widget' : null,
    surfaces.lockscreen.enabled ? 'Lockscreen' : null,
    surfaces.notification.enabled ? 'Notification' : null,
    surfaces.floatingOverlay.enabled ? 'Overlay' : null,
  ].filter(Boolean) as string[];

  const lyricsStage = (
    <View style={[styles.lyricsPanel, {borderColor: theme.cardBorder}]}>
      <MusicVisualEffectsLayer variant="card" />
      <View style={styles.lyricsPanelTopStrip}>
        <Pressable
          onPress={() => switchLyricsDisplayMode(cycleNextSyncMode(displayMode))}
          style={[styles.miniPill, {backgroundColor: 'rgba(0,0,0,0.45)', borderColor: 'rgba(255,255,255,0.18)'}]}>
          <Text style={{color: '#FFFFFF', fontSize: 10, fontWeight: '800'}}>
            {displayMode.toUpperCase()} · {activeLyricsFontOption.shortLabel}
          </Text>
        </Pressable>
        <View style={styles.miniActions}>
          <Pressable
            testID="home-lyrics-details-icon"
            accessibilityRole="button"
            accessibilityLabel="Current Song Lyrics Details"
            onPress={() => navigation.navigate('LyricsDetails')}
            style={styles.stageIconBtn}>
            <InfoIcon size={17} color="#FFFFFF" />
          </Pressable>
          <Pressable
            testID="home-lyrics-studio-btn"
            accessibilityRole="button"
            accessibilityLabel="Lyrics Animation Studio"
            onPress={() => navigation.navigate('LyricsAnimationStudio')}
            style={styles.stageIconBtn}>
            <FontIcon size={16} color="#FFFFFF" />
          </Pressable>
          <Pressable
            testID="home-lyrics-fullscreen-btn"
            accessibilityRole="button"
            accessibilityLabel="Expand Full Screen Lyrics"
            onPress={() => navigation.navigate('FullScreenLyrics')}
            style={styles.stageIconBtn}>
            <ExpandIcon size={17} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {appFont.previewOnLyricsPage ? (
        <View style={styles.fontPreviewBanner}>
          <Text style={{color: 'rgba(255,255,255,0.72)', fontSize: 10, fontWeight: '700'}}>
            FONT PREVIEW · {activeLyricsFontOption.label} ({lyricsStyle.fontSize}px)
          </Text>
          <Text
            style={{
              color: '#FFFFFF',
              fontSize: Math.min(22, Math.max(14, lyricsStyle.fontSize * 0.72)),
              fontFamily: previewSampleFont,
            }}>
            Sing along under the neon lights
          </Text>
        </View>
      ) : null}

      <View style={styles.lyricsViewWrap}>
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
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
          paddingTop: Math.max(spacing.md, insets.top + 8),
          paddingBottom: Math.max(spacing.sm, insets.bottom + 6),
          paddingLeft: Math.max(spacing.md, insets.left + 8),
          paddingRight: Math.max(spacing.md, insets.right + 8),
        },
      ]}>
      {/* Header Bar */}
      <View style={styles.header}>
        <View style={styles.brandGroup}>
          <Text
            style={[
              styles.brand,
              {
                color: theme.textPrimary,
                fontFamily: theme.appFontFamily,
                fontSize: Math.round(24 * theme.appFontSizeScale),
              },
            ]}>
            Lyrq
          </Text>
          {activeSurfacesLabels.length > 0 ? (
            <Text style={[styles.surfaceSummary, {color: theme.textMuted}]} numberOfLines={1}>
              {activeSurfacesLabels.join(' · ')}
            </Text>
          ) : null}
        </View>
        <View style={styles.headerIcons}>
          <Pressable
            testID="home-header-details-btn"
            accessibilityRole="button"
            accessibilityLabel="Lyrics Details"
            onPress={() => navigation.navigate('LyricsDetails')}
            style={[styles.iconBtn, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <InfoIcon size={18} color={theme.textPrimary} />
          </Pressable>
          <Pressable
            testID="home-header-search-btn"
            accessibilityRole="button"
            accessibilityLabel="Search Lyrics"
            onPress={() => navigation.navigate('LyricsSearch')}
            style={[styles.iconBtn, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <SearchIcon size={18} color={theme.textPrimary} />
          </Pressable>
          <Pressable
            testID="home-header-settings-btn"
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={() => navigation.navigate('SettingsHub')}
            style={[styles.iconBtn, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <SettingsIcon size={18} color={theme.textPrimary} />
          </Pressable>
        </View>
      </View>

      {isLandscape ? (
        <View style={styles.landscapeGrid}>
          <ScrollView style={styles.landscapeLeft} contentContainerStyle={{gap: 10}}>
            {trackSidebar}
          </ScrollView>
          <View style={styles.landscapeRight}>{lyricsStage}</View>
        </View>
      ) : (
        <View style={styles.portraitBody}>
          {trackSidebar}
          <View style={styles.portraitLyrics}>{lyricsStage}</View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, gap: 10},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandGroup: {flex: 1},
  brand: {fontSize: 24, fontWeight: '900'},
  surfaceSummary: {fontSize: 10, fontWeight: '700'},
  headerIcons: {flexDirection: 'row', alignItems: 'center', gap: 8},
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portraitBody: {flex: 1, gap: 10},
  portraitLyrics: {flex: 1},
  landscapeGrid: {flex: 1, flexDirection: 'row', gap: 12},
  landscapeLeft: {width: '38%', flexGrow: 0},
  landscapeRight: {flex: 1},
  playerCard: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: 12,
    gap: 10,
  },
  trackHeaderRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
  trackInfo: {flex: 1, gap: 2},
  sourceBadge: {fontSize: 10, fontWeight: '900', letterSpacing: 1.1},
  trackTitle: {fontSize: 16, fontWeight: '800'},
  trackArtist: {fontSize: 12, fontWeight: '600'},
  progressWrap: {gap: 4},
  progressTrack: {height: 4, borderRadius: 99, overflow: 'hidden'},
  progressFill: {height: '100%'},
  timeRow: {flexDirection: 'row', justifyContent: 'space-between'},
  timeText: {fontSize: 10, fontVariant: ['tabular-nums']},
  statusChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  syncBadge: {borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4},
  idleActions: {gap: 8},
  permBanner: {borderWidth: 1, borderRadius: radii.sm, padding: 8},
  idleBtnRow: {flexDirection: 'row', gap: 8},
  smallBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingVertical: 9,
    alignItems: 'center',
  },
  lyricsPanel: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  lyricsPanelTopStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 4,
    zIndex: 4,
  },
  miniPill: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  miniActions: {flexDirection: 'row', alignItems: 'center', gap: 6},
  stageIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontPreviewBanner: {
    marginHorizontal: 12,
    marginBottom: 4,
    padding: 8,
    borderRadius: radii.sm,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    gap: 2,
    zIndex: 4,
  },
  lyricsViewWrap: {flex: 1},
});
