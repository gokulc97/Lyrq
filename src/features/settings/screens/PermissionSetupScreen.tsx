import React, {useCallback, useEffect} from 'react';
import {AppState, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {
  DiagnosticsIcon,
  NotificationIcon,
  OverlayIcon,
  WaveformIcon,
} from '@/core/components/LyricsIcons';
import {LyrqMark} from '@/core/components/LyrqMark';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {hexWithAlpha} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {
  formatLyricsLanguageLabel,
  SUPPORTED_LYRICS_LANGUAGES,
} from '@/core/utils/syllabifier';
import {permissionService} from '@/services/permissions/permissionService';
import {
  BOXY_MONO_FONT,
  BoxyIconFrame,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '../components/BoxySettingsPrimitives';

type Props = NativeStackScreenProps<RootStackParamList, 'PermissionSetup'>;

export const PermissionSetupScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const perms = useSystemStore(s => s.permissions);
  const setPermissions = useSystemStore(s => s.setPermissions);
  const defaultLyricsLanguage = useSettingsStore(s => s.defaultLyricsLanguage);
  const updateSettings = useSettingsStore(s => s.updateSettings);

  const refresh = useCallback(async () => {
    const status = await permissionService.getStatus();
    setPermissions(status);
  }, [setPermissions]);

  useEffect(() => {
    refresh();
    const listener = AppState.addEventListener('change', status => {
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
      icon: <WaveformIcon size={18} color={theme.accent} />,
      onPress: () => permissionService.openNotificationListenerSettings(),
    },
    {
      title: 'Live notifications',
      desc: 'Read along in the notification shade.',
      granted: perms.postNotifications,
      required: false,
      icon: <NotificationIcon size={18} color={theme.accent} />,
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
      icon: <OverlayIcon size={18} color={theme.accent} />,
      onPress: () => permissionService.openOverlaySettings(),
    },
    {
      title: 'Background playback',
      desc: 'Change battery settings if Android stops updating lyrics.',
      granted: perms.batteryOptimizationExempt,
      required: false,
      icon: <DiagnosticsIcon size={18} color={theme.accent} />,
      onPress: () => permissionService.openBatteryOptimizationSettings(),
    },
  ];

  const canGoBack = navigation.canGoBack();

  const handleContinue = () => {
    const resolvedLang = defaultLyricsLanguage?.trim() || 'en';
    updateSettings({
      defaultLyricsLanguage: resolvedLang,
      onboardingCompleted: true,
    });
    if (canGoBack) {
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
      {canGoBack ? (
        <BoxyScreenHeader
          theme={theme}
          title="Music access"
          backLabel="Settings"
          onBack={() => navigation.goBack()}
          subtitle="Choose where lyrics appear. Preview or search works without granting access."
        />
      ) : (
        <View style={styles.onboardingHeader}>
          <View style={styles.brandRow}>
            <View
              style={[
                styles.brandBox,
                {
                  borderColor: hexWithAlpha(theme.accent, 0.72),
                  backgroundColor: hexWithAlpha(theme.accent, 0.08),
                },
              ]}>
              <LyrqMark size={18} color={theme.accent} />
            </View>
            <Text
              style={{
                fontFamily: BOXY_MONO_FONT,
                letterSpacing: 2.4,
                color: theme.accent,
                fontWeight: '800',
              }}>
              LYRQ
            </Text>
            <View style={{flex: 1}} />
            <Pressable
              onPress={handleContinue}
              hitSlop={12}
              style={[
                styles.skipBox,
                {borderColor: theme.cardBorder, backgroundColor: theme.surface},
              ]}>
              <Text
                style={{
                  color: theme.textPrimary,
                  fontFamily: BOXY_MONO_FONT,
                  fontWeight: '700',
                  fontSize: 11,
                }}>
                Continue →
              </Text>
            </Pressable>
          </View>
          <Text
            style={[
              styles.title,
              {color: theme.textPrimary, fontFamily: theme.appFontFamily},
            ]}>
            Follow the music.
          </Text>
          <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
            Choose where lyrics appear. You can try the preview or search without granting access.
          </Text>
          <View style={[styles.headerAccentRule, {backgroundColor: theme.accent}]} />
        </View>
      )}

      <BoxySectionHeader theme={theme} label="Permissions & Access" />

      {rows.map(item => (
        <Pressable
          key={item.title}
          disabled={item.granted}
          onPress={item.onPress}
          accessibilityRole="button"
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: item.granted ? hexWithAlpha(theme.accent, 0.55) : theme.cardBorder,
            },
          ]}>
          <BoxyIconFrame theme={theme} icon={item.icon} />
          <View style={styles.cardBody}>
            <View style={styles.rowTop}>
              <Text
                style={[
                  styles.cardTitle,
                  {color: theme.textPrimary, fontFamily: theme.appFontFamily},
                ]}>
                {item.title}
              </Text>
              <View
                style={[
                  styles.statusBadgeBox,
                  {
                    borderColor: item.granted || item.required ? theme.accent : theme.cardBorder,
                    backgroundColor: item.granted
                      ? hexWithAlpha(theme.accent, 0.14)
                      : theme.surfaceElevated,
                  },
                ]}>
                <Text
                  style={{
                    color: item.granted || item.required ? theme.accent : theme.textSecondary,
                    fontFamily: BOXY_MONO_FONT,
                    fontWeight: '800',
                    fontSize: 10.5,
                    letterSpacing: 1,
                  }}>
                  {item.granted ? 'ON' : item.required ? 'SET UP ↗' : 'OPTIONAL ↗'}
                </Text>
              </View>
            </View>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              {item.desc}
            </Text>
          </View>
        </Pressable>
      ))}

      <BoxySectionHeader theme={theme} label="Default Lyrics Language (Required)" withDivider />
      <View
        style={[
          styles.langCard,
          {backgroundColor: theme.surface, borderColor: theme.cardBorder},
        ]}>
        <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
          Selected default:{' '}
          <Text style={{color: theme.accent, fontWeight: '800'}}>
            {formatLyricsLanguageLabel(defaultLyricsLanguage)}
          </Text>
          . When a song offers multiple languages, Lyrq selects this language first and auto-downloads all available languages. You can change this anytime in Settings → Lyrics.
        </Text>
        <View style={styles.langGrid}>
          {SUPPORTED_LYRICS_LANGUAGES.map(lang => {
            const active = defaultLyricsLanguage === lang.code;
            return (
              <Pressable
                key={lang.code}
                testID={`setup-lang-${lang.code}`}
                accessibilityRole="button"
                onPress={() => updateSettings({defaultLyricsLanguage: lang.code})}
                style={[
                  styles.langChip,
                  {
                    backgroundColor: active ? theme.accent : theme.surfaceElevated,
                    borderColor: active ? theme.accent : theme.cardBorder,
                  },
                ]}>
                <Text
                  style={{
                    color: active ? theme.onAccent : theme.textPrimary,
                    fontFamily: BOXY_MONO_FONT,
                    fontSize: 11,
                    fontWeight: '800',
                  }}>
                  {lang.code.toUpperCase()} · {lang.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.footerRow}>
        <Pressable
          onPress={refresh}
          style={[
            styles.secondaryBtn,
            {borderColor: theme.cardBorder, backgroundColor: theme.surface},
          ]}>
          <Text
            style={{
              color: theme.textPrimary,
              fontFamily: BOXY_MONO_FONT,
              fontWeight: '800',
              fontSize: 12,
              letterSpacing: 0.8,
            }}>
            REFRESH
          </Text>
        </Pressable>
        <Pressable
          onPress={handleContinue}
          style={[styles.primaryBtn, {backgroundColor: theme.accent}]}>
          <Text
            style={{
              color: theme.onAccent,
              fontFamily: BOXY_MONO_FONT,
              fontWeight: '800',
              fontSize: 12,
              letterSpacing: 0.8,
            }}>
            Continue to Lyrq
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  onboardingHeader: {gap: 8, marginBottom: 4},
  brandRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  brandBox: {
    width: 32,
    height: 32,
    borderRadius: 0,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBox: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  title: {fontSize: 32, fontWeight: '900', marginTop: 6, letterSpacing: -0.5},
  headerAccentRule: {height: 2, width: '100%', marginTop: 4},
  card: {
    borderRadius: 0,
    borderWidth: 1,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardBody: {flex: 1, gap: 5},
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {fontSize: 15, fontWeight: '800', flex: 1},
  statusBadgeBox: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 11.5, lineHeight: 16},
  langCard: {
    borderRadius: 0,
    borderWidth: 1,
    padding: 13,
    gap: 10,
  },
  langGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  langChip: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  footerRow: {flexDirection: 'row', gap: 10, marginTop: 8},
  secondaryBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 0,
    borderWidth: 1,
    alignItems: 'center',
  },
  primaryBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 0,
    alignItems: 'center',
  },
});
