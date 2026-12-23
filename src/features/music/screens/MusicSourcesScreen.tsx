import React, {useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {KNOWN_MUSIC_APPS} from '@/core/constants/musicApps';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {
  BOXY_MONO_FONT,
  BoxyCard,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '@/features/settings/components/BoxySettingsPrimitives';
import {syncProviderCredentialsFromSettings} from '../services/musicSessionService';

type Props = NativeStackScreenProps<RootStackParamList, 'MusicSources'>;

export const MusicSourcesScreen: React.FC<Partial<Props>> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const liriqoEndpointStored = useSettingsStore(s => s.liriqoEndpoint);
  const customEndpoint = useSettingsStore(s => s.customLyricsEndpoint);
  const customKey = useSettingsStore(s => s.customLyricsApiKey);
  const geniusToken = useSettingsStore(s => s.geniusApiToken);
  const updateSettings = useSettingsStore(s => s.updateSettings);

  const [liriqoUrl, setLiriqoUrl] = useState(liriqoEndpointStored);
  const [endpoint, setEndpoint] = useState(customEndpoint);
  const [apiKey, setApiKey] = useState(customKey);
  const [genius, setGenius] = useState(geniusToken);
  const [savedMsg, setSavedMsg] = useState('');

  const handleSave = () => {
    updateSettings({
      liriqoEndpoint: liriqoUrl.trim(),
      customLyricsEndpoint: endpoint.trim(),
      customLyricsApiKey: apiKey.trim(),
      geniusApiToken: genius.trim(),
    });
    syncProviderCredentialsFromSettings();
    setSavedMsg('Provider configuration saved.');
  };

  const apps = Object.values(KNOWN_MUSIC_APPS);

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
        title="Sources"
        backLabel="Lyrics"
        onBack={navigation ? () => navigation.goBack() : undefined}
        subtitle="Supported Android players & external lyrics APIs"
      />

      <BoxySectionHeader theme={theme} label="Supported Music Players" />
      <BoxyCard theme={theme} style={styles.listCard}>
        {apps.map((app, index) => (
          <View
            key={app.packageName}
            style={[
              styles.appRow,
              index < apps.length - 1 && {
                borderBottomWidth: 1,
                borderBottomColor: theme.cardBorder,
              },
            ]}>
            <View style={[styles.squareDot, {backgroundColor: app.brandColor}]} />
            <Text style={{color: theme.textPrimary, fontWeight: '800', flex: 1}}>
              {app.displayName}
            </Text>
            <Text
              style={{
                color: theme.textMuted,
                fontFamily: BOXY_MONO_FONT,
                fontSize: 10.5,
              }}>
              {app.packageName}
            </Text>
          </View>
        ))}
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="External Lyrics Providers" withDivider />
      <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
        LRCLIB, NetEase (YRC/LRC), and Lyrics.ovh are active automatically. Configure
        self-hosted LiriQo, forced-alignment, or Genius credentials below:
      </Text>

      <BoxyCard theme={theme}>
        <TextInput
          value={liriqoUrl}
          onChangeText={setLiriqoUrl}
          placeholder="Self-Hosted LiriQo URL (https://your-liriqo-server)"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              borderColor: theme.cardBorder,
            },
          ]}
        />
        <TextInput
          value={endpoint}
          onChangeText={setEndpoint}
          placeholder="Custom Lyrics / Alignment API URL (https://...)"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              borderColor: theme.cardBorder,
            },
          ]}
        />
        <TextInput
          value={apiKey}
          onChangeText={setApiKey}
          placeholder="Custom Provider Bearer Key (optional)"
          placeholderTextColor={theme.textMuted}
          secureTextEntry
          style={[
            styles.input,
            {
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              borderColor: theme.cardBorder,
            },
          ]}
        />
        <TextInput
          value={genius}
          onChangeText={setGenius}
          placeholder="Genius API Access Token (optional, metadata only)"
          placeholderTextColor={theme.textMuted}
          secureTextEntry
          style={[
            styles.input,
            {
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              borderColor: theme.cardBorder,
            },
          ]}
        />

        <Pressable
          onPress={handleSave}
          style={[styles.saveBtn, {backgroundColor: theme.accent}]}>
          <Text
            style={{
              color: theme.onAccent,
              fontFamily: BOXY_MONO_FONT,
              fontWeight: '800',
              fontSize: 12,
              letterSpacing: 1,
            }}>
            SAVE PROVIDER CREDENTIALS
          </Text>
        </Pressable>
        {savedMsg ? (
          <Text
            style={{
              color: theme.success,
              fontFamily: BOXY_MONO_FONT,
              fontWeight: '700',
              fontSize: 12,
            }}>
            {savedMsg}
          </Text>
        ) : null}
      </BoxyCard>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  listCard: {padding: 0, gap: 0},
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  squareDot: {width: 10, height: 10, borderRadius: 0},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 11.5, lineHeight: 17},
  input: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontFamily: BOXY_MONO_FONT,
    fontSize: 12.5,
  },
  saveBtn: {borderRadius: 0, paddingVertical: 13, alignItems: 'center', marginTop: 2},
});
