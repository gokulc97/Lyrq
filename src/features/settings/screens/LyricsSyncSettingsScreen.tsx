import React, {useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {hexWithAlpha} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {SyncPreferenceMode} from '@/core/types';
import {resolveEffectiveDisplayMode} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {lyricsDownloadService} from '@/features/lyrics/services/lyricsDownloadService';
import {
  BOXY_MONO_FONT,
  BoxyCard,
  BoxyScreenHeader,
  BoxySectionHeader,
  BoxyStepperButtons,
  boxySwitchProps,
} from '../components/BoxySettingsPrimitives';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsSyncSettings'>;

const SYNC_MODE_OPTIONS: Array<{
  id: SyncPreferenceMode;
  label: string;
  desc: string;
}> = [
  {
    id: 'auto_best',
    label: 'Auto (Most Detailed Available)',
    desc: 'Automatically matches the richest sync fetched (Phoneme > Syllable > Word > Line).',
  },
  {
    id: 'phoneme',
    label: 'Phoneme Level',
    desc: 'IPA phoneme breakdown with proportional/verified timing.',
  },
  {
    id: 'syllable',
    label: 'Syllable Level',
    desc: 'Smooth karaoke sweep across individual syllables.',
  },
  {
    id: 'word',
    label: 'Word Level',
    desc: 'Highlights each complete word cleanly in sync.',
  },
  {
    id: 'line',
    label: 'Line Level',
    desc: 'Highlights one full lyric line at a time.',
  },
];

export const LyricsSyncSettingsScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();

  const preferredSyncMode = useSettingsStore(s => s.preferredSyncMode);
  const autoSelectBestSync = useSettingsStore(s => s.autoSelectBestSync);
  const autoConvertToPhoneme = useSettingsStore(s => s.autoConvertToPhoneme);
  const lyricsSyncOffsetMs = useSettingsStore(s => s.lyricsSyncOffsetMs);
  const updateSettings = useSettingsStore(s => s.updateSettings);

  const document = useLyricsStore(s => s.document);
  const canonicalDocument = useLyricsStore(s => s.canonicalDocument);
  const recomputeForMode = useLyricsStore(s => s.recomputeForMode);
  const fetchForTrack = useLyricsStore(s => s.fetchForTrack);
  const session = useMusicStore(s => s.session);

  const [exporting, setExporting] = useState(false);

  const handleSelectPreferredMode = (mode: SyncPreferenceMode) => {
    const resolved =
      mode === 'auto_best'
        ? resolveEffectiveDisplayMode(document, 'auto_best')
        : mode;
    updateSettings({
      preferredSyncMode: mode,
      lyricsDisplayMode: resolved,
    });
    recomputeForMode(resolved);
  };

  const handleExportCurrentPhonemeJson = async () => {
    if (!document && !canonicalDocument) {
      Alert.alert(
        'No Active Lyrics',
        'Play or load a song first to convert to Phoneme JSON.',
      );
      return;
    }
    setExporting(true);
    try {
      const res = await lyricsDownloadService.downloadConvertedPhonemeJson(
        document,
        canonicalDocument,
      );
      Alert.alert(
        'Phoneme JSON Created',
        res.safUri
          ? `Converted & exported ${res.filename}`
          : `Saved ${res.filename} to Downloads library`,
      );
    } catch (e) {
      Alert.alert('Conversion Error', (e as Error).message);
    } finally {
      setExporting(false);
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
      <BoxyScreenHeader
        theme={theme}
        title="Lyrics Sync"
        backLabel="Lyrics"
        onBack={() => navigation.goBack()}
        subtitle="Provider priority ranking, timing offset & phoneme enrichment"
      />

      <BoxyCard theme={theme}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.rowTitleBold, {color: theme.textPrimary}]}>
              Auto-Select Best Sync Across Providers
            </Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              Analyzes all providers (e.g., chooses Word over Line automatically).
            </Text>
          </View>
          <Switch
            testID="sync-auto-best-switch"
            value={autoSelectBestSync}
            onValueChange={v => updateSettings({autoSelectBestSync: v})}
            {...boxySwitchProps(theme, autoSelectBestSync)}
          />
        </View>

        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

        <View style={styles.toggleRow}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.rowTitleBold, {color: theme.textPrimary}]}>
              Auto-Convert to Phoneme Level JSON
            </Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              Preserves Line/Word/Syllable at 100% confidence and expands to Phoneme JSON.
            </Text>
          </View>
          <Switch
            testID="sync-auto-phoneme-switch"
            value={autoConvertToPhoneme}
            onValueChange={v => updateSettings({autoConvertToPhoneme: v})}
            {...boxySwitchProps(theme, autoConvertToPhoneme)}
          />
        </View>

        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

        <View style={styles.toggleRow}>
          <View>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Sync Offset
            </Text>
            <Text style={[styles.monoSub, {color: theme.accent}]}>
              {lyricsSyncOffsetMs >= 0
                ? `+${lyricsSyncOffsetMs}`
                : lyricsSyncOffsetMs}
              ms
            </Text>
          </View>
          <BoxyStepperButtons
            theme={theme}
            decLabel="-150"
            incLabel="+150"
            onDecrement={() =>
              updateSettings({lyricsSyncOffsetMs: lyricsSyncOffsetMs - 150})
            }
            onIncrement={() =>
              updateSettings({lyricsSyncOffsetMs: lyricsSyncOffsetMs + 150})
            }
          />
        </View>
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Default Sync Level" withDivider />
      <View style={styles.modeList}>
        {SYNC_MODE_OPTIONS.map(opt => {
          const active = preferredSyncMode === opt.id;
          return (
            <Pressable
              key={opt.id}
              testID={`sync-pref-${opt.id}`}
              onPress={() => handleSelectPreferredMode(opt.id)}
              style={[
                styles.modeCard,
                {
                  backgroundColor: active
                    ? hexWithAlpha(theme.accent, 0.08)
                    : theme.surface,
                  borderColor: active ? theme.accent : theme.cardBorder,
                  borderWidth: active ? 1.5 : 1,
                },
              ]}>
              <Text
                style={{
                  color: active ? theme.accent : theme.textPrimary,
                  fontWeight: '800',
                  fontSize: 15,
                  fontFamily: theme.appFontFamily,
                }}>
                {opt.label}
              </Text>
              <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
                {opt.desc}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <BoxySectionHeader theme={theme} label="Active Track & Phoneme JSON" withDivider />
      <BoxyCard theme={theme}>
        <Text style={[styles.rowTitleBold, {color: theme.textPrimary}]}>
          {document ? `${document.title} — ${document.artist}` : 'No track loaded'}
        </Text>
        <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
          {document
            ? `Provider: ${document.provider.toUpperCase()} · Source Sync: ${(
                document.originalSyncLevel ?? document.syncLevel
              ).toUpperCase()}`
            : 'Play a song or search lyrics to convert into Phoneme JSON.'}
        </Text>
        <View style={styles.btnRow}>
          {session ? (
            <Pressable
              onPress={() =>
                fetchForTrack({
                  title: session.title,
                  artist: session.artist,
                  album: session.album,
                  durationMs: session.durationMs,
                  bypassCache: true,
                })
              }
              style={[
                styles.secondaryBtn,
                {
                  borderColor: theme.cardBorder,
                  backgroundColor: theme.surfaceElevated,
                },
              ]}>
              <Text style={[styles.btnMono, {color: theme.textPrimary}]}>
                RE-ANALYZE
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            disabled={exporting}
            onPress={handleExportCurrentPhonemeJson}
            style={[
              styles.primaryBtn,
              {backgroundColor: theme.accent, opacity: exporting ? 0.6 : 1},
            ]}>
            <Text style={[styles.btnMono, {color: theme.onAccent}]}>
              {exporting ? 'CONVERTING…' : 'CONVERT & EXPORT PHONEME JSON'}
            </Text>
          </Pressable>
        </View>
      </BoxyCard>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  toggleTextCol: {flex: 1, gap: 2},
  rowTitleBold: {fontWeight: '800', fontSize: 14},
  rowTitle: {fontWeight: '700', fontSize: 14},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 11, lineHeight: 16},
  hairline: {height: 1, width: '100%'},
  modeList: {gap: 8},
  modeCard: {borderRadius: 0, padding: 13, gap: 4},
  btnRow: {flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4},
  secondaryBtn: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  primaryBtn: {
    flex: 1,
    borderRadius: 0,
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: 'center',
  },
  btnMono: {
    fontFamily: BOXY_MONO_FONT,
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 0.8,
  },
});
