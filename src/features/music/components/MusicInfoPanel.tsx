import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {MusicSession} from '@/app/store/useMusicStore';
import {radii, spacing} from '@/core/theme/tokens';
import {useTheme} from '@/core/theme/ThemeContext';
import {LyricsDocument} from '@/features/lyrics/models/lyrics';

interface MusicInfoPanelProps {
  session: MusicSession | null;
  lyrics: LyricsDocument | null;
}

export const MusicInfoPanel: React.FC<MusicInfoPanelProps> = ({session, lyrics}) => {
  const theme = useTheme();
  if (!session) return null;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.cardBorder,
          borderRadius: radii.md,
        },
      ]}>
      <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>TRACK DETAILS</Text>
      <View style={styles.row}>
        <Text style={[styles.label, {color: theme.textSecondary}]}>Source App</Text>
        <Text style={[styles.value, {color: session.brandColor}]}>{session.displayAppName}</Text>
      </View>
      <View style={styles.row}>
        <Text style={[styles.label, {color: theme.textSecondary}]}>Album</Text>
        <Text style={[styles.value, {color: theme.textPrimary}]} numberOfLines={1}>
          {session.album || 'Unknown Album'}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={[styles.label, {color: theme.textSecondary}]}>Lyrics Provider</Text>
        <Text style={[styles.value, {color: theme.textPrimary}]}>
          {lyrics ? lyrics.provider.toUpperCase() : 'None'}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={[styles.label, {color: theme.textSecondary}]}>Sync Quality</Text>
        <Text style={[styles.value, {color: theme.accent}]}>
          {lyrics ? `${lyrics.syncLevel.toUpperCase()} (${Math.round(lyrics.confidence * 100)}%)` : '—'}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: spacing.md,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  label: {
    fontSize: 13,
  },
  value: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
  },
});
