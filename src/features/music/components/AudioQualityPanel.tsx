import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useSystemStore} from '@/app/store/useSystemStore';
import {radii, spacing} from '@/core/theme/tokens';
import {useTheme} from '@/core/theme/ThemeContext';

function formatSampleRate(hz?: number | null): string {
  if (!hz || hz <= 0) return 'Unavailable';
  const khz = hz / 1000;
  return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
}

/**
 * Collapsible Audiophile Audio Quality Panel.
 * Truthfully displays source quality (unavailable when MediaSession does not expose it),
 * active output route, and negotiated Bluetooth codec / PCM capabilities.
 */
export const AudioQualityPanel: React.FC<{defaultExpanded?: boolean}> = ({
  defaultExpanded = false,
}) => {
  const theme = useTheme();
  const audio = useSystemStore(s => s.audioOutput);
  const [expanded, setExpanded] = useState(defaultExpanded);

  const codecChip = audio.bluetoothCodec
    ? `${audio.bluetoothCodec}${audio.sampleRateHz ? ` · ${formatSampleRate(audio.sampleRateHz)}` : ''}`
    : audio.connectionType || 'Audio Output';

  const outputFormat = [
    audio.bitsPerSample ? `${audio.bitsPerSample}-bit` : null,
    audio.sampleRateHz ? formatSampleRate(audio.sampleRateHz) : null,
    audio.channelMode || null,
  ]
    .filter(Boolean)
    .join(' · ');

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
      <Pressable onPress={() => setExpanded(e => !e)} style={styles.headerRow}>
        <Text style={[styles.title, {color: theme.textMuted}]}>AUDIO QUALITY</Text>
        <View style={styles.headerRight}>
          <Text style={[styles.chipText, {color: theme.accent}]}>{codecChip}</Text>
          <Text style={{color: theme.textSecondary, fontSize: 12}}>{expanded ? '▲' : '▼'}</Text>
        </View>
      </Pressable>

      {expanded && (
        <View style={styles.details}>
          <DetailRow label="Source Quality" value="Source quality unavailable (MediaSession)" />
          <DetailRow label="Output Device" value={audio.deviceName} highlight={audio.isExternal} />
          <DetailRow
            label="Connection"
            value={
              audio.bluetoothCodec
                ? `Bluetooth · ${audio.bluetoothCodec} (${audio.codecStateLabel ?? 'Negotiated'})`
                : audio.connectionType || 'Built-in'
            }
          />
          <DetailRow label="Output Format" value={outputFormat || 'Unavailable'} />
          <DetailRow
            label="Delivery Path"
            value={audio.isLossyBluetooth ? 'Lossy Bluetooth A2DP' : 'Direct / Wired PCM'}
          />
          <DetailRow
            label="Transfer Rate"
            value={audio.transferBitrateNote || 'Unavailable via Android AudioManager'}
          />
        </View>
      )}
    </View>
  );
};

const DetailRow: React.FC<{label: string; value: string; highlight?: boolean}> = ({
  label,
  value,
  highlight,
}) => {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={{color: theme.textSecondary, fontSize: 12}}>{label}</Text>
      <Text
        numberOfLines={1}
        style={{
          color: highlight ? theme.accent : theme.textPrimary,
          fontSize: 12,
          fontWeight: '700',
          flexShrink: 1,
          textAlign: 'right',
          marginLeft: 10,
        }}>
        {value}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  details: {
    gap: 6,
    paddingTop: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
