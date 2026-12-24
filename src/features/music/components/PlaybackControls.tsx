import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {MusicSession} from '@/app/store/useMusicStore';
import {
  NextTrackIcon,
  PauseBarsIcon,
  PlayTriangleIcon,
  PreviousTrackIcon,
} from '@/core/components/LyricsIcons';
import {computeContrastRatio} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {MediaTransportAction} from '@/native/android/types';

interface PlaybackControlsProps {
  session: MusicSession | null;
  onAction: (action: MediaTransportAction) => void;
  compact?: boolean;
}

export const PlaybackControls: React.FC<PlaybackControlsProps> = ({
  session,
  onAction,
  compact = false,
}) => {
  const theme = useTheme();
  const isPlaying = Boolean(session?.isPlaying);
  const ink = computeContrastRatio(theme.accent, '#101110') > 4 ? '#101110' : '#FFFFFF';

  return (
    <View style={styles.row}>
      {!compact && (
        <Pressable
          onPress={() => onAction('seekBackward')}
          disabled={!session?.canSeek}
          style={[styles.secondaryBtn, {opacity: session?.canSeek ? 1 : 0.4}]}>
          <Text style={[styles.btnLabel, {color: theme.textSecondary}]}>-10s</Text>
        </Pressable>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous track"
        onPress={() => onAction('previous')}
        disabled={!session?.canSkipPrevious}
        style={[styles.secondaryBtn, {opacity: session?.canSkipPrevious ? 1 : 0.4}]}>
        <PreviousTrackIcon size={21} color={theme.textPrimary} />
      </Pressable>

      <Pressable
        testID="details-playback-playpause-btn"
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
        onPress={() => onAction(isPlaying ? 'pause' : 'play')}
        disabled={!session}
        style={[
          styles.primaryBtn,
          {
            backgroundColor: theme.accent,
            borderRadius: 0,
            opacity: session ? 1 : 0.4,
          },
        ]}>
        {isPlaying ? (
          <PauseBarsIcon size={24} color={ink} />
        ) : (
          <PlayTriangleIcon size={23} color={ink} />
        )}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next track"
        onPress={() => onAction('next')}
        disabled={!session?.canSkipNext}
        style={[styles.secondaryBtn, {opacity: session?.canSkipNext ? 1 : 0.4}]}>
        <NextTrackIcon size={21} color={theme.textPrimary} />
      </Pressable>

      {!compact && (
        <Pressable
          onPress={() => onAction('seekForward')}
          disabled={!session?.canSeek}
          style={[styles.secondaryBtn, {opacity: session?.canSeek ? 1 : 0.4}]}>
          <Text style={[styles.btnLabel, {color: theme.textSecondary}]}>+10s</Text>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  primaryBtn: {
    width: 50,
    height: 50,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
});
