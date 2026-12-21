import React, {useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {KNOWN_MUSIC_APPS} from '@/core/constants/musicApps';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {syncProviderCredentialsFromSettings} from '../services/musicSessionService';

export const MusicSourcesScreen: React.FC = () => {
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
        Music & Lyrics Sources
      </Text>

      <Text style={[styles.section, {color: theme.textMuted}]}>SUPPORTED MUSIC PLAYERS</Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        {Object.values(KNOWN_MUSIC_APPS).map(app => (
          <View key={app.packageName} style={styles.appRow}>
            <View style={[styles.dot, {backgroundColor: app.brandColor}]} />
            <Text style={{color: theme.textPrimary, fontWeight: '700', flex: 1}}>
              {app.displayName}
            </Text>
            <Text style={{color: theme.textMuted, fontSize: 11}}>{app.packageName}</Text>
          </View>
        ))}
      </View>

      <Text style={[styles.section, {color: theme.textMuted}]}>EXTERNAL LYRICS PROVIDERS</Text>
      <Text style={{color: theme.textSecondary, fontSize: 13}}>
        LRCLIB, NetEase (YRC/LRC), and Lyrics.ovh are enabled automatically. Configure a
        self-hosted LiriQo instance (for native syllable/TTML lyrics) or custom alignment server below.
      </Text>

      <TextInput
        value={liriqoUrl}
        onChangeText={setLiriqoUrl}
        placeholder="Self-Hosted LiriQo URL (https://your-liriqo-server)"
        placeholderTextColor={theme.textMuted}
        style={[styles.input, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
      />
      <TextInput
        value={endpoint}
        onChangeText={setEndpoint}
        placeholder="Custom Lyrics / Alignment API URL (https://...)"
        placeholderTextColor={theme.textMuted}
        style={[styles.input, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
      />
      <TextInput
        value={apiKey}
        onChangeText={setApiKey}
        placeholder="Custom Provider Bearer Key (optional)"
        placeholderTextColor={theme.textMuted}
        secureTextEntry
        style={[styles.input, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
      />
      <TextInput
        value={genius}
        onChangeText={setGenius}
        placeholder="Genius API Access Token (optional, metadata only)"
        placeholderTextColor={theme.textMuted}
        secureTextEntry
        style={[styles.input, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
      />

      <Pressable
        onPress={handleSave}
        style={[styles.saveBtn, {backgroundColor: theme.accent, borderRadius: radii.pill}]}>
        <Text style={{color: theme.onAccent, fontWeight: '800'}}>Save Provider Credentials</Text>
      </Pressable>
      {savedMsg ? <Text style={{color: theme.success, fontWeight: '700'}}>{savedMsg}</Text> : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  heading: {fontSize: 24, fontWeight: '900'},
  section: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 6},
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 10},
  appRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  dot: {width: 10, height: 10, borderRadius: 5},
  input: {borderWidth: 1, borderRadius: radii.md, paddingHorizontal: 14, paddingVertical: 12},
  saveBtn: {paddingVertical: 14, alignItems: 'center'},
});
