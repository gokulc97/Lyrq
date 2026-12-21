import React, {useCallback, useEffect} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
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
  const perms = useSystemStore(s => s.permissions);
  const setPermissions = useSystemStore(s => s.setPermissions);
  const updateSettings = useSettingsStore(s => s.updateSettings);

  const refresh = useCallback(async () => {
    const status = await permissionService.getStatus();
    setPermissions(status);
  }, [setPermissions]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const rows = [
    {
      title: 'Notification Access (Required for Live Music)',
      desc: 'Allows Lyrq to read active playback from Spotify, Apple Music, YouTube, and YouTube Music.',
      granted: perms.notificationListener,
      required: true,
      onPress: () => permissionService.openNotificationListenerSettings(),
    },
    {
      title: 'Post Notifications (Android 13+)',
      desc: 'Allows Lyrq to show live synchronized lyrics inside the Notification Panel while audio plays.',
      granted: perms.postNotifications,
      required: false,
      onPress: async () => {
        await permissionService.requestPostNotificationsPermission();
        refresh();
      },
    },
    {
      title: 'Display Over Other Apps',
      desc: 'Required for the Floating Lyrics Pill overlay when watching YouTube or browsing other apps.',
      granted: perms.overlayPermission,
      required: false,
      onPress: () => permissionService.openOverlaySettings(),
    },
    {
      title: 'Battery Optimization Exemption',
      desc: 'Keeps Widget, Lockscreen, and Notification lyrics responsive without background kills.',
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
      ]}>
      <Text style={[styles.title, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
        Permissions & Setup
      </Text>
      <Text style={[styles.sub, {color: theme.textSecondary, fontFamily: theme.appFontFamily}]}>
        Grant access for live song detection and Android lyric surfaces.
      </Text>

      {rows.map(item => (
        <View
          key={item.title}
          style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <View style={styles.rowTop}>
            <Text style={[styles.cardTitle, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
              {item.title}
            </Text>
            <Text
              style={{
                color: item.granted ? theme.success : item.required ? theme.warning : theme.textMuted,
                fontWeight: '800',
                fontSize: 11,
              }}>
              {item.granted ? 'GRANTED' : item.required ? 'REQUIRED' : 'OPTIONAL'}
            </Text>
          </View>
          <Text style={[styles.cardDesc, {color: theme.textSecondary}]}>{item.desc}</Text>
          {!item.granted && (
            <Pressable
              onPress={item.onPress}
              style={[styles.btn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={[styles.btnText, {color: theme.accent}]}>Grant / Open Settings</Text>
            </Pressable>
          )}
        </View>
      ))}

      <View style={styles.footerRow}>
        <Pressable
          onPress={refresh}
          style={[styles.secondaryBtn, {borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Refresh</Text>
        </Pressable>
        <Pressable
          onPress={handleContinue}
          style={[styles.primaryBtn, {backgroundColor: theme.accent}]}>
          <Text style={{color: theme.onAccent, fontWeight: '800'}}>Continue to Lyrq</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 14},
  title: {fontSize: 26, fontWeight: '900'},
  sub: {fontSize: 14},
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 8},
  rowTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8},
  cardTitle: {fontSize: 15, fontWeight: '800', flex: 1},
  cardDesc: {fontSize: 13, lineHeight: 18},
  btn: {paddingVertical: 10, borderRadius: radii.sm, alignItems: 'center', marginTop: 4},
  btnText: {fontSize: 13, fontWeight: '800'},
  footerRow: {flexDirection: 'row', gap: 12, marginTop: 8},
  secondaryBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
  },
  primaryBtn: {flex: 1, paddingVertical: 14, borderRadius: radii.pill, alignItems: 'center'},
});
