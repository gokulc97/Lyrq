import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {LocalLyricsIndexItem} from '../canonical/canonicalSchema';
import {fromCanonicalToLyricsDocument} from '../canonical/lyricsJsonParser';
import {SourceCodePreviewModal} from '../components/SourceCodePreviewModal';
import {lyricsDownloadService} from '../services/lyricsDownloadService';
import {lyricsExportService} from '../services/lyricsExportService';
import {lyricsLocalStorageService} from '../services/lyricsLocalStorageService';
import {
  extractSourceRawFile,
  SourceRawFileDescriptor,
} from '../services/lyricsPhonemeExportConverter';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsLibrary'>;

type CategoryFilter = 'All' | 'Downloads' | 'Created' | 'Exports';
type SortBy = 'date' | 'title' | 'artist';

export const LyricsLibraryScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const setDocument = useLyricsStore(s => s.setDocument);

  const [items, setItems] = useState<LocalLyricsIndexItem[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('All');
  const [sortBy, setSortBy] = useState<SortBy>('date');
  const [renameTarget, setRenameTarget] = useState<LocalLyricsIndexItem | null>(null);
  const [renameText, setRenameText] = useState('');
  const [sourcePreviewDesc, setSourcePreviewDesc] = useState<SourceRawFileDescriptor | null>(null);
  const [downloadingSource, setDownloadingSource] = useState(false);

  const loadLibrary = useCallback(async () => {
    const list = await lyricsLocalStorageService.listAll();
    setItems(list);
  }, []);

  useEffect(() => {
    loadLibrary();
    const unsub = navigation.addListener('focus', loadLibrary);
    return unsub;
  }, [navigation, loadLibrary]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter(it => (category === 'All' ? true : it.category === category))
      .filter(it => {
        if (!q) return true;
        return (
          it.title.toLowerCase().includes(q) ||
          it.artist.toLowerCase().includes(q) ||
          (it.album ?? '').toLowerCase().includes(q) ||
          it.provider.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'artist') return a.artist.localeCompare(b.artist);
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });
  }, [items, category, search, sortBy]);

  const handleApplyToDashboard = async (item: LocalLyricsIndexItem) => {
    const canonical = await lyricsLocalStorageService.loadDocument(item.filePath);
    if (!canonical) return;
    setDocument(fromCanonicalToLyricsDocument(canonical));
    navigation.navigate('FullScreenLyrics');
  };

  const handleExport = async (item: LocalLyricsIndexItem) => {
    const canonical = await lyricsLocalStorageService.loadDocument(item.filePath);
    if (!canonical) return;
    try {
      const res = await lyricsExportService.exportToUserFolder(canonical);
      if (res.uri) Alert.alert('Exported', 'Saved Canonical JSON to your selected folder.');
    } catch (e) {
      Alert.alert('Export Error', (e as Error).message);
    }
  };

  const handleDownloadPhonemeJson = async (item: LocalLyricsIndexItem) => {
    const canonical = await lyricsLocalStorageService.loadDocument(item.filePath);
    if (!canonical) return;
    try {
      const res = await lyricsDownloadService.downloadConvertedPhonemeJson(
        fromCanonicalToLyricsDocument(canonical),
        canonical,
      );
      await loadLibrary();
      Alert.alert(
        'Phoneme JSON Downloaded',
        res.safUri
          ? `Saved ${res.filename} to Library & selected folder.`
          : `Saved offline copy ${res.filename} to Library.`,
      );
    } catch (e) {
      Alert.alert('Phoneme JSON Error', (e as Error).message);
    }
  };

  const handlePreviewSourceCode = async (item: LocalLyricsIndexItem) => {
    const canonical = await lyricsLocalStorageService.loadDocument(item.filePath);
    if (!canonical) return;
    setSourcePreviewDesc(
      extractSourceRawFile(fromCanonicalToLyricsDocument(canonical), canonical),
    );
  };

  const handleDownloadSourceDescriptor = async (desc: SourceRawFileDescriptor) => {
    setDownloadingSource(true);
    try {
      const uri = await lyricsExportService.exportRawContentToUserFolder(
        desc.suggestedFilename,
        desc.content,
        desc.mimeType,
      );
      if (uri) Alert.alert('Source Downloaded', `Saved ${desc.suggestedFilename}`);
    } catch (e) {
      Alert.alert('Download Error', (e as Error).message);
    } finally {
      setDownloadingSource(false);
    }
  };

  const handleImport = async () => {
    try {
      const imported = await lyricsExportService.importFromUserFolder();
      if (imported) {
        await loadLibrary();
        Alert.alert('Imported', `Imported "${imported.document.metadata.title}"`);
      }
    } catch (e) {
      Alert.alert('Import Failed', (e as Error).message);
    }
  };

  const handleDelete = (item: LocalLyricsIndexItem) => {
    Alert.alert('Delete Lyrics', `Delete "${item.title}" from ${item.category}?`, [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await lyricsLocalStorageService.deleteDocument(item.filePath);
          loadLibrary();
        },
      },
    ]);
  };

  const confirmRename = async () => {
    if (!renameTarget || !renameText.trim()) return;
    await lyricsLocalStorageService.renameDocument(renameTarget.filePath, renameText.trim());
    setRenameTarget(null);
    setRenameText('');
    loadLibrary();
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
      <View style={styles.headerRow}>
        <Pressable onPress={() => navigation.goBack()}>
          <Text style={{color: theme.textSecondary, fontWeight: '700'}}>← Back</Text>
        </Pressable>
        <View style={styles.topActions}>
          <Pressable onPress={handleImport}>
            <Text style={{color: theme.accent, fontWeight: '700'}}>Import JSON</Text>
          </Pressable>
          <Pressable onPress={() => navigation.navigate('CreateLyrics')}>
            <Text style={{color: theme.accent, fontWeight: '700'}}>+ Create</Text>
          </Pressable>
        </View>
      </View>

      <Text style={[styles.heading, {color: theme.textPrimary}]}>Offline Lyrics Library</Text>

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search by title, artist, album, or provider"
        placeholderTextColor={theme.textMuted}
        style={[styles.input, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
      />

      <View style={styles.filterRow}>
        {(['All', 'Downloads', 'Created', 'Exports'] as CategoryFilter[]).map(cat => {
          const active = category === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              style={[
                styles.chip,
                {backgroundColor: active ? theme.accent : theme.surface, borderColor: theme.cardBorder},
              ]}>
              <Text style={{color: active ? '#FFFFFF' : theme.textPrimary, fontSize: 12, fontWeight: '700'}}>
                {cat}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.filterRow}>
        <Text style={{color: theme.textMuted, fontSize: 12, fontWeight: '700', alignSelf: 'center'}}>
          Sort:
        </Text>
        {(['date', 'title', 'artist'] as SortBy[]).map(s => {
          const active = sortBy === s;
          return (
            <Pressable
              key={s}
              onPress={() => setSortBy(s)}
              style={[
                styles.chip,
                {backgroundColor: active ? theme.surfaceElevated : theme.surface, borderColor: active ? theme.accent : theme.cardBorder},
              ]}>
              <Text style={{color: active ? theme.accent : theme.textSecondary, fontSize: 11, fontWeight: '700'}}>
                {s.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {renameTarget && (
        <View style={[styles.card, {backgroundColor: theme.surfaceElevated, borderColor: theme.accent}]}>
          <Text style={{color: theme.textPrimary, fontWeight: '800'}}>Rename "{renameTarget.filename}"</Text>
          <TextInput
            value={renameText}
            onChangeText={setRenameText}
            placeholder="New filename"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder}]}
          />
          <View style={styles.filterRow}>
            <Pressable onPress={() => setRenameTarget(null)} style={[styles.chip, {borderColor: theme.cardBorder}]}>
              <Text style={{color: theme.textSecondary, fontWeight: '700'}}>Cancel</Text>
            </Pressable>
            <Pressable onPress={confirmRename} style={[styles.chip, {backgroundColor: theme.accent, borderColor: theme.accent}]}>
              <Text style={{color: '#FFFFFF', fontWeight: '800'}}>Save Name</Text>
            </Pressable>
          </View>
        </View>
      )}

      {filtered.length === 0 ? (
        <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textSecondary, textAlign: 'center'}}>
            No local lyrics yet. Download from Lyrics Search, import a Canonical JSON, or tap + Create.
          </Text>
        </View>
      ) : (
        filtered.map(item => (
          <View
            key={item.filePath}
            style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.cardTop}>
              <View style={{flex: 1}}>
                <Text style={[styles.title, {color: theme.textPrimary}]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={{color: theme.textSecondary, fontSize: 13}} numberOfLines={1}>
                  {item.artist} {item.album ? `· ${item.album}` : ''}
                </Text>
              </View>
              <Text style={{color: theme.textMuted, fontSize: 11, fontWeight: '700'}}>
                {item.category.toUpperCase()}
              </Text>
            </View>

            <View style={styles.badgeRow}>
              <Text style={[styles.statusBadge, {color: theme.accent}]}>
                {item.syncStatus.replace(/_/g, ' ').toUpperCase()}
              </Text>
              <Text style={{color: item.hasVerifiedTiming ? theme.success : theme.warning, fontSize: 11, fontWeight: '700'}}>
                {item.hasVerifiedTiming ? 'Verified / Provider' : item.hasEstimatedTiming ? 'Estimated Timing' : 'Untimed'}
              </Text>
              <Text style={{color: theme.textMuted, fontSize: 11}}>· {item.provider}</Text>
            </View>

            <View style={styles.actionsRow}>
              <Pressable
                onPress={() => navigation.navigate('LyricsSyncEditor', {filePath: item.filePath})}
                style={[styles.actionBtn, {backgroundColor: theme.accent}]}>
                <Text style={{color: '#FFFFFF', fontSize: 12, fontWeight: '800'}}>Open Editor</Text>
              </Pressable>
              <Pressable
                onPress={() => handleApplyToDashboard(item)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder, borderWidth: 1}]}>
                <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>Use</Text>
              </Pressable>
              <Pressable
                onPress={() => handleExport(item)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder, borderWidth: 1}]}>
                <Text style={{color: theme.textSecondary, fontSize: 12, fontWeight: '700'}}>Export</Text>
              </Pressable>
              <Pressable
                onPress={() => handleDownloadPhonemeJson(item)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderColor: theme.accent, borderWidth: 1}]}>
                <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>Phoneme JSON</Text>
              </Pressable>
              <Pressable
                onPress={() => handlePreviewSourceCode(item)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder, borderWidth: 1}]}>
                <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>Source Code</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setRenameTarget(item);
                  setRenameText(item.filename.replace(/\.json$/i, ''));
                }}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder, borderWidth: 1}]}>
                <Text style={{color: theme.textSecondary, fontSize: 12, fontWeight: '700'}}>Rename</Text>
              </Pressable>
              <Pressable
                onPress={() => handleDelete(item)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderColor: theme.danger, borderWidth: 1}]}>
                <Text style={{color: theme.danger, fontSize: 12, fontWeight: '700'}}>Delete</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}

      <SourceCodePreviewModal
        visible={Boolean(sourcePreviewDesc)}
        onClose={() => setSourcePreviewDesc(null)}
        descriptor={sourcePreviewDesc}
        onDownload={() => {
          if (sourcePreviewDesc) handleDownloadSourceDescriptor(sourcePreviewDesc);
        }}
        downloading={downloadingSource}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, paddingTop: 42, gap: 12, paddingBottom: 40},
  headerRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  topActions: {flexDirection: 'row', gap: 16},
  heading: {fontSize: 24, fontWeight: '900'},
  input: {borderWidth: 1, borderRadius: radii.md, paddingHorizontal: 14, paddingVertical: 11, fontSize: 14},
  filterRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 6},
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 8},
  cardTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  title: {fontSize: 16, fontWeight: '800'},
  badgeRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center'},
  statusBadge: {fontSize: 11, fontWeight: '800'},
  actionsRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4},
  actionBtn: {paddingHorizontal: 11, paddingVertical: 6, borderRadius: radii.pill},
});
