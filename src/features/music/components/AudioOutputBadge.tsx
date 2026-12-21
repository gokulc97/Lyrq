import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii} from '@/core/theme/tokens';
import {AudioOutputCategory} from '@/native/android/types';

function iconForCategory(category: AudioOutputCategory): string {
  switch (category) {
    case 'bluetooth_headphones':
    case 'bluetooth_speaker':
      return '🎧';
    case 'wired_headphones':
      return '🎵';
    case 'usb_dac':
      return '🔌';
    case 'external':
      return '🔊';
    case 'phone_speaker':
      return '🔈';
    default:
      return '🔇';
  }
}

export const AudioOutputBadge: React.FC = () => {
  const theme = useTheme();
  const show = useSettingsStore(s => s.showAudioOutputIndicator);
  const audioOutput = useSystemStore(s => s.audioOutput);

  if (!show) return null;

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: theme.surfaceElevated,
          borderColor: theme.cardBorder,
          borderRadius: radii.pill,
        },
      ]}>
      <Text style={styles.icon}>{iconForCategory(audioOutput.category)}</Text>
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          {color: audioOutput.isExternal ? theme.accent : theme.textSecondary},
        ]}>
        {audioOutput.deviceName}
        {audioOutput.bluetoothCodec ? ` · ${audioOutput.bluetoothCodec}` : ''}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    alignSelf: 'flex-start',
    maxWidth: 220,
  },
  icon: {
    fontSize: 11,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
  },
});
