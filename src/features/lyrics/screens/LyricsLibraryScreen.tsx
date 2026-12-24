import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {formatLyricsLanguageLabel} from '@/core/utils/syllabifier';
import {
  BOXY_MONO_FONT,
  BoxyChevronBox,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '@/features/settings/components/BoxySettingsPrimitives';
import {LocalLyricsIndexItem} from '../canonical/canonicalSchema';
import {lyricsExportService} from '../services/lyricsExportService';
import {lyricsLocalStorageService} from '../services/lyricsLocalStorageService';
import {
  formatLibraryOriginLabel,
  getIndexItemSourceSyncLevel,
  getLibraryOriginType,
  LibraryOriginType,
} from '../services/trackSessionMatcher';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsLibrary'>;

type OriginFilter = 'all' | LibraryOriginType;
type SortBy = 'date' | 'title' | 'artist';

const ORIGIN_FILTERS: ReadonlyArray<{key: OriginFilter; label: string}> = [
  {key: 'all', label: 'ALL'},
  {key: 'auto', label: 'AUTO'},
  {key: 'manual', label: 'MANUAL'},
  {key: 'create', label: 'CREATE'},
  {key: 'import', label: 'IMPORT'},
];

function normalizedItemLang(lang?: string): string {
  const code = (lang ?? '').trim().toLowerCase();
  return code || 'und';
}

export const LyricsLibraryScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();

  const [items, setItems] = useState<LocalLyricsIndexItem[]>([]);
  const [search, setSearch] = useState('');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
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

  // Exports belong to external user folders, never cluttering the Offline Library list.
  const libraryItems = useMemo(
    () => items.filter(it => it.category !== 'Exports'),
    [items],
  );

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    for (const item of libraryItems) {
      set.add(normalizedItemLang(item.language));
    }
    return Array.from(set).sort((a, b) => {
      if (a === 'und') return 1;
      if (b === 'und') return -1;
      return formatLyricsLanguageLabel(a).localeCompare(formatLyricsLanguageLabel(b));
    });
  }, [libraryItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return libraryItems
      .filter(it =>
        originFilter === 'all' ? true : getLibraryOriginType(it) === originFilter,
      )
      .filter(it =>
        languageFilter === 'all'
          ? true
          : normalizedItemLang(it.language) === languageFilter,
      )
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
  }, [libraryItems, originFilter, languageFilter, search, sortBy]);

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
        subtitle="Auto · Manual · Created · Imported lyrics"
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
        <Text style={[styles.filterAxisLabel, {color: theme.textMuted}]}>TYPE:</Text>
        {ORIGIN_FILTERS.map(opt => {
          const active = originFilter === opt.key;
          return (
            <Pressable
              key={opt.key}
              testID={`library-filter-type-${opt.key}`}
              onPress={() => setOriginFilter(opt.key)}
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
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{flexGrow: 0}}
        contentContainerStyle={styles.filterScrollRow}>
        <Text style={[styles.filterAxisLabel, {color: theme.textMuted}]}>LANG:</Text>
        <Pressable
          testID="library-filter-lang-all"
          onPress={() => setLanguageFilter('all')}
          style={[
            styles.chip,
            {
              backgroundColor: languageFilter === 'all' ? theme.accent : theme.surface,
              borderColor: languageFilter === 'all' ? theme.accent : theme.cardBorder,
            },
          ]}>
          <Text
            style={{
              color: languageFilter === 'all' ? theme.onAccent : theme.textPrimary,
              fontFamily: BOXY_MONO_FONT,
              fontSize: 11,
              fontWeight: '800',
            }}>
            ALL
          </Text>
        </Pressable>
        {availableLanguages.map(code => {
          const active = languageFilter === code;
          const label = formatLyricsLanguageLabel(code).toUpperCase();
          return (
            <Pressable
              key={code}
              testID={`library-filter-lang-${code}`}
              onPress={() => setLanguageFilter(code)}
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
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.filterRow}>
        <Text style={[styles.filterAxisLabel, {color: theme.textMuted}]}>SORT:</Text>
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

      <BoxySectionHeader theme={theme} label={`SAVED DOCUMENTS (${filtered.length})`} withDivider />

      {filtered.length === 0 ? (
        <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 12, textAlign: 'center'}}>
            No matching offline lyrics. Adjust filters, search providers, import a Lyrq JSON, or tap + Create.
          </Text>
        </View>
      ) : (
        filtered.map(item => {
          const originType = getLibraryOriginType(item);
          const originLabel = formatLibraryOriginLabel(originType);
          const maxSourceSync = getIndexItemSourceSyncLevel(item).toUpperCase();
          const langCode = normalizedItemLang(item.language);
          const langLabel =
            langCode !== 'und'
              ? formatLyricsLanguageLabel(langCode).toUpperCase()
              : null;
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
                          borderColor: originType === 'auto' ? theme.accent : theme.cardBorder,
                          backgroundColor: theme.surfaceElevated,
                        },
                      ]}>
                      <Text
                        style={{
                          color: originType === 'auto' ? theme.accent : theme.textSecondary,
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
                    {langLabel ? (
                      <View
                        style={[
                          styles.categoryTag,
                          {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated},
                        ]}>
                        <Text
                          style={{
                            color: theme.textMuted,
                            fontFamily: BOXY_MONO_FONT,
                            fontSize: 10,
                            fontWeight: '700',
                          }}>
                          {langLabel}
                        </Text>
                      </View>
                    ) : null}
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
  filterRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center'},
  filterScrollRow: {flexDirection: 'row', gap: 8, alignItems: 'center', paddingRight: 8},
  filterAxisLabel: {
    fontFamily: BOXY_MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    alignSelf: 'center',
  },
  chip: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 12, paddingVertical: 6},
  card: {borderWidth: 1, borderRadius: 0, padding: spacing.md},
  cardRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12},
  cardMainCol: {flex: 1, gap: 4},
  title: {fontSize: 16, fontWeight: '800'},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 12},
  categoryTag: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 7, paddingVertical: 3},
  badgeRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 4},
});
