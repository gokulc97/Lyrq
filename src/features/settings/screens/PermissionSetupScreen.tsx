import React, {useCallback, useEffect} from 'react';
import {LyrqMark} from '@/core/components/LyrqMark';
import {AppState, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {permissionService} from '@/services/permissions/permissionService';

type Props = NativeStackScreenProps<RootStackParamList, 'PermissionSetup'>;

export const PermissionSetupScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const perms = useSystemStore((s) => s.permissions);
  const setPermissions = useSystemStore((s) => s.setPermissions);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const refresh = useCallback(async () => {
    const status = await permissionService.getStatus();
    setPermissions(status);
  }, [setPermissions]);

  useEffect(() => {
    refresh();
    const listener = AppState.addEventListener('change', (status) => {
      if (status === 'active') refresh();
    });
    return () => listener.remove();
  }, [refresh]);

  const rows = [
    {
      title: 'Detect songs',
      desc: 'Allow notification access so Lyrq can see your music player. Automatic search sends the song title and artist to lyrics providers.',
      granted: perms.notificationListener,
      required: true,
      onPress: () => permissionService.openNotificationListenerSettings(),
    },
    {
      title: 'Live notifications',
      desc: 'Read along in the notification shade.',
      granted: perms.postNotifications,
      required: false,
      onPress: async () => {
        await permissionService.requestPostNotificationsPermission();
        refresh();
      },
    },
    {
      title: 'Floating lyrics',
      desc: 'Keep a small lyric window above other apps.',
      granted: perms.overlayPermission,
      required: false,
      onPress: () => permissionService.openOverlaySettings(),
    },
    {
      title: 'Background playback',
      desc: 'Change battery settings if Android stops updating lyrics.',
      granted: perms.batteryOptimizationExempt,
      required: false,
      onPress: () => permissionService.openBatteryOptimizationSettings(),
    },
  ];

  const handleContinue = () => {
    updateSettings({onboardingCompleted: true});
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.replace('HomeLyrics');
    }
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
      ]}
    >
      <View style={styles.rowTop}>
        <LyrqMark size={25} color={theme.accent} />
        <Text style={{fontFamily: theme.appFontFamily, letterSpacing: 2, color: theme.accent}}>
          LYRQ
        </Text>
        <View style={{flex: 1}} />
        <Pressable onPress={handleContinue} hitSlop={12}>
          <Text style={{color: theme.textSecondary, fontWeight: '700'}}>Continue →</Text>
        </Pressable>
      </View>
      <Text style={[styles.title, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
        Follow the music.
      </Text>
      <Text style={[styles.sub, {color: theme.textSecondary}]}>
        Choose where lyrics appear. You can try the preview or search without granting access.
      </Text>

      {rows.map((item) => (
        <Pressable
          key={item.title}
          disabled={item.granted}
          onPress={item.onPress}
          accessibilityRole="button"
          style={[styles.card, {borderColor: theme.cardBorder}]}
        >
          <View style={styles.rowTop}>
            <Text
              style={[
                styles.cardTitle,
                {color: theme.textPrimary, fontFamily: theme.appFontFamily},
              ]}
            >
              {item.title}
            </Text>
            <Text
              style={{
                color: item.granted || item.required ? theme.accent : theme.textSecondary,
                fontWeight: '800',
                fontSize: 11,
                letterSpacing: 1,
              }}
            >
              {item.granted ? 'ON' : item.required ? 'SET UP  ↗' : 'OPTIONAL  ↗'}
            </Text>
          </View>
          <Text style={[styles.cardDesc, {color: theme.textSecondary}]}>{item.desc}</Text>
        </Pressable>
      ))}

      <View style={styles.footerRow}>
        <Pressable onPress={refresh} style={[styles.secondaryBtn, {borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Refresh</Text>
        </Pressable>
        <Pressable
          onPress={handleContinue}
          style={[styles.primaryBtn, {backgroundColor: theme.accent}]}
        >
          <Text style={{color: theme.onAccent, fontWeight: '800'}}>Continue to Lyrq</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 14},
  title: {fontSize: 34, marginTop: 14, letterSpacing: -1.4},
  sub: {fontSize: 15, lineHeight: 22},
  card: {borderTopWidth: 1, paddingVertical: 12, gap: 5},
  rowTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8},
  cardTitle: {fontSize: 15, fontWeight: '800', flex: 1},
  cardDesc: {fontSize: 13, lineHeight: 18},
  btn: {paddingVertical: 10, borderRadius: radii.sm, alignItems: 'center', marginTop: 4},
  btnText: {fontSize: 13, fontWeight: '800'},
  footerRow: {flexDirection: 'row', gap: 12, marginTop: 8},
  secondaryBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: radii.sm,
    borderWidth: 1,
    alignItems: 'center',
  },
  primaryBtn: {flex: 1, paddingVertical: 14, borderRadius: radii.sm, alignItems: 'center'},
});
