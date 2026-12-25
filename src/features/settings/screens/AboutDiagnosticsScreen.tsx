import React, {useCallback, useEffect, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {lyricsCacheRepository} from '@/database/repositories/LyricsCacheRepository';
import {LyrqNative} from '@/native/android/LyrqNative';
import {
  BOXY_MONO_FONT,
  BoxyCard,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '../components/BoxySettingsPrimitives';

type Props = NativeStackScreenProps<RootStackParamList, 'AboutDiagnostics'>;

export const AboutDiagnosticsScreen: React.FC<Partial<Props>> = ({navigation}) => {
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

  const refreshDiagnostics = useCallback(async () => {
    const next = await LyrqNative.getServiceDiagnostics();
    setDiagnostics(next);
  }, [setDiagnostics]);

  useEffect(() => {
    refreshDiagnostics().catch(() => {});
  }, [refreshDiagnostics]);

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
      <BoxyScreenHeader
        theme={theme}
        title="Diagnostics & Cache"
        backLabel="Settings"
        onBack={navigation ? () => navigation.goBack() : undefined}
        subtitle="Player session, active surfaces, audio route & offline cache"
      />

      <BoxySectionHeader theme={theme} label="Android Surfaces & Service" />
      <BoxyCard theme={theme} style={styles.tableCard}>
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
          last
        />
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Music & Lyrics Diagnostics" withDivider />
      <BoxyCard theme={theme} style={styles.tableCard}>
        <DiagRow label="Active Music App" value={music?.displayAppName ?? 'None'} />
        <DiagRow label="Track" value={music ? `${music.title} — ${music.artist}` : 'None'} />
        <DiagRow label="Lyrics Status" value={lyricsStatus} />
        <DiagRow label="Candidates Checked" value={String(candidatesChecked)} />
        <DiagRow label="Selected Provider" value={lyricsDoc?.provider ?? 'None'} />
        <DiagRow label="Sync Level" value={lyricsDoc?.syncLevel ?? '—'} />
        <DiagRow label="Cached Lyrics" value={`${cacheCount} tracks`} last />
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Audio Output" withDivider />
      <BoxyCard theme={theme} style={styles.tableCard}>
        <DiagRow label="Output Device" value={system.audioOutput.deviceName} />
        <DiagRow label="Connection" value={system.audioOutput.connectionType ?? '—'} />
        <DiagRow
          label="Bluetooth Codec"
          value={system.audioOutput.bluetoothCodec ?? 'N/A'}
          last
        />
      </BoxyCard>

      <Pressable
        onPress={refreshDiagnostics}
        style={[
          styles.btn,
          {backgroundColor: theme.accent, borderColor: theme.accent},
        ]}>
        <Text
          style={{
            color: theme.onAccent,
            fontFamily: BOXY_MONO_FONT,
            fontWeight: '800',
            fontSize: 12,
            letterSpacing: 1,
          }}>
          REFRESH LIVE SNAPSHOT
        </Text>
      </Pressable>

      <Pressable
        onPress={handleClearCache}
        style={[
          styles.btn,
          {backgroundColor: theme.surface, borderColor: theme.danger},
        ]}>
        <Text
          style={{
            color: theme.danger,
            fontFamily: BOXY_MONO_FONT,
            fontWeight: '800',
            fontSize: 12,
            letterSpacing: 1,
          }}>
          CLEAR OFFLINE LYRICS CACHE
        </Text>
      </Pressable>
    </ScrollView>
  );
};

const DiagRow: React.FC<{label: string; value: string; last?: boolean}> = ({
  label,
  value,
  last = false,
}) => {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.row,
        !last && {borderBottomWidth: 1, borderBottomColor: theme.cardBorder},
      ]}>
      <Text
        style={{
          color: theme.textSecondary,
          fontFamily: BOXY_MONO_FONT,
          fontSize: 12,
        }}>
        {label}
      </Text>
      <Text
        numberOfLines={2}
        style={{
          color: theme.textPrimary,
          fontFamily: BOXY_MONO_FONT,
          fontSize: 12,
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
  tableCard: {padding: 0, gap: 0},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  btn: {
    borderRadius: 0,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
});
