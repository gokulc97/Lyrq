import React, {useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {
  BOXY_MONO_FONT,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '@/features/settings/components/BoxySettingsPrimitives';
import {lyricsDocumentService} from '../services/lyricsDocumentService';
import {lyricsExportService} from '../services/lyricsExportService';
import {lyricsLocalStorageService} from '../services/lyricsLocalStorageService';

type Props = NativeStackScreenProps<RootStackParamList, 'CreateLyrics'>;

const LANGUAGES = ['en', 'ta', 'hi', 'ml', 'te', 'kn', 'ja', 'ko', 'zh', 'es', 'fr', 'de', 'pt'];

export const CreateLyricsScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [language, setLanguage] = useState('en');
  const [durationSec, setDurationSec] = useState('');
  const [isrc, setIsrc] = useState('');
  const [lyricsText, setLyricsText] = useState('');

  const buildDoc = () => {
    if (!title.trim() || !artist.trim() || !lyricsText.trim()) {
      Alert.alert('Missing Fields', 'Please enter Song title, Artist, and at least one lyric line.');
      return null;
    }
    const durMs = durationSec.trim() ? Math.round(Number(durationSec) * 1000) || 0 : 0;
    return lyricsDocumentService.createManualDocument({
      title,
      artist,
      album,
      language,
      durationMs: durMs,
      isrc,
      lyricsText,
    });
  };

  const handleSave = async (openEditor: boolean) => {
    const doc = buildDoc();
    if (!doc) return;
    try {
      const saved = await lyricsLocalStorageService.saveUniqueForTrackLanguage(
        doc,
        'Created',
      );
      if (openEditor) {
        navigation.replace('LyricsSyncEditor', {filePath: saved.filePath});
      } else {
        Alert.alert('Saved Locally', `Created ${saved.filePath}`, [
          {text: 'Open Library', onPress: () => navigation.replace('LyricsLibrary')},
          {text: 'OK'},
        ]);
      }
    } catch (e) {
      Alert.alert('Save Error', (e as Error).message);
    }
  };

  const handleExport = async () => {
    const doc = buildDoc();
    if (!doc) return;
    try {
      const res = await lyricsExportService.exportToUserFolder(doc);
      if (res.uri) Alert.alert('Exported', 'Canonical Lyrics JSON exported.');
    } catch (e) {
      Alert.alert('Export Error', (e as Error).message);
    }
  };

  return (
    <ScrollView
      style={[styles.container, {backgroundColor: theme.background}]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(42, insets.top + 10),
          paddingBottom: Math.max(40, insets.bottom + 16),
          paddingLeft: Math.max(spacing.lg, insets.left + spacing.md),
          paddingRight: Math.max(spacing.lg, insets.right + spacing.md),
        },
      ]}>
      <BoxyScreenHeader
        theme={theme}
        title="Create Lyrics JSON"
        backLabel="Back"
        subtitle="Author track metadata and line-by-line text"
        onBack={() => navigation.goBack()}
      />

      <BoxySectionHeader theme={theme} label="TRACK DETAILS" />

      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Song title *"
        placeholderTextColor={theme.textMuted}
        style={[styles.input, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
      />
      <TextInput
        value={artist}
        onChangeText={setArtist}
        placeholder="Artist *"
        placeholderTextColor={theme.textMuted}
        style={[styles.input, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
      />
      <TextInput
        value={album}
        onChangeText={setAlbum}
        placeholder="Album (optional)"
        placeholderTextColor={theme.textMuted}
        style={[styles.input, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
      />

      <View style={styles.rowInputs}>
        <TextInput
          value={durationSec}
          onChangeText={setDurationSec}
          placeholder="Duration (sec)"
          keyboardType="numeric"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, {flex: 1, backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
        />
        <TextInput
          value={isrc}
          onChangeText={setIsrc}
          placeholder="ISRC (optional)"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, {flex: 1, backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
        />
      </View>

      <BoxySectionHeader theme={theme} label="LANGUAGE" withDivider />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow: 0}}>
        {LANGUAGES.map(l => {
          const active = language === l;
          return (
            <Pressable
              key={l}
              onPress={() => setLanguage(l)}
              style={[
                styles.langChip,
                {
                  backgroundColor: active ? theme.accent : theme.surface,
                  borderColor: active ? theme.accent : theme.cardBorder,
                },
              ]}>
              <Text
                style={{
                  color: active ? theme.onAccent : theme.textPrimary,
                  fontFamily: BOXY_MONO_FONT,
                  fontWeight: '800',
                  fontSize: 12,
                }}>
                {l.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <BoxySectionHeader theme={theme} label="LYRICS TEXT (ONE LINE PER ROW)" withDivider />
      <TextInput
        value={lyricsText}
        onChangeText={setLyricsText}
        placeholder={'Under the moonlight\nI can see the stars\nYour dreams are shining bright'}
        placeholderTextColor={theme.textMuted}
        multiline
        textAlignVertical="top"
        style={[styles.textArea, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
      />

      <View style={styles.btnRow}>
        <Pressable
          onPress={() => handleSave(false)}
          style={[styles.secondaryBtn, {borderColor: theme.cardBorder, backgroundColor: theme.surface}]}>
          <Text style={[styles.btnText, {color: theme.textPrimary}]}>Save Local</Text>
        </Pressable>
        <Pressable
          onPress={() => handleSave(true)}
          style={[styles.primaryBtn, {backgroundColor: theme.accent, borderColor: theme.accent}]}>
          <Text style={[styles.btnText, {color: theme.onAccent}]}>Save & Open Editor</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={handleExport}
        style={[styles.exportBtn, {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated}]}>
        <Text style={[styles.btnText, {color: theme.accent}]}>Export Canonical JSON</Text>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, paddingTop: 42, gap: 12, paddingBottom: 40},
  input: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: BOXY_MONO_FONT,
  },
  rowInputs: {flexDirection: 'row', gap: 10},
  langChip: {paddingHorizontal: 14, paddingVertical: 8, borderRadius: 0, borderWidth: 1, marginRight: 8},
  textArea: {borderWidth: 1, borderRadius: 0, padding: 14, minHeight: 160, fontSize: 15, lineHeight: 22},
  btnRow: {flexDirection: 'row', gap: 10, marginTop: 6},
  secondaryBtn: {flex: 1, borderWidth: 1, borderRadius: 0, paddingVertical: 13, alignItems: 'center'},
  primaryBtn: {flex: 1, borderWidth: 1, borderRadius: 0, paddingVertical: 13, alignItems: 'center'},
  exportBtn: {borderWidth: 1, borderRadius: 0, paddingVertical: 12, alignItems: 'center'},
  btnText: {fontFamily: BOXY_MONO_FONT, fontSize: 12, fontWeight: '800', letterSpacing: 0.6},
});
