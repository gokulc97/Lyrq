import React, {useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {lyricsDocumentService} from '../services/lyricsDocumentService';
import {lyricsExportService} from '../services/lyricsExportService';
import {lyricsLocalStorageService} from '../services/lyricsLocalStorageService';

type Props = NativeStackScreenProps<RootStackParamList, 'CreateLyrics'>;

const LANGUAGES = ['en', 'ta', 'hi', 'ml', 'te', 'kn', 'ja', 'ko', 'zh', 'es', 'fr', 'de', 'pt'];

export const CreateLyricsScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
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
      const saved = await lyricsLocalStorageService.saveDocument(doc, 'Created');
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
      contentContainerStyle={styles.content}>
      <Pressable onPress={() => navigation.goBack()}>
        <Text style={{color: theme.textSecondary, fontWeight: '700'}}>← Back</Text>
      </Pressable>
      <Text style={[styles.heading, {color: theme.textPrimary}]}>Create Lyrics JSON</Text>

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

      <Text style={[styles.label, {color: theme.textMuted}]}>LANGUAGE</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow: 0}}>
        {LANGUAGES.map(l => {
          const active = language === l;
          return (
            <Pressable
              key={l}
              onPress={() => setLanguage(l)}
              style={[
                styles.langChip,
                {backgroundColor: active ? theme.accent : theme.surface, borderColor: theme.cardBorder},
              ]}>
              <Text style={{color: active ? '#FFFFFF' : theme.textPrimary, fontWeight: '800', fontSize: 12}}>
                {l.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Text style={[styles.label, {color: theme.textMuted}]}>LYRICS TEXT (ONE LINE PER ROW)</Text>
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
          <Text style={{color: theme.textPrimary, fontWeight: '800'}}>Save Local</Text>
        </Pressable>
        <Pressable
          onPress={() => handleSave(true)}
          style={[styles.primaryBtn, {backgroundColor: theme.accent}]}>
          <Text style={{color: '#FFFFFF', fontWeight: '800'}}>Save & Open Editor</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={handleExport}
        style={[styles.exportBtn, {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated}]}>
        <Text style={{color: theme.accent, fontWeight: '800'}}>Export Canonical JSON</Text>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, paddingTop: 42, gap: 12, paddingBottom: 40},
  heading: {fontSize: 24, fontWeight: '900'},
  label: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 4},
  input: {borderWidth: 1, borderRadius: radii.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14},
  rowInputs: {flexDirection: 'row', gap: 10},
  langChip: {paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.pill, borderWidth: 1, marginRight: 8},
  textArea: {borderWidth: 1, borderRadius: radii.md, padding: 14, minHeight: 160, fontSize: 15, lineHeight: 22},
  btnRow: {flexDirection: 'row', gap: 10, marginTop: 6},
  secondaryBtn: {flex: 1, borderWidth: 1, borderRadius: radii.pill, paddingVertical: 14, alignItems: 'center'},
  primaryBtn: {flex: 1, borderRadius: radii.pill, paddingVertical: 14, alignItems: 'center'},
  exportBtn: {borderWidth: 1, borderRadius: radii.pill, paddingVertical: 13, alignItems: 'center'},
});
