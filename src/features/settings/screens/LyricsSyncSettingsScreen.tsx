import React, {useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {BackArrowIcon} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {SyncPreferenceMode} from '@/core/types';
import {resolveEffectiveDisplayMode} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {lyricsDownloadService} from '@/features/lyrics/services/lyricsDownloadService';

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
      Alert.alert('No Active Lyrics', 'Play or load a song first to convert to Phoneme JSON.');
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
      <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
        <BackArrowIcon size={20} color={theme.textPrimary} />
        <Text style={{color: theme.textSecondary, fontWeight: '700'}}>Lyrics Settings</Text>
      </Pressable>

      <Text style={[styles.heading, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
        Lyrics Sync Settings
      </Text>

      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={styles.toggleRow}>
          <View style={{flex: 1, paddingRight: 10}}>
            <Text style={{color: theme.textPrimary, fontWeight: '800'}}>
              Auto-Select Best Sync Across Providers
            </Text>
            <Text style={{color: theme.textSecondary, fontSize: 11}}>
              Analyzes all providers (e.g., if one returns Word sync and another returns Line sync, automatically chooses Word).
            </Text>
          </View>
          <Switch
            testID="sync-auto-best-switch"
            value={autoSelectBestSync}
            onValueChange={v => updateSettings({autoSelectBestSync: v})}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={{flex: 1, paddingRight: 10}}>
            <Text style={{color: theme.textPrimary, fontWeight: '800'}}>
              Auto-Convert to Phoneme Level JSON
            </Text>
            <Text style={{color: theme.textSecondary, fontSize: 11}}>
              Preserves retrieved Line/Word/Syllable timings at 100% confidence and expands down to Phoneme JSON.
            </Text>
          </View>
          <Switch
            testID="sync-auto-phoneme-switch"
            value={autoConvertToPhoneme}
            onValueChange={v => updateSettings({autoConvertToPhoneme: v})}
          />
        </View>

        <View style={styles.toggleRow}>
          <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
            Sync Offset: {lyricsSyncOffsetMs >= 0 ? `+${lyricsSyncOffsetMs}` : lyricsSyncOffsetMs}ms
          </Text>
          <View style={styles.stepRow}>
            <Pressable
              onPress={() => updateSettings({lyricsSyncOffsetMs: lyricsSyncOffsetMs - 150})}
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>-150</Text>
            </Pressable>
            <Pressable
              onPress={() => updateSettings({lyricsSyncOffsetMs: lyricsSyncOffsetMs + 150})}
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>+150</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <Text style={[styles.section, {color: theme.textMuted}]}>DEFAULT SYNC LEVEL</Text>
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
                  backgroundColor: active ? theme.surfaceElevated : theme.surface,
                  borderColor: active ? theme.accent : theme.cardBorder,
                },
              ]}>
              <Text style={{color: active ? theme.accent : theme.textPrimary, fontWeight: '800', fontSize: 15}}>
                {opt.label}
              </Text>
              <Text style={{color: theme.textSecondary, fontSize: 12}}>{opt.desc}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.section, {color: theme.textMuted}]}>ACTIVE TRACK & PHONEME JSON</Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <Text style={{color: theme.textPrimary, fontWeight: '800', fontSize: 14}}>
          {document ? `${document.title} — ${document.artist}` : 'No track loaded'}
        </Text>
        <Text style={{color: theme.textSecondary, fontSize: 12}}>
          {document
            ? `Provider: ${document.provider.toUpperCase()} · Source Sync: ${(document.originalSyncLevel ?? document.syncLevel).toUpperCase()}`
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
              style={[styles.secondaryBtn, {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '700', fontSize: 12}}>
                Re-Analyze Providers
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            disabled={exporting}
            onPress={handleExportCurrentPhonemeJson}
            style={[styles.primaryBtn, {backgroundColor: theme.accent, opacity: exporting ? 0.6 : 1}]}>
            <Text style={{color: theme.onAccent, fontWeight: '800', fontSize: 12}}>
              {exporting ? 'Converting…' : 'Convert & Export Phoneme JSON'}
            </Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  backBtn: {flexDirection: 'row', alignItems: 'center', gap: 4},
  heading: {fontSize: 26, fontWeight: '900'},
  section: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 6},
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 14},
  toggleRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  stepRow: {flexDirection: 'row', gap: 8},
  stepBtn: {paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8},
  modeList: {gap: 8},
  modeCard: {borderWidth: 1, borderRadius: radii.md, padding: 12, gap: 3},
  btnRow: {flexDirection: 'row', gap: 8, flexWrap: 'wrap'},
  secondaryBtn: {borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: 14, paddingVertical: 10},
  primaryBtn: {flex: 1, borderRadius: radii.pill, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center'},
});
