import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {DownloadHistoryEntry, SearchHistoryEntry} from '@/core/types';
import {
  BOXY_MONO_FONT,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '@/features/settings/components/BoxySettingsPrimitives';
import {CanonicalLyricsDocument, LocalLyricsIndexItem} from '../canonical/canonicalSchema';
import {fromCanonicalToLyricsDocument, fromLyricsDocumentToCanonical} from '../canonical/lyricsJsonParser';
import {ConvertedLyricsPreviewModal} from '../components/ConvertedLyricsPreviewModal';
import {SourceCodePreviewModal} from '../components/SourceCodePreviewModal';
import {LyricsDocument} from '../models/lyrics';
import {lyricsDownloadService} from '../services/lyricsDownloadService';
import {lyricsExportService} from '../services/lyricsExportService';
import {lyricsHistoryService} from '../services/lyricsHistoryService';
import {lyricsLocalStorageService} from '../services/lyricsLocalStorageService';
import {
  extractSourceRawFile,
  SourceRawFileDescriptor,
} from '../services/lyricsPhonemeExportConverter';
import {lyricsSearchService, ProviderSearchCardState} from '../services/lyricsSearchService';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsSearch'>;

const SYNC_ORDER: Record<string, number> = {
  phoneme: 6,
  syllable: 5,
  character: 4,
  word: 3,
  line: 2,
  plain: 1,
};

export const LyricsSearchScreen: React.FC<Props> = ({navigation, route}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const session = useMusicStore(s => s.session);
  const setDocument = useLyricsStore(s => s.setDocument);

  const [title, setTitle] = useState(route.params?.initialQuery ?? session?.title ?? '');
  const [artist, setArtist] = useState(session?.artist ?? '');
  const [album, setAlbum] = useState(session?.album ?? '');
  const [cards, setCards] = useState<ProviderSearchCardState[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [sourcePreviewDesc, setSourcePreviewDesc] = useState<SourceRawFileDescriptor | null>(null);
  const [masterPreviewDoc, setMasterPreviewDoc] = useState<{
    canonical: CanonicalLyricsDocument;
    lyrics: LyricsDocument;
  } | null>(null);
  const [downloadingSource, setDownloadingSource] = useState(false);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntry[]>([]);
  const [downloadHistory, setDownloadHistory] = useState<DownloadHistoryEntry[]>([]);
  const [localFiles, setLocalFiles] = useState<LocalLyricsIndexItem[]>([]);
  const abortRef = React.useRef<AbortController | null>(null);

  const loadHistoryAndDownloads = useCallback(async () => {
    setSearchHistory(lyricsHistoryService.getSearchHistory());
    setDownloadHistory(lyricsHistoryService.getDownloadHistory());
    const files = await lyricsLocalStorageService.listAll().catch(() => []);
    setLocalFiles(files);
  }, []);

  useEffect(() => {
    loadHistoryAndDownloads();
    const unsub = navigation.addListener('focus', loadHistoryAndDownloads);
    return () => {abortRef.current?.abort(); unsub();};
  }, [navigation, loadHistoryAndDownloads]);

  const executeSearch = async (qTitle: string, qArtist: string, qAlbum?: string) => {
    if (!qTitle.trim() || !qArtist.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsSearching(true);
    setFeedback(null);
    try {
      const finalCards = await lyricsSearchService.searchAllProviders(
        {
          title: qTitle.trim(),
          artist: qArtist.trim(),
          album: qAlbum?.trim() || undefined,
          durationMs: session && session.title.trim() === qTitle.trim() && session.artist.trim() === qArtist.trim()
            ? session.durationMs : undefined,
        },
        nextCards => setCards(nextCards),
        controller.signal,
      );

      if (!controller.signal.aborted) {
        const allItems = finalCards.flatMap(c => c.items);
        const bestItem = [...allItems].sort(
          (a, b) =>
            (SYNC_ORDER[b.document.syncLevel] ?? 0) -
            (SYNC_ORDER[a.document.syncLevel] ?? 0),
        )[0];

        const nextHist = lyricsHistoryService.recordSearch({
          title: qTitle.trim(),
          artist: qArtist.trim(),
          album: qAlbum?.trim() || undefined,
          bestProvider: bestItem?.document.provider,
          bestSyncLevel: bestItem?.document.syncLevel,
          resultCount: allItems.length,
        });
        setSearchHistory(nextHist);
      }
    } finally {
      if (!controller.signal.aborted) setIsSearching(false);
    }
  };

  const handleSearch = () => executeSearch(title, artist, album);

  const handleDownload = async (doc: LyricsDocument) => {
    try {
      const res = await lyricsDownloadService.downloadProviderDocument(doc);
      await loadHistoryAndDownloads();
      setFeedback(`Downloaded: ${res.filename}`);
      Alert.alert('Downloaded Offline', `Saved to ${res.filePath}`);
    } catch (e) {
      Alert.alert('Download Failed', (e as Error).message);
    }
  };

  const handleExportMasterJson = async (doc: LyricsDocument, existingCanonical?: CanonicalLyricsDocument) => {
    try {
      const canonical = existingCanonical ?? fromLyricsDocumentToCanonical(doc, 'downloaded');
      const res = await lyricsExportService.exportToUserFolder(canonical);
      if (res.uri) setFeedback('Exported Master Canonical JSON');
    } catch (e) {
      Alert.alert('Export Error', (e as Error).message);
    }
  };

  const handleDownloadPhonemeJson = async (doc: LyricsDocument, existingCanonical?: CanonicalLyricsDocument) => {
    try {
      const res = await lyricsDownloadService.downloadConvertedPhonemeJson(doc, existingCanonical);
      await loadHistoryAndDownloads();
      setFeedback(`Phoneme JSON saved: ${res.filename}`);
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

  const handleExportBoth = async (doc: LyricsDocument, existingCanonical?: CanonicalLyricsDocument) => {
    try {
      const rawDesc = extractSourceRawFile(doc, existingCanonical);
      if (rawDesc && rawDesc.content.trim()) {
        await lyricsExportService.exportRawContentToUserFolder(
          rawDesc.suggestedFilename,
          rawDesc.content,
          rawDesc.mimeType,
        );
      }
      const canonical = existingCanonical ?? fromLyricsDocumentToCanonical(doc, 'downloaded');
      await lyricsExportService.exportToUserFolder(canonical);
      setFeedback('Exported both Source File and Master JSON');
    } catch (e) {
      Alert.alert('Export Error', (e as Error).message);
    }
  };

  const handleOpenInEditor = async (doc: LyricsDocument) => {
    const res = await lyricsDownloadService.downloadProviderDocument(doc);
    await loadHistoryAndDownloads();
    navigation.navigate('LyricsSyncEditor', {filePath: res.filePath});
  };

  const handleDownloadDescriptor = async (descriptor: SourceRawFileDescriptor) => {
    setDownloadingSource(true);
    try {
      const uri = await lyricsExportService.exportRawContentToUserFolder(
        descriptor.suggestedFilename,
        descriptor.content,
        descriptor.mimeType,
      );
      if (uri) {
        setFeedback(`Downloaded source: ${descriptor.suggestedFilename}`);
        Alert.alert('Source Downloaded', `Saved ${descriptor.suggestedFilename}`);
      }
    } catch (e) {
      Alert.alert('Source Download Error', (e as Error).message);
    } finally {
      setDownloadingSource(false);
    }
  };

  const openSavedFileSource = async (filePath: string) => {
    const canonical = await lyricsLocalStorageService.loadDocument(filePath);
    if (!canonical) {
      Alert.alert('File Missing', 'Could not read saved file.');
      return;
    }
    const lyrics = fromCanonicalToLyricsDocument(canonical);
    setSourcePreviewDesc(extractSourceRawFile(lyrics, canonical));
  };

  const openSavedFileMasterJson = async (filePath: string) => {
    const canonical = await lyricsLocalStorageService.loadDocument(filePath);
    if (!canonical) {
      Alert.alert('File Missing', 'Could not read saved file.');
      return;
    }
    setMasterPreviewDoc({
      canonical,
      lyrics: fromCanonicalToLyricsDocument(canonical),
    });
  };

  const exportSavedFileMasterJson = async (filePath: string) => {
    const canonical = await lyricsLocalStorageService.loadDocument(filePath);
    if (!canonical) return;
    await handleExportMasterJson(fromCanonicalToLyricsDocument(canonical), canonical);
  };

  const exportSavedFileBoth = async (filePath: string) => {
    const canonical = await lyricsLocalStorageService.loadDocument(filePath);
    if (!canonical) return;
    await handleExportBoth(fromCanonicalToLyricsDocument(canonical), canonical);
  };

  const useSavedFileNow = async (filePath: string) => {
    const canonical = await lyricsLocalStorageService.loadDocument(filePath);
    if (!canonical) return;
    setDocument(fromCanonicalToLyricsDocument(canonical));
    navigation.navigate('FullScreenLyrics');
  };

  const statusColor = (status: ProviderSearchCardState['status']) => {
    switch (status) {
      case 'found':
        return theme.success;
      case 'searching':
        return theme.accent;
      case 'auth_required':
      case 'network_error':
        return theme.warning;
      default:
        return theme.textMuted;
    }
  };

  // Merge DownloadHistory + LocalFiles without duplicate filePaths
  const combinedDownloads = React.useMemo(() => {
    const byPath = new Map<
      string,
      {
        key: string;
        title: string;
        artist: string;
        provider: string;
        syncLabel: string;
        filePath: string;
        filename: string;
      }
    >();
    downloadHistory.forEach(d => {
      byPath.set(d.filePath, {
        key: d.filePath,
        title: d.title,
        artist: d.artist,
        provider: d.provider,
        syncLabel: d.syncLevel.toUpperCase(),
        filePath: d.filePath,
        filename: d.filename,
      });
    });
    localFiles.forEach(f => {
      if (!byPath.has(f.filePath)) {
        byPath.set(f.filePath, {
          key: f.filePath,
          title: f.title,
          artist: f.artist,
          provider: f.provider,
          syncLabel: f.syncStatus.replace(/_/g, ' ').toUpperCase(),
          filePath: f.filePath,
          filename: f.filename,
        });
      }
    });
    return Array.from(byPath.values());
  }, [downloadHistory, localFiles]);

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
        title="Lyrics Search"
        backLabel="Back"
        onBack={() => navigation.goBack()}
        subtitle="Multi-provider sync search · history · JSON exports"
        rightSlot={
          <View style={styles.quickNav}>
            <Pressable
              onPress={() => navigation.navigate('LyricsLibrary')}
              style={[styles.quickBtn, {borderColor: theme.cardBorder, backgroundColor: theme.surface}]}>
              <Text style={[styles.quickBtnText, {color: theme.accent}]}>LIBRARY</Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('CreateLyrics')}
              style={[styles.quickBtn, {borderColor: theme.accent, backgroundColor: theme.surface}]}>
              <Text style={[styles.quickBtnText, {color: theme.accent}]}>+ CREATE</Text>
            </Pressable>
          </View>
        }
      />

      <BoxySectionHeader theme={theme} label="SEARCH PROVIDERS" />

      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Song title"
        placeholderTextColor={theme.textMuted}
        style={[
          styles.input,
          {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder},
        ]}
      />
      <TextInput
        value={artist}
        onChangeText={setArtist}
        placeholder="Artist name"
        placeholderTextColor={theme.textMuted}
        style={[
          styles.input,
          {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder},
        ]}
      />
      <TextInput
        value={album}
        onChangeText={setAlbum}
        placeholder="Album (optional)"
        placeholderTextColor={theme.textMuted}
        style={[
          styles.input,
          {backgroundColor: theme.surface, color: theme.textPrimary, borderColor: theme.cardBorder},
        ]}
      />

      <Pressable
        testID="lyrics-search-submit-btn"
        onPress={handleSearch}
        style={[styles.searchBtn, {backgroundColor: theme.accent, borderColor: theme.accent}]}>
        <Text style={[styles.searchText, {color: theme.onAccent}]}>
          {isSearching ? 'Searching All Providers…' : 'Search All Providers'}
        </Text>
      </Pressable>

      {feedback ? <Text style={[styles.feedbackText, {color: theme.success}]}>{feedback}</Text> : null}

      {cards.map(card => (
        <View
          key={card.providerId}
          style={[styles.providerCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <View style={styles.providerHeader}>
            <Text style={[styles.providerName, {color: theme.textPrimary}]}>{card.providerName}</Text>
            <View style={styles.statusWrap}>
              {card.status === 'searching' && <ActivityIndicator size="small" color={theme.accent} />}
              <Text
                style={{
                  color: statusColor(card.status),
                  fontFamily: BOXY_MONO_FONT,
                  fontSize: 11,
                  fontWeight: '800',
                }}>
                {card.statusMessage}
              </Text>
            </View>
          </View>

          {card.items.map(item => (
            <View
              key={item.document.id}
              style={[styles.itemBox, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder}]}>
              <Text style={[styles.resultTitle, {color: theme.textPrimary}]} numberOfLines={1}>
                {item.document.title}
              </Text>
              <Text style={[styles.resultSub, {color: theme.textSecondary}]} numberOfLines={1}>
                {item.document.artist}
                {item.document.album ? ` · ${item.document.album}` : ''}
              </Text>
              <Text style={{color: theme.accent, fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '700'}}>
                Sync: {item.document.syncLevel.toUpperCase()} · Match {Math.round(item.confidence * 100)}% ·{' '}
                {item.document.lines.length} lines
              </Text>

              <View style={styles.actionsRow}>
                <Pressable
                  onPress={() => {
                    setDocument(item.document);
                    navigation.navigate('FullScreenLyrics');
                  }}
                  style={[styles.actionBtn, {backgroundColor: theme.accent}]}>
                  <Text style={{color: theme.onAccent, fontSize: 12, fontWeight: '800'}}>Use Now</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleDownload(item.document)}
                  style={[styles.actionBtn, {backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>Download</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleOpenInEditor(item.document)}
                  style={[styles.actionBtn, {backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.accent, fontSize: 12, fontWeight: '700'}}>Edit Sync</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleExportMasterJson(item.document)}
                  style={[styles.actionBtn, {backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.textSecondary, fontSize: 12, fontWeight: '700'}}>Master JSON</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleDownloadPhonemeJson(item.document)}
                  style={[styles.actionBtn, {backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.accent}]}>
                  <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>Phoneme JSON</Text>
                </Pressable>
                <Pressable
                  onPress={() => setSourcePreviewDesc(extractSourceRawFile(item.document))}
                  style={[styles.actionBtn, {backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>Source File</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleExportBoth(item.document)}
                  style={[styles.actionBtn, {backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>Export Both</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ))}

      {/* Previous Search History */}
      <View style={styles.sectionHeaderRow}>
        <View style={{flex: 1}}>
          <BoxySectionHeader theme={theme} label="PREVIOUS SEARCH HISTORY" withDivider />
        </View>
        {searchHistory.length > 0 ? (
          <Pressable
            onPress={() => {
              lyricsHistoryService.clearSearchHistory();
              setSearchHistory([]);
            }}
            style={[styles.smallActionBox, {borderColor: theme.cardBorder, backgroundColor: theme.surface}]}>
            <Text style={[styles.smallActionText, {color: theme.accent}]}>CLEAR</Text>
          </Pressable>
        ) : null}
      </View>

      {searchHistory.length === 0 ? (
        <View style={[styles.emptyCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <Text style={[styles.monoMuted, {color: theme.textMuted}]}>
            Your past lyrics searches will appear here.
          </Text>
        </View>
      ) : (
        searchHistory.map(entry => (
          <View
            key={entry.id}
            style={[styles.historyRow, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <Pressable
              style={{flex: 1, gap: 3}}
              onPress={() => {
                setTitle(entry.title);
                setArtist(entry.artist);
                setAlbum(entry.album ?? '');
                executeSearch(entry.title, entry.artist, entry.album);
              }}>
              <Text style={{color: theme.textPrimary, fontWeight: '800', fontSize: 14}} numberOfLines={1}>
                {entry.title} — {entry.artist}
              </Text>
              <Text style={[styles.monoMuted, {color: theme.textSecondary}]}>
                {entry.resultCount} matches
                {entry.bestSyncLevel ? ` · Best: ${entry.bestSyncLevel.toUpperCase()}` : ''}
                {entry.bestProvider ? ` (${entry.bestProvider})` : ''}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSearchHistory(lyricsHistoryService.removeSearchEntry(entry.id))}
              hitSlop={8}
              style={[styles.removeBox, {borderColor: theme.cardBorder}]}>
              <Text style={{color: theme.textMuted, fontSize: 11, fontWeight: '800'}}>✕</Text>
            </Pressable>
          </View>
        ))
      )}

      {/* Lyrics Download History & Master Files */}
      <View style={styles.sectionHeaderRow}>
        <View style={{flex: 1}}>
          <BoxySectionHeader theme={theme} label="LYRICS DOWNLOAD HISTORY & FILES" withDivider />
        </View>
        <Pressable
          onPress={() => navigation.navigate('LyricsLibrary')}
          style={[styles.smallActionBox, {borderColor: theme.cardBorder, backgroundColor: theme.surface}]}>
          <Text style={[styles.smallActionText, {color: theme.accent}]}>LIBRARY &gt;</Text>
        </Pressable>
      </View>

      {combinedDownloads.length === 0 ? (
        <View style={[styles.emptyCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <Text style={[styles.monoMuted, {color: theme.textMuted}]}>
            Downloaded lyrics, source files, and Lyrq master JSON files appear here.
          </Text>
        </View>
      ) : (
        combinedDownloads.map(item => (
          <View
            key={item.key}
            style={[styles.providerCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.providerHeader}>
              <View style={{flex: 1, gap: 2}}>
                <Text style={{color: theme.textPrimary, fontWeight: '800', fontSize: 14}} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.monoMuted, {color: theme.textSecondary}]} numberOfLines={1}>
                  {item.artist} · {item.provider} · {item.syncLabel}
                </Text>
              </View>
            </View>
            <View style={styles.actionsRow}>
              <Pressable
                onPress={() => useSavedFileNow(item.filePath)}
                style={[styles.actionBtn, {backgroundColor: theme.accent}]}>
                <Text style={{color: theme.onAccent, fontSize: 11, fontWeight: '800'}}>Use Now</Text>
              </Pressable>
              <Pressable
                onPress={() => openSavedFileSource(item.filePath)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderWidth: 1, borderColor: theme.cardBorder}]}>
                <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>
                  Open Source File
                </Text>
              </Pressable>
              <Pressable
                onPress={() => openSavedFileMasterJson(item.filePath)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderWidth: 1, borderColor: theme.cardBorder}]}>
                <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>
                  View Master JSON
                </Text>
              </Pressable>
              <Pressable
                onPress={() => exportSavedFileMasterJson(item.filePath)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderWidth: 1, borderColor: theme.accent}]}>
                <Text style={{color: theme.accent, fontSize: 11, fontWeight: '800'}}>
                  Export Master JSON
                </Text>
              </Pressable>
              <Pressable
                onPress={() => exportSavedFileBoth(item.filePath)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderWidth: 1, borderColor: theme.cardBorder}]}>
                <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '700'}}>
                  Export Both
                </Text>
              </Pressable>
              <Pressable
                onPress={() => navigation.navigate('LyricsSyncEditor', {filePath: item.filePath})}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderWidth: 1, borderColor: theme.cardBorder}]}>
                <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '700'}}>
                  Edit Sync
                </Text>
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
          if (sourcePreviewDesc) handleDownloadDescriptor(sourcePreviewDesc);
        }}
        downloading={downloadingSource}
      />

      {masterPreviewDoc ? (
        <ConvertedLyricsPreviewModal
          visible
          onClose={() => setMasterPreviewDoc(null)}
          canonicalDoc={masterPreviewDoc.canonical}
          lyricsDoc={masterPreviewDoc.lyrics}
        />
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12, paddingBottom: 40},
  quickNav: {flexDirection: 'row', gap: 8},
  quickBtn: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 10, paddingVertical: 6},
  quickBtnText: {fontFamily: BOXY_MONO_FONT, fontSize: 10, fontWeight: '800', letterSpacing: 1},
  input: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: BOXY_MONO_FONT,
  },
  searchBtn: {borderWidth: 1, borderRadius: 0, paddingVertical: 13, alignItems: 'center'},
  searchText: {fontFamily: BOXY_MONO_FONT, fontSize: 13, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase'},
  feedbackText: {fontFamily: BOXY_MONO_FONT, fontSize: 12, fontWeight: '700'},
  providerCard: {borderWidth: 1, borderRadius: 0, padding: spacing.md, gap: 10},
  providerHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  providerName: {fontSize: 15, fontWeight: '800'},
  statusWrap: {flexDirection: 'row', alignItems: 'center', gap: 6},
  itemBox: {borderWidth: 1, borderRadius: 0, padding: 12, gap: 4},
  resultTitle: {fontSize: 16, fontWeight: '800'},
  resultSub: {fontFamily: BOXY_MONO_FONT, fontSize: 12},
  actionsRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6},
  actionBtn: {paddingHorizontal: 11, paddingVertical: 6, borderRadius: 0},
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  smallActionBox: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 2},
  smallActionText: {fontFamily: BOXY_MONO_FONT, fontSize: 10, fontWeight: '800', letterSpacing: 1},
  monoMuted: {fontFamily: BOXY_MONO_FONT, fontSize: 11},
  emptyCard: {borderWidth: 1, borderRadius: 0, padding: spacing.md},
  historyRow: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  removeBox: {
    width: 26,
    height: 26,
    borderWidth: 1,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
