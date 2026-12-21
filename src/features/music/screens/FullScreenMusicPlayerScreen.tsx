import React from 'react';
import {Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {formatDurationMs} from '@/core/utils/formatTime';
import {ArtworkCard} from '../components/ArtworkCard';
import {AudioOutputBadge} from '../components/AudioOutputBadge';
import {AudioQualityPanel} from '../components/AudioQualityPanel';
import {MusicInfoPanel} from '../components/MusicInfoPanel';
import {PlaybackControls} from '../components/PlaybackControls';

type Props = NativeStackScreenProps<RootStackParamList, 'FullScreenMusicPlayer'>;

export const FullScreenMusicPlayerScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const {width, height} = useWindowDimensions();
  const session = useMusicStore(s => s.session);
  const positionMs = useMusicStore(s => s.interpolatedPositionMs);
  const sendAction = useMusicStore(s => s.sendAction);
  const lyrics = useLyricsStore(s => s.document);

  const isLandscape = width > height;
  const availableHeight = Math.max(200, height - insets.top - insets.bottom - 72);
  const availableWidth = Math.max(260, width - insets.left - insets.right - spacing.lg * 2);

  const artworkSize = isLandscape
    ? Math.round(Math.max(132, Math.min(availableHeight * 0.62, availableWidth * 0.34, 280)))
    : Math.round(Math.max(160, Math.min(availableWidth * 0.62, availableHeight * 0.36, 260)));

  const progress =
    session && session.durationMs > 0 ? Math.min(1, positionMs / session.durationMs) : 0;

  const detailsContent = (
    <>
      <Text style={[styles.appName, {color: session?.brandColor ?? theme.accent}]}>
        {session ? session.displayAppName.toUpperCase() : 'NO ACTIVE SESSION'}
      </Text>
      <Text style={[styles.title, {color: theme.textPrimary}]} numberOfLines={2}>
        {session?.title || 'Play music in Spotify or Apple Music'}
      </Text>
      <Text style={[styles.artist, {color: theme.textSecondary}]} numberOfLines={1}>
        {session?.artist || 'Waiting for MediaSession…'}
      </Text>
      <AudioOutputBadge />

      <View style={styles.progressWrap}>
        <View style={[styles.track, {backgroundColor: theme.surfaceElevated}]}>
          <View style={[styles.fill, {width: `${progress * 100}%`, backgroundColor: theme.accent}]} />
        </View>
        <View style={styles.timeRow}>
          <Text style={[styles.time, {color: theme.textMuted}]}>{formatDurationMs(positionMs)}</Text>
          <Text style={[styles.time, {color: theme.textMuted}]}>
            {formatDurationMs(session?.durationMs ?? 0)}
          </Text>
        </View>
      </View>

      <PlaybackControls session={session} onAction={a => sendAction(a)} />
      <AudioQualityPanel defaultExpanded />
      <MusicInfoPanel session={session} lyrics={lyrics} />
    </>
  );

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
          paddingTop: Math.max(spacing.md, insets.top + spacing.sm),
          paddingLeft: Math.max(spacing.lg, insets.left + spacing.md),
          paddingRight: Math.max(spacing.lg, insets.right + spacing.md),
        },
      ]}>
      {/* Fixed top navigation header */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={12}
          style={styles.navButton}>
          <Text style={[styles.navText, {color: theme.textSecondary}]}>← Back</Text>
        </Pressable>
        <Pressable
          onPress={() => navigation.navigate('FullScreenLyrics')}
          hitSlop={12}
          style={styles.navButton}>
          <Text style={[styles.navText, {color: theme.accent}]}>Lyrics →</Text>
        </Pressable>
      </View>

      {isLandscape ? (
        <View style={styles.landscapeBody}>
          <View style={styles.leftColumn}>
            <ArtworkCard
              artworkUri={session?.artworkUri ?? null}
              size={artworkSize}
              title={session?.title}
              glowColor={session?.isPlaying ? session.artworkAccentColor : null}
            />
          </View>

          <ScrollView
            style={styles.rightScroll}
            contentContainerStyle={[
              styles.rightScrollContent,
              {paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.lg)},
            ]}
            showsVerticalScrollIndicator>
            {detailsContent}
          </ScrollView>
        </View>
      ) : (
        <ScrollView
          style={styles.portraitScroll}
          contentContainerStyle={[
            styles.portraitScrollContent,
            {paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.lg)},
          ]}
          showsVerticalScrollIndicator>
          <View style={styles.portraitArtworkWrap}>
            <ArtworkCard
              artworkUri={session?.artworkUri ?? null}
              size={artworkSize}
              title={session?.title}
              glowColor={session?.isPlaying ? session.artworkAccentColor : null}
            />
          </View>
          {detailsContent}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: spacing.sm,
  },
  navButton: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  navText: {
    fontSize: 15,
    fontWeight: '700',
  },
  landscapeBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 24,
  },
  leftColumn: {
    width: '40%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  rightScroll: {
    flex: 1,
  },
  rightScrollContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    gap: 12,
    paddingTop: spacing.xs,
  },
  portraitScroll: {
    flex: 1,
  },
  portraitScrollContent: {
    flexGrow: 1,
    gap: 12,
    paddingTop: spacing.sm,
  },
  portraitArtworkWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  appName: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
  },
  artist: {
    fontSize: 16,
    fontWeight: '600',
  },
  progressWrap: {
    gap: 6,
    marginVertical: 4,
  },
  track: {
    height: 5,
    borderRadius: 99,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  time: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
});
