import React, {useEffect, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {lyricsCacheRepository} from '@/database/repositories/LyricsCacheRepository';
import {LyrqNative} from '@/native/android/LyrqNative';

export const AboutDiagnosticsScreen: React.FC = () => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const system = useSystemStore();
  const music = useMusicStore(s => s.session);
  const lyricsDoc = useLyricsStore(s => s.document);
  const lyricsStatus = useLyricsStore(s => s.searchStatus);
  const candidatesChecked = useLyricsStore(s => s.candidatesChecked);
  const diag = system.diagnostics;
  const setDiagnostics = useSystemStore(s => s.setDiagnostics);
  const [cacheCount, setCacheCount] = useState(() => lyricsCacheRepository.count());

  const refreshDiagnostics = async () => {
    const next = await LyrqNative.getServiceDiagnostics();
    setDiagnostics(next);
  };

  useEffect(() => {
    refreshDiagnostics().catch(() => {});
  }, []);

  const handleClearCache = () => {
    lyricsCacheRepository.clearAll();
    setCacheCount(0);
  };

  return (
    <ScrollView
      style={[styles.container, {backgroundColor: theme.background}]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(42, insets.top + 12),
          paddingBottom: Math.max(40, insets.bottom + 20),
          paddingLeft: Math.max(spacing.lg, insets.left + spacing.md),
          paddingRight: Math.max(spacing.lg, insets.right + spacing.md),
        },
      ]}>
      <Text style={[styles.heading, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
        Lyrq Diagnostics
      </Text>

      <Text style={[styles.section, {color: theme.textMuted}]}>ANDROID SURFACES & SERVICE</Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <DiagRow
          label="Native Bridge"
          value={LyrqNative.isNativeAvailable ? 'Android Kotlin' : 'Mock Dev Adapter'}
        />
        <DiagRow
          label="Background Service"
          value={diag?.isBackgroundServiceRunning ? 'Running' : 'Stopped'}
        />
        <DiagRow
          label="Floating Overlay"
          value={diag?.isFloatingOverlayRunning ? 'Active' : 'Inactive'}
        />
        <DiagRow label="Active Home Widgets" value={String(diag?.activeWidgetCount ?? 0)} />
        <DiagRow
          label="Notification Listener"
          value={system.permissions.listenerConnected ? 'Connected' : 'Disconnected'}
        />
      </View>

      <Text style={[styles.section, {color: theme.textMuted}]}>MUSIC & LYRICS DIAGNOSTICS</Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <DiagRow label="Active Music App" value={music?.displayAppName ?? 'None'} />
        <DiagRow label="Track" value={music ? `${music.title} — ${music.artist}` : 'None'} />
        <DiagRow label="Lyrics Status" value={lyricsStatus} />
        <DiagRow label="Candidates Checked" value={String(candidatesChecked)} />
        <DiagRow label="Selected Provider" value={lyricsDoc?.provider ?? 'None'} />
        <DiagRow label="Sync Level" value={lyricsDoc?.syncLevel ?? '—'} />
        <DiagRow label="Cached Lyrics" value={`${cacheCount} tracks`} />
      </View>

      <Text style={[styles.section, {color: theme.textMuted}]}>AUDIO OUTPUT</Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <DiagRow label="Output Device" value={system.audioOutput.deviceName} />
        <DiagRow label="Connection" value={system.audioOutput.connectionType ?? '—'} />
        <DiagRow
          label="Bluetooth Codec"
          value={system.audioOutput.bluetoothCodec ?? 'N/A'}
        />
      </View>

      <Pressable
        onPress={refreshDiagnostics}
        style={[styles.btn, {backgroundColor: theme.accent, borderColor: theme.accent}]}>
        <Text style={{color: theme.onAccent, fontWeight: '800'}}>Refresh Live Snapshot</Text>
      </Pressable>

      <Pressable
        onPress={handleClearCache}
        style={[styles.btn, {backgroundColor: theme.surfaceElevated, borderColor: theme.danger}]}>
        <Text style={{color: theme.danger, fontWeight: '800'}}>Clear Offline Lyrics Cache</Text>
      </Pressable>
    </ScrollView>
  );
};

const DiagRow: React.FC<{label: string; value: string}> = ({label, value}) => {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={{color: theme.textSecondary, fontSize: 13}}>{label}</Text>
      <Text
        numberOfLines={2}
        style={{
          color: theme.textPrimary,
          fontSize: 13,
          fontWeight: '700',
          flexShrink: 1,
          textAlign: 'right',
          marginLeft: 12,
        }}>
        {value}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  heading: {fontSize: 24, fontWeight: '900'},
  section: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 6},
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 10},
  row: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  btn: {borderWidth: 1, borderRadius: radii.pill, paddingVertical: 14, alignItems: 'center'},
});
