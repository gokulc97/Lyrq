import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {
  BOXY_MONO_FONT,
  BoxyChevronBox,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '@/features/settings/components/BoxySettingsPrimitives';
import {LocalLyricsIndexItem} from '../canonical/canonicalSchema';
import {lyricsExportService} from '../services/lyricsExportService';
import {lyricsLocalStorageService} from '../services/lyricsLocalStorageService';
import {getIndexItemSourceSyncLevel} from '../services/trackSessionMatcher';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsLibrary'>;

type CategoryFilter = 'All' | 'Downloads' | 'Created' | 'Exports';
type SortBy = 'date' | 'title' | 'artist';

export const LyricsLibraryScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();

  const [items, setItems] = useState<LocalLyricsIndexItem[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('All');
  const [sortBy, setSortBy] = useState<SortBy>('date');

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
        title="Offline Library"
        backLabel="Back"
        onBack={() => navigation.goBack()}
        subtitle="Auto-downloaded & saved Source + Lyrq JSON files"
        rightSlot={
          <View style={styles.topActions}>
            <Pressable
              onPress={handleImport}
              style={[styles.headerActionBtn, {borderColor: theme.cardBorder, backgroundColor: theme.surface}]}>
              <Text style={[styles.headerActionText, {color: theme.accent}]}>IMPORT LYRQ JSON</Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('CreateLyrics')}
              style={[styles.headerActionBtn, {borderColor: theme.accent, backgroundColor: theme.surface}]}>
              <Text style={[styles.headerActionText, {color: theme.accent}]}>+ CREATE</Text>
            </Pressable>
          </View>
        }
      />

      <BoxySectionHeader theme={theme} label="FILTER & SEARCH" />

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search by title, artist, album, or provider"
        placeholderTextColor={theme.textMuted}
        style={[
          styles.input,
          {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder},
        ]}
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
                {
                  backgroundColor: active ? theme.accent : theme.surface,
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
                {cat.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.filterRow}>
        <Text
          style={{
            color: theme.textMuted,
            fontFamily: BOXY_MONO_FONT,
            fontSize: 11,
            fontWeight: '800',
            alignSelf: 'center',
          }}>
          SORT:
        </Text>
        {(['date', 'title', 'artist'] as SortBy[]).map(s => {
          const active = sortBy === s;
          return (
            <Pressable
              key={s}
              onPress={() => setSortBy(s)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.surfaceElevated : theme.surface,
                  borderColor: active ? theme.accent : theme.cardBorder,
                },
              ]}>
              <Text
                style={{
                  color: active ? theme.accent : theme.textSecondary,
                  fontFamily: BOXY_MONO_FONT,
                  fontSize: 11,
                  fontWeight: '800',
                }}>
                {s.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <BoxySectionHeader theme={theme} label="SAVED DOCUMENTS" withDivider />

      {filtered.length === 0 ? (
        <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 12, textAlign: 'center'}}>
            No local lyrics yet. Download from Lyrics Search, import a Canonical JSON, or tap + Create.
          </Text>
        </View>
      ) : (
        filtered.map(item => {
          const originLabel = item.autoDownloaded
            ? 'AUTO'
            : item.category.toUpperCase();
          const maxSourceSync = getIndexItemSourceSyncLevel(item).toUpperCase();
          return (
            <Pressable
              key={item.filePath}
              testID={`library-item-${item.documentId}`}
              accessibilityRole="button"
              accessibilityLabel={`Open lyrics information for ${item.title}`}
              onPress={() =>
                navigation.navigate('LyricsDetails', {filePath: item.filePath})
              }
              style={({pressed}) => [
                styles.card,
                {
                  backgroundColor: pressed ? theme.surfaceElevated : theme.surface,
                  borderColor: theme.cardBorder,
                },
              ]}>
              <View style={styles.cardRow}>
                <View style={styles.cardMainCol}>
                  <Text style={[styles.title, {color: theme.textPrimary}]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.monoSub, {color: theme.textSecondary}]} numberOfLines={1}>
                    {item.artist}
                  </Text>
                  {item.album ? (
                    <Text style={[styles.monoSub, {color: theme.textMuted}]} numberOfLines={1}>
                      {item.album}
                    </Text>
                  ) : null}
                  <View style={styles.badgeRow}>
                    <View
                      style={[
                        styles.categoryTag,
                        {
                          borderColor: item.autoDownloaded ? theme.accent : theme.cardBorder,
                          backgroundColor: theme.surfaceElevated,
                        },
                      ]}>
                      <Text
                        style={{
                          color: item.autoDownloaded ? theme.accent : theme.textSecondary,
                          fontFamily: BOXY_MONO_FONT,
                          fontSize: 10,
                          fontWeight: '800',
                        }}>
                        {originLabel}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.categoryTag,
                        {
                          borderColor:
                            maxSourceSync === 'SYLLABLE' || maxSourceSync === 'WORD'
                              ? theme.success
                              : theme.cardBorder,
                          backgroundColor: theme.surfaceElevated,
                        },
                      ]}>
                      <Text
                        style={{
                          color:
                            maxSourceSync === 'SYLLABLE' || maxSourceSync === 'WORD'
                              ? theme.success
                              : theme.textPrimary,
                          fontFamily: BOXY_MONO_FONT,
                          fontSize: 10,
                          fontWeight: '800',
                        }}>
                        SYNC: {maxSourceSync}
                      </Text>
                    </View>
                  </View>
                </View>
                <BoxyChevronBox theme={theme} />
              </View>
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, paddingTop: 42, gap: 12, paddingBottom: 40},
  topActions: {flexDirection: 'row', gap: 8},
  headerActionBtn: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 9, paddingVertical: 6},
  headerActionText: {fontFamily: BOXY_MONO_FONT, fontSize: 10, fontWeight: '800', letterSpacing: 0.9},
  input: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: BOXY_MONO_FONT,
  },
  filterRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 12, paddingVertical: 6},
  card: {borderWidth: 1, borderRadius: 0, padding: spacing.md},
  cardRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12},
  cardMainCol: {flex: 1, gap: 4},
  title: {fontSize: 16, fontWeight: '800'},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 12},
  categoryTag: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 7, paddingVertical: 3},
  badgeRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 4},
});
