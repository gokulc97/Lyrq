import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {MusicSession} from '@/app/store/useMusicStore';
import {radii} from '@/core/theme/tokens';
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
        onPress={() => onAction('previous')}
        disabled={!session?.canSkipPrevious}
        style={[styles.secondaryBtn, {opacity: session?.canSkipPrevious ? 1 : 0.4}]}>
        <Text style={[styles.iconText, {color: theme.textPrimary}]}>⏮</Text>
      </Pressable>

      <Pressable
        onPress={() => onAction(isPlaying ? 'pause' : 'play')}
        disabled={!session}
        style={[
          styles.primaryBtn,
          {
            backgroundColor: theme.accent,
            borderRadius: radii.pill,
            opacity: session ? 1 : 0.4,
          },
        ]}>
        <Text style={[styles.primaryIcon, {color: theme.onAccent}]}>{isPlaying ? '⏸' : '▶'}</Text>
      </Pressable>

      <Pressable
        onPress={() => onAction('next')}
        disabled={!session?.canSkipNext}
        style={[styles.secondaryBtn, {opacity: session?.canSkipNext ? 1 : 0.4}]}>
        <Text style={[styles.iconText, {color: theme.textPrimary}]}>⏭</Text>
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
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryIcon: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
  },
  secondaryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontSize: 20,
    fontWeight: '700',
  },
  btnLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
});
