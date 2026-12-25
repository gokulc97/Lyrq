import React, {useCallback, useEffect, useMemo, useState} from 'react';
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
import {capturePlayback, useMusicStore} from '@/app/store/useMusicStore';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {hexWithAlpha} from '@/core/theme/themes';
import {spacing} from '@/core/theme/tokens';
import {DownloadHistoryEntry, SearchHistoryEntry} from '@/core/types';
import {getEffectiveDocumentLanguage} from '@/core/utils/syllabifier';
import {
  BOXY_MONO_FONT,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '@/features/settings/components/BoxySettingsPrimitives';
import {CanonicalLyricsDocument, LocalLyricsIndexItem} from '../canonical/canonicalSchema';
import {fromCanonicalToLyricsDocument} from '../canonical/lyricsJsonParser';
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
import {
  lyricsSearchService,
  ProviderSearchCardState,
  ProviderSearchItem,
} from '../services/lyricsSearchService';
import {
  doesLyricsMatchActiveSession,
  doesSearchResultMatchLibraryItem,
} from '../services/trackSessionMatcher';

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
  const [expandedProviders, setExpandedProviders] = useState<Record<string, boolean>>({});
  const [expandedResults, setExpandedResults] = useState<Record<string, boolean>>({});
  const [isSearching, setIsSearching] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [sourcePreviewDesc, setSourcePreviewDesc] = useState<SourceRawFileDescriptor | null>(null);
  const [lyrqPreviewDoc, setLyrqPreviewDoc] = useState<{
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
    return () => {
      abortRef.current?.abort();
      unsub();
    };
  }, [navigation, loadHistoryAndDownloads]);

  const orderedCards = useMemo(
    () => [...cards].sort((a, b) => b.items.length - a.items.length),
    [cards],
  );

  // Identify the highest-quality result for EACH language across all providers so users
  // can immediately re-find Lyrq's top recommendation even after switching manually.
  const bestDocIdsByLanguage = useMemo(() => {
    const byLang = new Map<string, ProviderSearchItem[]>();
    for (const card of cards) {
      for (const item of card.items) {
        const lang = getEffectiveDocumentLanguage(item.document);
        const list = byLang.get(lang);
        if (list) list.push(item);
        else byLang.set(lang, [item]);
      }
    }
    const winners = new Set<string>();
    byLang.forEach(group => {
      group.sort((a, b) => {
        const sDiff =
          (SYNC_ORDER[b.document.syncLevel] ?? 1) -
          (SYNC_ORDER[a.document.syncLevel] ?? 1);
        if (sDiff !== 0) return sDiff;
        const tA =
          a.document.timingSource === 'native'
            ? 2
            : a.document.timingSource === 'aligned'
            ? 1
            : 0;
        const tB =
          b.document.timingSource === 'native'
            ? 2
            : b.document.timingSource === 'aligned'
            ? 1
            : 0;
        if (tA !== tB) return tB - tA;
        return b.confidence - a.confidence;
      });
      if (group[0]) winners.add(group[0].document.id);
    });
    return winners;
  }, [cards]);

  const toggleProvider = (providerId: string) => {
    setExpandedProviders(prev => ({...prev, [providerId]: !prev[providerId]}));
  };

  const toggleResult = (docId: string) => {
    setExpandedResults(prev => ({...prev, [docId]: !prev[docId]}));
  };

  const executeSearch = async (qTitle: string, qArtist: string, qAlbum?: string) => {
    if (!qTitle.trim() || !qArtist.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setExpandedProviders({});
    setExpandedResults({});
    setIsSearching(true);
    setFeedback(null);
    try {
      const finalCards = await lyricsSearchService.searchAllProviders(
        {
          title: qTitle.trim(),
          artist: qArtist.trim(),
          album: qAlbum?.trim() || undefined,
          durationMs:
            session &&
            session.title.trim() === qTitle.trim() &&
            session.artist.trim() === qArtist.trim()
              ? session.durationMs
              : undefined,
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

  const buildTrackContextForDoc = (doc: LyricsDocument) =>
    session && doesLyricsMatchActiveSession(session, doc.title, doc.artist, doc.album, doc.durationMs)
      ? {
          title: session.title,
          artist: session.artist,
          album: session.album,
          durationMs: session.durationMs,
        }
      : null;

  const handleAddToLibrary = async (doc: LyricsDocument) => {
    try {
      const isCurrent = capturePlayback();
      const trackContext = buildTrackContextForDoc(doc);
      const res = await lyricsDownloadService.downloadProviderDocument(doc, {
        autoDownloaded: false,
        userSelected: true,
        replaceExistingMatches: true,
        trackContext,
      });
      if (trackContext && isCurrent() && useLyricsStore.getState().lastTrackSignature) {
        useLyricsStore
          .getState()
          .syncReplacedLibraryVariant(doc, res.canonical, res.filePath);
      }
      await loadHistoryAndDownloads();
      setFeedback(`Added manually to Library (Lyrq JSON + Source): ${res.filename}`);
      Alert.alert(
        'Added to Library',
        `Saved Source File & Lyrq JSON offline for "${doc.title}". You can edit sync in Library.`,
      );
    } catch (e) {
      Alert.alert('Save Failed', (e as Error).message);
    }
  };

  const handleDownloadLyrqJson = async (
    doc: LyricsDocument,
    existingCanonical?: CanonicalLyricsDocument,
  ) => {
    try {
      const res = await lyricsDownloadService.downloadConvertedPhonemeJson(
        doc,
        existingCanonical,
        {saveToLibrary: false},
      );
      setFeedback(
        res.safUri
          ? `Lyrq JSON exported: ${res.filename}`
          : `Export cancelled for ${res.filename}`,
      );
      Alert.alert(
        'Lyrq JSON Export',
        res.safUri
          ? `Exported ${res.filename} to your selected folder.`
          : `Export cancelled for ${res.filename}.`,
      );
    } catch (e) {
      Alert.alert('Lyrq JSON Error', (e as Error).message);
    }
  };

  const handleExportSourceDoc = async (
    doc: LyricsDocument,
    existingCanonical?: CanonicalLyricsDocument,
  ) => {
    try {
      const res = await lyricsDownloadService.downloadRawSourceFile(doc, existingCanonical);
      if (res.safUri) {
        setFeedback(`Exported Source: ${res.descriptor.suggestedFilename}`);
        Alert.alert(
          'Source File Exported',
          `Saved ${res.descriptor.suggestedFilename} (${res.descriptor.formatLabel})`,
        );
      } else {
        Alert.alert(
          'Source Export',
          `Export cancelled for ${res.descriptor.suggestedFilename}`,
        );
      }
    } catch (e) {
      Alert.alert('Source Export Error', (e as Error).message);
    }
  };

  const handleUseNowDoc = async (doc: LyricsDocument) => {
    const isCurrent = capturePlayback();
    try {
      const saved = await lyricsDownloadService.downloadProviderDocument(doc, {
        autoDownloaded: false,
        userSelected: true,
        replaceExistingMatches: true,
        trackContext: buildTrackContextForDoc(doc),
      });
      if (!isCurrent()) return;
      useLyricsStore
        .getState()
        .setReplacedTrackDocument(doc, saved.canonical, saved.filePath);
    } catch {
      if (!isCurrent()) return;
      setDocument(doc);
    }
    void loadHistoryAndDownloads().catch(() => {});
    navigation.navigate('HomeLyrics');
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
        setFeedback(`Exported source: ${descriptor.suggestedFilename}`);
        Alert.alert('Source Exported', `Saved ${descriptor.suggestedFilename}`);
      }
    } catch (e) {
      Alert.alert('Source Export Error', (e as Error).message);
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

  const openSavedFileLyrqJson = async (filePath: string) => {
    const canonical = await lyricsLocalStorageService.loadDocument(filePath);
    if (!canonical) {
      Alert.alert('File Missing', 'Could not read saved file.');
      return;
    }
    setLyrqPreviewDoc({
      canonical,
      lyrics: fromCanonicalToLyricsDocument(canonical),
    });
  };

  const exportSavedFileLyrqJson = async (filePath: string) => {
    const canonical = await lyricsLocalStorageService.loadDocument(filePath);
    if (!canonical) return;
    await handleDownloadLyrqJson(fromCanonicalToLyricsDocument(canonical), canonical);
  };

  const exportSavedFileSource = async (filePath: string) => {
    const canonical = await lyricsLocalStorageService.loadDocument(filePath);
    if (!canonical) return;
    await handleExportSourceDoc(fromCanonicalToLyricsDocument(canonical), canonical);
  };

  const handleUseSavedFile = async (filePath: string) => {
    const isCurrent = capturePlayback();
    const canonical = await lyricsLocalStorageService.loadDocument(filePath);
    if (!isCurrent()) return;
    if (!canonical) {
      Alert.alert('File Missing', 'Could not read saved file.');
      return;
    }
    useLyricsStore.getState().setReplacedTrackDocument(
      fromCanonicalToLyricsDocument(canonical), canonical, filePath,
    );
    navigation.navigate('HomeLyrics');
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

  const combinedDownloads = useMemo(() => {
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
    localFiles
      .filter(f => f.category !== 'Exports')
      .forEach(f => {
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
        subtitle="Multi-provider sync search · history · Lyrq JSON & source"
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

      {orderedCards.map(card => {
        const hasItems = card.items.length > 0;
        const isProviderExpanded = hasItems && Boolean(expandedProviders[card.providerId]);
        const providerHasBest = card.items.some(it =>
          bestDocIdsByLanguage.has(it.document.id),
        );
        return (
          <View
            key={card.providerId}
            style={[
              styles.providerCard,
              {
                backgroundColor: theme.surface,
                borderColor: providerHasBest ? theme.accent : theme.cardBorder,
              },
            ]}>
            <Pressable
              testID={`search-provider-expander-${card.providerId}`}
              disabled={!hasItems}
              accessibilityRole="button"
              onPress={() => hasItems && toggleProvider(card.providerId)}
              style={styles.providerHeader}>
              <View style={styles.providerTitleGroup}>
                <Text style={[styles.providerName, {color: theme.textPrimary}]} numberOfLines={1}>
                  {card.providerName}
                </Text>
                {providerHasBest ? (
                  <View
                    testID={`search-provider-best-${card.providerId}`}
                    style={[styles.bestBadge, {backgroundColor: hexWithAlpha(theme.accent, 0.16), borderColor: theme.accent}]}>
                    <Text style={[styles.bestBadgeText, {color: theme.accent}]}>★ BEST</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.statusWrap}>
                {card.status === 'searching' && <ActivityIndicator size="small" color={theme.accent} />}
                <Text
                  numberOfLines={2}
                  style={{
                    color: statusColor(card.status),
                    fontFamily: BOXY_MONO_FONT,
                    fontSize: 11,
                    fontWeight: '800',
                    flexShrink: 1,
                    textAlign: 'right',
                  }}>
                  {card.statusMessage}
                </Text>
                {hasItems ? (
                  <View style={[styles.expanderBox, {borderColor: theme.cardBorder}]}>
                    <Text style={{color: theme.accent, fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '900'}}>
                      {isProviderExpanded ? '▾' : '▸'}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>

            {isProviderExpanded
              ? card.items.map(item => {
                  const matchesPlayingSong = doesLyricsMatchActiveSession(
                    session,
                    item.document.title,
                    item.document.artist,
                    item.document.album,
                    item.document.durationMs,
                  );
                  const isAdded = Boolean(item.libraryFilePath) || localFiles.some(f =>
                    doesSearchResultMatchLibraryItem(f, item.document),
                  );
                  const isBestForLanguage = bestDocIdsByLanguage.has(item.document.id);
                  const resultKey = item.libraryFilePath ?? item.document.id;
                  const isResultExpanded = Boolean(expandedResults[resultKey]);
                  const langShort = (item.document.language || 'und').trim().toUpperCase();
                  const formatLabel = (item.document.originalFormat ?? 'LRC').toUpperCase();

                  return (
                    <View
                      key={resultKey}
                      testID={`search-result-card-${item.document.id}`}
                      style={[
                        styles.itemBox,
                        {
                          backgroundColor: isBestForLanguage
                            ? hexWithAlpha(theme.accent, 0.08)
                            : theme.surfaceElevated,
                          borderColor: isBestForLanguage ? theme.accent : theme.cardBorder,
                          borderWidth: isBestForLanguage ? 1.5 : 1,
                        },
                      ]}>
                      <Pressable
                        testID={`search-result-expander-${item.document.id}`}
                        accessibilityRole="button"
                        onPress={() => toggleResult(resultKey)}
                        style={styles.resultHeaderBtn}>
                        <View style={styles.resultTopRow}>
                          <Text
                            style={[styles.resultTitle, {color: theme.textPrimary}]}
                            numberOfLines={1}>
                            {item.document.title}
                          </Text>
                          <View style={styles.resultRightTop}>
                            {isBestForLanguage ? (
                              <View
                                testID={`search-best-badge-${item.document.id}`}
                                style={[
                                  styles.bestBadge,
                                  {backgroundColor: theme.accent, borderColor: theme.accent},
                                ]}>
                                <Text style={[styles.bestBadgeText, {color: theme.onAccent}]}>
                                  ★ BEST ({langShort})
                                </Text>
                              </View>
                            ) : null}
                            {isAdded ? (
                              <View
                                testID={`search-added-badge-${item.document.id}`}
                                style={[styles.addedBadge, {borderColor: theme.success, backgroundColor: theme.surface}]}>
                                <Text style={[styles.addedBadgeText, {color: theme.success}]}>
                                  ADDED ✓
                                </Text>
                              </View>
                            ) : null}
                            <View style={[styles.expanderBox, {borderColor: theme.cardBorder}]}>
                              <Text style={{color: theme.accent, fontFamily: BOXY_MONO_FONT, fontSize: 10, fontWeight: '900'}}>
                                {isResultExpanded ? '▾' : '▸'}
                              </Text>
                            </View>
                          </View>
                        </View>

                        <Text style={[styles.resultSub, {color: theme.textSecondary}]} numberOfLines={1}>
                          {item.document.artist}
                          {item.document.album ? ` · ${item.document.album}` : ''}
                        </Text>

                        <Text
                          style={{
                            color: theme.accent,
                            fontFamily: BOXY_MONO_FONT,
                            fontSize: 11,
                            fontWeight: '700',
                          }}>
                          {langShort} · {Math.round(item.confidence * 100)}% ·{' '}
                          {item.document.lines.length} lines ·{' '}
                          {item.document.syncLevel.toUpperCase()} · {formatLabel}
                        </Text>
                      </Pressable>

                      {isResultExpanded ? (
                        <View style={[styles.actionsWrapBox, {borderTopColor: theme.cardBorder}]}>
                          <View style={styles.actionsRow}>
                            {matchesPlayingSong ? (
                              <Pressable
                                testID={`search-use-now-${item.document.id}`}
                                onPress={() => item.libraryFilePath
                                  ? handleUseSavedFile(item.libraryFilePath)
                                  : handleUseNowDoc(item.document)}
                                style={[styles.actionBtn, {backgroundColor: theme.accent}]}>
                                <Text style={{color: theme.onAccent, fontSize: 12, fontWeight: '800'}}>
                                  Use Now
                                </Text>
                              </Pressable>
                            ) : null}
                            {!isAdded ? (
                              <Pressable
                                testID={`search-add-library-${item.document.id}`}
                                onPress={() => handleAddToLibrary(item.document)}
                                style={[
                                  styles.actionBtn,
                                  {
                                    backgroundColor: theme.surface,
                                    borderWidth: 1,
                                    borderColor: theme.accent,
                                  },
                                ]}>
                                <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>
                                  Add to Library
                                </Text>
                              </Pressable>
                            ) : null}
                            <Pressable
                              testID={`search-lyrq-json-${item.document.id}`}
                              onPress={() => item.libraryFilePath
                                ? exportSavedFileLyrqJson(item.libraryFilePath)
                                : handleDownloadLyrqJson(item.document)}
                              style={[
                                styles.actionBtn,
                                {
                                  backgroundColor: theme.surface,
                                  borderWidth: 1,
                                  borderColor: theme.cardBorder,
                                },
                              ]}>
                              <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
                                Lyrq JSON
                              </Text>
                            </Pressable>
                            <Pressable
                              testID={`search-source-file-${item.document.id}`}
                              onPress={() => item.libraryFilePath
                                ? openSavedFileSource(item.libraryFilePath)
                                : setSourcePreviewDesc(extractSourceRawFile(item.document))}
                              style={[
                                styles.actionBtn,
                                {
                                  backgroundColor: theme.surface,
                                  borderWidth: 1,
                                  borderColor: theme.cardBorder,
                                },
                              ]}>
                              <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>
                                Source File
                              </Text>
                            </Pressable>
                            <Pressable
                              testID={`search-export-source-${item.document.id}`}
                              onPress={() => item.libraryFilePath
                                ? exportSavedFileSource(item.libraryFilePath)
                                : handleExportSourceDoc(item.document)}
                              style={[
                                styles.actionBtn,
                                {
                                  backgroundColor: theme.surface,
                                  borderWidth: 1,
                                  borderColor: theme.cardBorder,
                                },
                              ]}>
                              <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>
                                Export Source
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  );
                })
              : null}
          </View>
        );
      })}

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
            Auto-downloaded and saved lyrics, source files, and Lyrq JSON files appear here.
          </Text>
        </View>
      ) : (
        combinedDownloads.map(item => {
          const matchesPlaying = doesLyricsMatchActiveSession(session, item.title, item.artist);
          return (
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
                {matchesPlaying ? (
                  <Pressable
                    onPress={() => handleUseSavedFile(item.filePath)}
                    style={[styles.actionBtn, {backgroundColor: theme.accent}]}>
                    <Text style={{color: theme.onAccent, fontSize: 11, fontWeight: '800'}}>Use Now</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => openSavedFileSource(item.filePath)}
                  style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderWidth: 1, borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>
                    Source File
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => openSavedFileLyrqJson(item.filePath)}
                  style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderWidth: 1, borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>
                    View Lyrq JSON
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => exportSavedFileLyrqJson(item.filePath)}
                  style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderWidth: 1, borderColor: theme.accent}]}>
                  <Text style={{color: theme.accent, fontSize: 11, fontWeight: '800'}}>
                    Export Lyrq JSON
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => exportSavedFileSource(item.filePath)}
                  style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderWidth: 1, borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '700'}}>
                    Export Source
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
          );
        })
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

      {lyrqPreviewDoc ? (
        <ConvertedLyricsPreviewModal
          visible
          onClose={() => setLyrqPreviewDoc(null)}
          canonicalDoc={lyrqPreviewDoc.canonical}
          lyricsDoc={lyrqPreviewDoc.lyrics}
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
  providerHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10},
  providerTitleGroup: {flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, flex: 1},
  providerName: {fontSize: 15, fontWeight: '800', flexShrink: 1},
  bestBadge: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 6, paddingVertical: 2},
  bestBadgeText: {fontFamily: BOXY_MONO_FONT, fontSize: 9.5, fontWeight: '900'},
  statusWrap: {flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, maxWidth: '62%'},
  expanderBox: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBox: {borderWidth: 1, borderRadius: 0, padding: 12, gap: 8},
  resultHeaderBtn: {gap: 4},
  resultTopRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  resultTitle: {fontSize: 15, fontWeight: '800', flex: 1},
  resultRightTop: {flexDirection: 'row', alignItems: 'center', gap: 6},
  addedBadge: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 7, paddingVertical: 2},
  addedBadgeText: {fontFamily: BOXY_MONO_FONT, fontSize: 10, fontWeight: '900'},
  resultSub: {fontFamily: BOXY_MONO_FONT, fontSize: 12},
  actionsWrapBox: {borderTopWidth: 1, paddingTop: 8},
  actionsRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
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
