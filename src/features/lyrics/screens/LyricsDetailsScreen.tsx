import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {EyeIcon, ResetIcon} from '@/core/components/LyricsIcons';
import {lyricsDiscoveryEngine} from '../engine/lyricsDiscoveryEngine';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {hexWithAlpha} from '@/core/theme/themes';
import {spacing} from '@/core/theme/tokens';
import {formatDurationMs} from '@/core/utils/formatTime';
import {
  formatLyricsLanguageLabel,
  getEffectiveDocumentLanguage,
  normalizeLanguageCode,
} from '@/core/utils/syllabifier';
import {
  BOXY_MONO_FONT,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '@/features/settings/components/BoxySettingsPrimitives';
import {CanonicalLyricsDocument} from '../canonical/canonicalSchema';
import {fromCanonicalToLyricsDocument} from '../canonical/lyricsJsonParser';
import {ConvertedLyricsPreviewModal} from '../components/ConvertedLyricsPreviewModal';
import {SourceCodePreviewModal} from '../components/SourceCodePreviewModal';
import {LyricsDocument} from '../models/lyrics';
import {lyricsDownloadService} from '../services/lyricsDownloadService';
import {lyricsHistoryService} from '../services/lyricsHistoryService';
import {lyricsLocalStorageService} from '../services/lyricsLocalStorageService';
import {
  buildLyrqPhonemeDownloadDocument,
  extractSourceRawFile,
} from '../services/lyricsPhonemeExportConverter';
import {
  buildLyricsProvenanceReport,
  CapabilitySupportStatus,
  formatCapabilityLabel,
  getProviderCapabilitiesCatalog,
  LevelProvenanceStatus,
} from '../services/lyricsProvenanceService';
import {
  doesLyricsMatchActiveSession,
  sameRecording,
  formatLibraryOriginLabel,
  getEffectiveSourceSyncLevel,
  getLibraryOriginType,
} from '../services/trackSessionMatcher';
import {useLyricsEditorStore} from '../store/useLyricsEditorStore';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsDetails'>;
type DetailsTab = 'source' | 'lyrq';

interface LanguageVariantEntry {
  lang: string;
  lyricsDoc: LyricsDocument;
  canonicalDoc: CanonicalLyricsDocument | null;
  filePath: string | null;
}

function formatTimestampIso(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
}

/**
 * Boxy Lyrics Information Page:
 * 1. Song Information Card (pure song identity metadata only)
 * 2. Language Tabs when a song has one or multiple language lyrics files saved/available
 * 3. Per-Language File Details, Document Actions (Use Now / Rename / Delete),
 *    Collapsible Conversion & Capabilities Info, and Source / Lyrq Tabs.
 */
export const LyricsDetailsScreen: React.FC<Props> = ({navigation, route}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const storeDoc = useLyricsStore(s => s.document);
  const storeCanonical = useLyricsStore(s => s.canonicalDocument);
  const storeDocsByLang = useLyricsStore(s => s.documentsByLanguage);
  const storeCanonicalByLang = useLyricsStore(s => s.canonicalByLanguage);
  const storePathsByLang = useLyricsStore(s => s.libraryFilePathsByLanguage);
  const storeActiveLang = useLyricsStore(s => s.activeLanguage);
  const storeLibraryFilePath = useLyricsStore(s => s.libraryFilePath);
  const setDocument = useLyricsStore(s => s.setDocument);
  const switchActiveLanguage = useLyricsStore(s => s.switchActiveLanguage);
  const fromCache = useLyricsStore(s => s.fromCache);
  const session = useMusicStore(s => s.session);
  const activeDisplayMode = useSettingsStore(s => s.lyricsDisplayMode);
  const loadIntoEditor = useLyricsEditorStore(s => s.loadDocument);

  const [diskVariants, setDiskVariants] = useState<LanguageVariantEntry[]>([]);
  const [selectedLang, setSelectedLang] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailsTab>('source');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sourceCodeOpen, setSourceCodeOpen] = useState(false);
  const [downloadingSource, setDownloadingSource] = useState(false);
  const [downloadingPhonemeJson, setDownloadingPhonemeJson] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [capabilitiesExpanded, setCapabilitiesExpanded] = useState(false);
  const [conversionExpanded, setConversionExpanded] = useState(false);

  const routeFilePath = route?.params?.filePath ?? null;
  const routeParamCanonical = route?.params?.canonicalDocument ?? null;

  const variantRequest = useRef({version: 0}).current;
  const loadVariants = useCallback(async () => {
    const request = ++variantRequest.version;
    try {
      const targetPath = routeFilePath ?? storeLibraryFilePath ?? null;
      let anchorDoc: LyricsDocument | null = null;
      let anchorCanonical: CanonicalLyricsDocument | null = routeParamCanonical;
      let anchorLang: string | null = null;

      if (targetPath) {
        const loaded = await lyricsLocalStorageService.loadDocument(targetPath).catch(() => null);
        if (loaded) {
          anchorCanonical = loaded;
          anchorDoc = fromCanonicalToLyricsDocument(loaded);
          anchorLang = getEffectiveDocumentLanguage(anchorDoc);
        }
      } else if (anchorCanonical) {
        anchorDoc = fromCanonicalToLyricsDocument(anchorCanonical);
        anchorLang = getEffectiveDocumentLanguage(anchorDoc);
      } else if (storeDoc) {
        anchorDoc = storeDoc;
        anchorCanonical = storeCanonical;
        anchorLang = storeActiveLang ?? getEffectiveDocumentLanguage(storeDoc);
      }

      if (request !== variantRequest.version) return;
      if (!anchorDoc) {
        setDiskVariants([]);
        return;
      }

      const matches = await lyricsLocalStorageService
        .findAllForTrack(
          anchorDoc.artist,
          anchorDoc.title,
          anchorDoc.album,
          anchorDoc.durationMs,
        )
        .catch(() => []);

      const byLang = new Map<string, LanguageVariantEntry>();

      // Ensure anchor variant stays mapped to its explicit filePath first
      if (anchorLang) {
        byLang.set(anchorLang, {
          lang: anchorLang,
          lyricsDoc: anchorDoc,
          canonicalDoc: anchorCanonical,
          filePath: targetPath,
        });
      }

      for (const m of matches) {
        const doc = fromCanonicalToLyricsDocument(m.canonical);
        const lang = getEffectiveDocumentLanguage(doc);
        const existing = byLang.get(lang);
        if (!existing || (!existing.filePath && m.indexItem.filePath)) {
          byLang.set(lang, {
            lang,
            lyricsDoc: doc,
            canonicalDoc: m.canonical,
            filePath: m.indexItem.filePath,
          });
        }
      }

      // Include any in-memory active track languages if viewing the currently playing song
      if (!routeFilePath && !routeParamCanonical && storeDoc && sameRecording(storeDoc, anchorDoc)) {
        for (const [k, memDoc] of Object.entries(storeDocsByLang)) {
          const lang = normalizeLanguageCode(k);
          if (!byLang.has(lang)) {
            byLang.set(lang, {
              lang,
              lyricsDoc: memDoc,
              canonicalDoc: storeCanonicalByLang[lang] ?? memDoc.canonicalSource ?? null,
              filePath: storePathsByLang[lang] ?? null,
            });
          }
        }
      }

      if (request !== variantRequest.version) return;
      const collected = Array.from(byLang.values());
      setDiskVariants(collected);
      setSelectedLang(prev => {
        if (prev && byLang.has(prev)) return prev;
        if (anchorLang && byLang.has(anchorLang)) return anchorLang;
        return collected[0]?.lang ?? null;
      });
    } catch {
      // Retain synchronous fallback below
    }
  }, [
    variantRequest,
    routeFilePath,
    routeParamCanonical,
    storeLibraryFilePath,
    storeDoc,
    storeCanonical,
    storeActiveLang,
    storeDocsByLang,
    storeCanonicalByLang,
    storePathsByLang,
  ]);

  useEffect(() => {
    loadVariants();
    const unsub = navigation.addListener?.('focus', loadVariants);
    return () => {
      variantRequest.version++;
      if (typeof unsub === 'function') unsub();
    };
  }, [navigation, loadVariants, variantRequest]);

  const variants: LanguageVariantEntry[] = useMemo(() => {
    const diskAnchor = diskVariants[0]?.lyricsDoc;
    if (diskAnchor && (routeFilePath || routeParamCanonical || (storeDoc && sameRecording(storeDoc, diskAnchor)))) {
      return diskVariants;
    }
    if (routeParamCanonical) {
      const d = fromCanonicalToLyricsDocument(routeParamCanonical);
      return [
        {
          lang: getEffectiveDocumentLanguage(d),
          lyricsDoc: d,
          canonicalDoc: routeParamCanonical,
          filePath: routeFilePath,
        },
      ];
    }
    const storeKeys = Object.keys(storeDocsByLang);
    if (!routeFilePath && storeKeys.length > 0 && storeDoc) {
      const out: LanguageVariantEntry[] = [];
      for (const k of storeKeys) {
        const d = storeDocsByLang[k]!;
        if (sameRecording(d, storeDoc)) {
          out.push({
            lang: normalizeLanguageCode(k),
            lyricsDoc: d,
            canonicalDoc: storeCanonicalByLang[k] ?? d.canonicalSource ?? null,
            filePath: storePathsByLang[k] ?? null,
          });
        }
      }
      if (out.length > 0) return out;
    }
    if (storeDoc && !routeFilePath) {
      return [
        {
          lang: storeActiveLang ?? getEffectiveDocumentLanguage(storeDoc),
          lyricsDoc: storeDoc,
          canonicalDoc: storeCanonical,
          filePath: storeLibraryFilePath ?? null,
        },
      ];
    }
    return [];
  }, [
    diskVariants,
    routeParamCanonical,
    routeFilePath,
    storeDocsByLang,
    storeDoc,
    storeCanonicalByLang,
    storePathsByLang,
    storeActiveLang,
    storeCanonical,
    storeLibraryFilePath,
  ]);

  const activeVariant = useMemo(() => {
    if (variants.length === 0) return null;
    if (selectedLang) {
      const found = variants.find(v => v.lang === selectedLang);
      if (found) return found;
    }
    return variants[0]!;
  }, [variants, selectedLang]);

  const effectiveLyricsDoc = activeVariant?.lyricsDoc ?? null;
  const effectiveCanonical = activeVariant?.canonicalDoc ?? null;
  const managedFilePath = activeVariant?.filePath ?? null;

  const songAnchorDoc = variants[0]?.lyricsDoc ?? effectiveLyricsDoc;

  const provenance = useMemo(() => {
    if (!effectiveLyricsDoc) return null;
    return buildLyricsProvenanceReport({
      lyricsDoc: effectiveLyricsDoc,
      canonicalDoc: effectiveCanonical,
      activeDisplayMode,
    });
  }, [effectiveLyricsDoc, effectiveCanonical, activeDisplayMode]);

  const capabilities = useMemo(() => getProviderCapabilitiesCatalog(), []);

  const sourceRawFile = useMemo(
    () =>
      extractSourceRawFile(
        effectiveLyricsDoc,
        provenance?.convertedCanonical ?? effectiveCanonical,
      ),
    [effectiveLyricsDoc, provenance?.convertedCanonical, effectiveCanonical],
  );

  const phonemeConversion = useMemo(() => {
    if (!effectiveLyricsDoc && !provenance?.convertedCanonical) return null;
    try {
      return buildLyrqPhonemeDownloadDocument(
        effectiveLyricsDoc,
        provenance?.convertedCanonical,
      );
    } catch {
      return null;
    }
  }, [effectiveLyricsDoc, provenance?.convertedCanonical]);

  const sessionMatchesTrack = Boolean(
    effectiveLyricsDoc &&
      doesLyricsMatchActiveSession(
        session,
        effectiveLyricsDoc.title,
        effectiveLyricsDoc.artist,
        effectiveLyricsDoc.album,
        effectiveLyricsDoc.durationMs,
      ),
  );
  const artworkUri = sessionMatchesTrack ? session?.artworkUri : undefined;

  const capabilityColor = (st: CapabilitySupportStatus) => {
    switch (st) {
      case 'supported':
        return theme.success;
      case 'conditional':
      case 'plain_only':
      case 'metadata_only':
        return theme.warning;
      case 'unknown':
        return theme.textSecondary;
      default:
        return theme.textMuted;
    }
  };

  const levelStatusColor = (st: LevelProvenanceStatus) => {
    switch (st) {
      case 'Source-provided':
      case 'Verified':
        return theme.success;
      case 'Manually edited':
        return theme.accent;
      case 'Generated by Lyrq':
        return theme.warning;
      case 'Needs review':
        return theme.danger;
      default:
        return theme.textMuted;
    }
  };

  const handleSelectLanguage = (lang: string) => {
    setSelectedLang(lang);
    setRenameOpen(false);
    setActionFeedback(null);
  };

  const handleOpenEditor = () => {
    if (!provenance) return;
    loadIntoEditor(provenance.convertedCanonical, managedFilePath ?? null);
    navigation.navigate('LyricsSyncEditor', {
      filePath: managedFilePath ?? undefined,
    });
  };

  const handleUseNow = () => {
    if (!effectiveLyricsDoc) return;
    const lang = activeVariant?.lang ?? getEffectiveDocumentLanguage(effectiveLyricsDoc);
    if (storeDocsByLang[lang] && sameRecording(storeDocsByLang[lang]!, effectiveLyricsDoc)) {
      switchActiveLanguage(lang);
    } else {
      setDocument(effectiveLyricsDoc);
    }
    navigation.navigate('HomeLyrics');
  };

  const handleDownloadPhonemeJson = async () => {
    if (!provenance) return;
    setDownloadingPhonemeJson(true);
    try {
      const res = await lyricsDownloadService.downloadConvertedPhonemeJson(
        effectiveLyricsDoc,
        provenance.convertedCanonical,
        {saveToLibrary: false},
      );
      const sum = res.canonical.processing.conversionSummary;
      const confLine = sum
        ? `\nConfidence — LINE ${Math.round(sum.lineConfidence * 100)}% · WORD ${Math.round(sum.wordConfidence * 100)}% · SYL ${Math.round(sum.syllableConfidence * 100)}% · PHN ${Math.round(sum.phonemeConfidence * 100)}%`
        : '';
      if (res.safUri) {
        setActionFeedback(`Exported Lyrq JSON: ${res.filename}`);
      }
      Alert.alert(
        'Lyrq JSON Download',
        res.safUri
          ? `Exported ${res.filename} to Downloads${confLine}`
          : `Export cancelled for ${res.filename}`,
      );
    } catch (e) {
      Alert.alert('Download Error', (e as Error).message);
    } finally {
      setDownloadingPhonemeJson(false);
    }
  };

  const handleDownloadSourceFile = async () => {
    if (!provenance) return;
    setDownloadingSource(true);
    try {
      const res = await lyricsDownloadService.downloadRawSourceFile(
        effectiveLyricsDoc,
        provenance.convertedCanonical,
      );
      if (res.safUri) {
        setActionFeedback(`Downloaded Source: ${res.descriptor.suggestedFilename}`);
      }
      Alert.alert(
        'Source File Downloaded',
        res.safUri
          ? `Saved ${res.descriptor.suggestedFilename} (${res.descriptor.formatLabel})`
          : `Export cancelled for ${res.descriptor.suggestedFilename}`,
      );
    } catch (e) {
      Alert.alert('Source Download Error', (e as Error).message);
    } finally {
      setDownloadingSource(false);
    }
  };

  const handleStartRename = () => {
    if (!managedFilePath) return;
    const baseName = (
      managedFilePath.split(/[\\/]/).pop() ?? effectiveLyricsDoc?.title ?? 'Lyrics'
    ).replace(/\.json$/i, '');
    setRenameText(baseName);
    setRenameOpen(true);
  };

  const handleConfirmRename = async () => {
    if (!managedFilePath || !renameText.trim()) return;
    try {
      const renamed = await lyricsLocalStorageService.renameDocument(
        managedFilePath,
        renameText.trim(),
      );
      if (!renamed) {
        Alert.alert('Rename Failed', 'Could not rename the saved lyrics document.');
        return;
      }
      setDiskVariants(prev =>
        prev.map(v =>
          v.filePath === managedFilePath ? {...v, filePath: renamed.filePath} : v,
        ),
      );
      setRenameOpen(false);
      setActionFeedback(`Renamed to ${renamed.filename}`);
    } catch (e) {
      Alert.alert('Rename Failed', (e as Error).message);
    }
  };

  const handleDelete = () => {
    if (!managedFilePath || !effectiveLyricsDoc) return;
    Alert.alert(
      'Delete Lyrics',
      `Delete "${effectiveLyricsDoc.title}" (${(activeVariant?.lang ?? 'und').toUpperCase()}) and its saved Source + Lyrq JSON files?`,
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const removedPath = managedFilePath;
            await lyricsLocalStorageService.deleteDocument(removedPath);
            lyricsHistoryService.removeDownloadEntry(removedPath);
            const remaining = diskVariants.filter(v => v.filePath !== removedPath);
            if (remaining.length > 0) {
              setDiskVariants(remaining);
              setSelectedLang(remaining[0]!.lang);
              setActionFeedback(`Deleted ${removedPath.split(/[\\/]/).pop()}`);
            } else {
              navigation.goBack();
            }
          },
        },
      ],
    );
  };

  const handleResetToBestOnline = async (isCurrent: () => boolean) => {
    const anchor = songAnchorDoc;
    if (!anchor || resetting || (!routeFilePath && !isCurrent())) return;
    setResetting(true);
    setActionFeedback(null);
    try {
      const latestSettings = useSettingsStore.getState();
      const discovery = await lyricsDiscoveryEngine.discover(
        {
          title: anchor.title,
          artist: anchor.artist,
          album: anchor.album,
          durationMs: anchor.durationMs > 0 ? anchor.durationMs : undefined,
        },
        {
          bypassCache: true,
          autoSelectBestSync: latestSettings.autoSelectBestSync,
          preferredSyncMode: latestSettings.preferredSyncMode,
          preferredLanguage: latestSettings.defaultLyricsLanguage,
          autoConvertToPhoneme: latestSettings.autoConvertToPhoneme,
        },
      );

      const onlineByLang =
        discovery.documentsByLanguage && Object.keys(discovery.documentsByLanguage).length > 0
          ? discovery.documentsByLanguage
          : discovery.document
          ? {[getEffectiveDocumentLanguage(discovery.document)]: discovery.document}
          : {};

      const discoveredLangs = Object.keys(onlineByLang);
      if (discoveredLangs.length === 0) {
        Alert.alert('Reset Unavailable', 'No lyrics found across providers for this track.');
        return;
      }

      const nextDocs: Record<string, LyricsDocument> = {};
      const nextCanonical: Record<string, CanonicalLyricsDocument> = {};
      const nextPaths: Record<string, string> = {};

      for (const [lang, onlineDoc] of Object.entries(onlineByLang)) {
        const saved = await lyricsDownloadService.downloadProviderDocument(onlineDoc, {
          autoDownloaded: true,
          userSelected: false,
          replaceExistingMatches: true,
          trackContext: {
            title: anchor.title,
            artist: anchor.artist,
            album: anchor.album,
            durationMs: anchor.durationMs > 0 ? anchor.durationMs : undefined,
          },
        });
        nextDocs[lang] = onlineDoc;
        nextCanonical[lang] = saved.canonical;
        if (saved.filePath) {
          nextPaths[lang] = saved.filePath;
        }
      }

      const current = useLyricsStore.getState().document;
      if (isCurrent() && current && sameRecording(current, anchor)) {
        useLyricsStore.getState().applyResetTrackLanguages({
          docsByLang: nextDocs,
          canonicalByLang: nextCanonical,
          pathsByLang: nextPaths,
        });
      }

      if (!isCurrent() && !routeFilePath) return;
      await loadVariants();
      const summaryLangs = discoveredLangs.map(l => l.toUpperCase()).join(', ');
      setActionFeedback(`Reset to best online lyrics (${summaryLangs})`);
    } catch (e) {
      Alert.alert('Reset Failed', (e as Error).message || 'Could not refresh lyrics from providers.');
    } finally {
      setResetting(false);
    }
  };

  const confirmReset = () => {
    if (!songAnchorDoc || resetting) return;
    const isCurrent = capturePlayback();
    Alert.alert(
      'Reset saved lyrics?',
      `Replace lyrics for “${songAnchorDoc.title}” with the best online versions? This will overwrite manual edits and timing changes. Languages without online results will stay unchanged.`,
      [
        {text: 'Cancel', style: 'cancel'},
        {text: 'Reset', style: 'destructive', onPress: () => handleResetToBestOnline(isCurrent)},
      ],
      {cancelable: true},
    );
  };

  const convLines = useMemo(
    () => provenance?.convertedCanonical.tracks[0]?.lines ?? [],
    [provenance],
  );
  const sourceFilenameDisplay = managedFilePath
    ? managedFilePath.split(/[\\/]/).pop() ?? managedFilePath
    : null;
  const originTag =
    managedFilePath || effectiveCanonical
      ? formatLibraryOriginLabel(
          getLibraryOriginType({
            category: /[\\/]Created[\\/]/i.test(managedFilePath ?? '') ? 'Created' : undefined,
            sourceType: effectiveCanonical?.metadata.sourceType,
            autoDownloaded: effectiveCanonical?.metadata.autoDownloaded,
          }),
        )
      : fromCache
      ? 'CACHED'
      : 'LIVE';

  const hasDocumentActions = sessionMatchesTrack || Boolean(managedFilePath);

  const lyrqCounts = useMemo(() => {
    let words = 0;
    let syllables = 0;
    let phonemes = 0;
    for (const line of convLines) {
      words += line.words.length;
      for (const word of line.words) {
        syllables += word.syllables.length;
        for (const syl of word.syllables) {
          phonemes += syl.phonemes.length;
        }
      }
    }
    return {lines: convLines.length, words, syllables, phonemes};
  }, [convLines]);

  return (
    <ScrollView
      style={[styles.container, {backgroundColor: theme.background}]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(42, insets.top + 10),
          paddingBottom: Math.max(40, insets.bottom + 18),
          paddingLeft: Math.max(spacing.lg, insets.left + spacing.md),
          paddingRight: Math.max(spacing.lg, insets.right + spacing.md),
        },
      ]}>
      <BoxyScreenHeader
        theme={theme}
        title="Lyrics Information"
        backLabel="Back"
        onBack={() => navigation.goBack()}
      />

      {!effectiveLyricsDoc || !provenance || !songAnchorDoc ? (
        <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 12}}>
            No lyrics currently loaded. Play a song, pick a document in Library, or search lyrics first.
          </Text>
        </View>
      ) : (
        <>
          {/* 1. SONG INFORMATION CARD (Pure song identity + top-right Reset box) */}
          <BoxySectionHeader theme={theme} label="SONG INFORMATION" />
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.songHero}>
              {artworkUri ? (
                <Image source={{uri: artworkUri}} style={styles.artwork} />
              ) : (
                <View
                  style={[
                    styles.artworkFallback,
                    {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
                  ]}>
                  <Text style={{color: theme.accent, fontWeight: '900', fontSize: 20}}>♪</Text>
                </View>
              )}
              <View style={{flex: 1, gap: 3}}>
                <Text style={[styles.songTitle, {color: theme.textPrimary}]} numberOfLines={2}>
                  {songAnchorDoc.title}
                </Text>
                <Text style={[styles.monoSub, {color: theme.textSecondary}]} numberOfLines={1}>
                  {songAnchorDoc.artist}
                </Text>
                {songAnchorDoc.album ? (
                  <Text style={[styles.monoSub, {color: theme.textMuted}]} numberOfLines={1}>
                    {songAnchorDoc.album}
                  </Text>
                ) : null}
              </View>
              <Pressable
                testID="details-song-reset-btn"
                accessibilityRole="button"
                accessibilityLabel="Reset lyrics to best online results"
                disabled={resetting}
                onPress={confirmReset}
                style={({pressed}) => [
                  styles.resetIconBox,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.accent,
                    opacity: resetting ? 0.55 : pressed ? 0.7 : 1,
                  },
                ]}>
                {resetting ? (
                  <ActivityIndicator size="small" color={theme.accent} />
                ) : (
                  <ResetIcon size={16} color={theme.accent} />
                )}
              </Pressable>
            </View>

            <View style={[styles.divider, {backgroundColor: theme.cardBorder}]} />
            <InfoRow
              label="Duration"
              value={
                songAnchorDoc.durationMs > 0
                  ? formatDurationMs(songAnchorDoc.durationMs)
                  : '—'
              }
            />
            {sessionMatchesTrack && session?.displayAppName ? (
              <InfoRow label="Music Player" value={session.displayAppName} />
            ) : null}
            <InfoRow
              label="Available Languages"
              value={
                variants.length > 0
                  ? variants.map(v => v.lang.toUpperCase()).join(' · ')
                  : '—'
              }
            />
          </View>

          {/* 2. LANGUAGE SWITCHER TABS BELOW SONG INFORMATION */}
          {variants.length > 0 ? (
            <>
              <BoxySectionHeader theme={theme} label="LYRICS BY LANGUAGE" withDivider />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{flexGrow: 0}}
                contentContainerStyle={styles.langTabRow}>
                {variants.map(v => {
                  const selected = v.lang === activeVariant?.lang;
                  const syncLvl = getEffectiveSourceSyncLevel(v.lyricsDoc).toUpperCase();
                  return (
                    <Pressable
                      key={v.lang}
                      testID={`details-lang-tab-${v.lang}`}
                      accessibilityRole="tab"
                      accessibilityState={{selected}}
                      onPress={() => handleSelectLanguage(v.lang)}
                      style={[
                        styles.langTabBtn,
                        {
                          backgroundColor: selected ? theme.accent : theme.surface,
                          borderColor: selected ? theme.accent : theme.cardBorder,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.langTabText,
                          {color: selected ? theme.onAccent : theme.textPrimary},
                        ]}>
                        {formatLyricsLanguageLabel(v.lang).toUpperCase()} · {syncLvl}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          {/* SELECTED LANGUAGE · FILE METADATA SUMMARY */}
          <BoxySectionHeader
            theme={theme}
            label={`LYRICS FILE DETAILS (${formatLyricsLanguageLabel(activeVariant?.lang).toUpperCase()})`}
            withDivider
          />
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.badgeRow}>
              <View
                style={[
                  styles.statusTag,
                  {borderColor: theme.accent, backgroundColor: theme.surfaceElevated},
                ]}>
                <Text style={[styles.statusTagText, {color: theme.accent}]}>{originTag}</Text>
              </View>
              <View
                style={[
                  styles.statusTag,
                  {borderColor: theme.success, backgroundColor: theme.surfaceElevated},
                ]}>
                <Text style={[styles.statusTagText, {color: theme.success}]}>
                  SOURCE: {provenance.originalSyncLevel.toUpperCase()}
                </Text>
              </View>
              <View
                style={[
                  styles.statusTag,
                  {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated},
                ]}>
                <Text style={[styles.statusTagText, {color: theme.textPrimary}]}>
                  {provenance.originalFormat.toUpperCase()}
                </Text>
              </View>
              <View
                style={[
                  styles.statusTag,
                  {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated},
                ]}>
                <Text style={[styles.statusTagText, {color: theme.textSecondary}]}>
                  {formatLyricsLanguageLabel(provenance.language).toUpperCase()}
                </Text>
              </View>
            </View>

            <View style={[styles.divider, {backgroundColor: theme.cardBorder}]} />
            <InfoRow label="Document ID" value={provenance.documentId} />
            <InfoRow label="Document Version" value={`v${provenance.documentVersion}`} />
            <InfoRow label="Last Updated" value={formatTimestampIso(provenance.updatedAtIso)} />
            <InfoRow
              label="Match Confidence"
              value={`${Math.round(effectiveLyricsDoc.confidence * 100)}%`}
            />
            {sourceFilenameDisplay ? (
              <InfoRow label="Saved File" value={sourceFilenameDisplay} />
            ) : null}
          </View>

          {/* DOCUMENT ACTIONS FOR SELECTED LANGUAGE (USE NOW · RENAME · DELETE ONLY) */}
          {hasDocumentActions ? (
            <>
              <BoxySectionHeader theme={theme} label="DOCUMENT ACTIONS" withDivider />
              <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
                <View style={styles.actionsGrid}>
                  {sessionMatchesTrack ? (
                    <Pressable
                      testID="details-use-now-btn"
                      accessibilityRole="button"
                      accessibilityLabel="Use Now"
                      onPress={handleUseNow}
                      style={[
                        styles.actionBtn,
                        {backgroundColor: theme.accent, borderColor: theme.accent},
                      ]}>
                      <Text style={[styles.actionBtnText, {color: theme.onAccent}]}>USE NOW</Text>
                    </Pressable>
                  ) : null}

                  {managedFilePath ? (
                    <>
                      <Pressable
                        testID="details-rename-btn"
                        accessibilityRole="button"
                        accessibilityLabel="Rename Document"
                        onPress={handleStartRename}
                        style={[
                          styles.actionBtn,
                          {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
                        ]}>
                        <Text style={[styles.actionBtnText, {color: theme.textPrimary}]}>RENAME</Text>
                      </Pressable>
                      <Pressable
                        testID="details-delete-btn"
                        accessibilityRole="button"
                        accessibilityLabel="Delete Document"
                        onPress={handleDelete}
                        style={[
                          styles.actionBtn,
                          {backgroundColor: theme.surfaceElevated, borderColor: theme.danger},
                        ]}>
                        <Text style={[styles.actionBtnText, {color: theme.danger}]}>DELETE</Text>
                      </Pressable>
                    </>
                  ) : null}
                </View>

                {actionFeedback ? (
                  <Text style={[styles.monoFeedback, {color: theme.success}]}>
                    {actionFeedback}
                  </Text>
                ) : null}
              </View>
            </>
          ) : actionFeedback ? (
            <Text style={[styles.monoFeedback, {color: theme.success}]}>{actionFeedback}</Text>
          ) : null}

          {renameOpen && managedFilePath ? (
            <View
              style={[
                styles.card,
                {backgroundColor: theme.surfaceElevated, borderColor: theme.accent},
              ]}>
              <Text style={[styles.monoSub, {color: theme.textPrimary, fontWeight: '800'}]}>
                RENAME SAVED FILE
              </Text>
              <TextInput
                testID="details-rename-input"
                value={renameText}
                onChangeText={setRenameText}
                placeholder="New filename"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surface,
                    color: theme.textPrimary,
                    borderColor: theme.cardBorder,
                  },
                ]}
              />
              <View style={styles.actionsGrid}>
                <Pressable
                  onPress={() => setRenameOpen(false)}
                  style={[styles.actionBtn, {borderColor: theme.cardBorder, backgroundColor: theme.surface}]}>
                  <Text style={[styles.actionBtnText, {color: theme.textSecondary}]}>CANCEL</Text>
                </Pressable>
                <Pressable
                  testID="details-rename-confirm-btn"
                  onPress={handleConfirmRename}
                  style={[styles.actionBtn, {borderColor: theme.accent, backgroundColor: theme.accent}]}>
                  <Text style={[styles.actionBtnText, {color: theme.onAccent}]}>SAVE NAME</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* COMMON FOR SELECTED LANGUAGE · LYRQ CONVERSION INFORMATION (DEFAULT COLLAPSED) */}
          <Pressable
            testID="details-conversion-toggle"
            onPress={() => setConversionExpanded(v => !v)}
            style={styles.collapsibleHeader}>
            <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>
              LYRQ CONVERSION INFORMATION
            </Text>
            <Text style={{color: theme.accent, fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '800'}}>
              {conversionExpanded ? '▾ HIDE' : '▸ SHOW'}
            </Text>
          </Pressable>
          {conversionExpanded && (
            <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
              <Text style={[styles.monoSub, {color: theme.textSecondary, fontWeight: '800'}]}>
                CONVERSION HIERARCHY
              </Text>
              <View style={styles.hierarchyFlow}>
                {provenance.conversionHierarchy.map((step, i) => (
                  <View key={`${step.stepLabel}-${i}`} style={styles.flowStepWrap}>
                    {i > 0 && <Text style={{color: theme.textMuted, fontSize: 12}}>↓</Text>}
                    <View
                      style={[
                        styles.flowNode,
                        {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
                      ]}>
                      <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>
                        {step.stepLabel}
                      </Text>
                      <Text style={{color: theme.accent, fontFamily: BOXY_MONO_FONT, fontSize: 10, fontWeight: '800'}}>
                        {step.originBadge}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>

              <Text style={[styles.monoSub, {color: theme.textSecondary, fontWeight: '800', marginTop: 4}]}>
                ACTUAL PROCESSING STEPS
              </Text>
              {provenance.processingSteps.map((step, i) => (
                <Text key={i} style={{color: theme.textPrimary, fontSize: 12}}>
                  {i + 1}. {step}
                </Text>
              ))}

              <Text style={[styles.monoSub, {color: theme.textSecondary, fontWeight: '800', marginTop: 6}]}>
                CONVERSION STATUS TABLE
              </Text>
              <View style={[styles.tableRow, {borderBottomColor: hexWithAlpha(theme.accent, 0.35), borderBottomWidth: 1}]}>
                <Text style={[styles.colConvLevel, styles.colHead, {color: theme.textMuted}]}>Level</Text>
                <Text style={[styles.colConvAvail, styles.colHead, {color: theme.textMuted}]}>Availability</Text>
                <Text style={[styles.colConvOrigin, styles.colHead, {color: theme.textMuted}]}>Origin / Status</Text>
              </View>
              {provenance.levelReports.map(rep => (
                <View
                  key={rep.level}
                  style={[styles.tableRow, {borderBottomColor: theme.cardBorder, borderBottomWidth: 1}]}>
                  <Text style={[styles.colConvLevel, {color: theme.textPrimary, fontFamily: BOXY_MONO_FONT, fontSize: 12, fontWeight: '800'}]}>
                    {rep.level}
                  </Text>
                  <Text style={[styles.colConvAvail, {color: rep.available ? theme.textPrimary : theme.textMuted, fontFamily: BOXY_MONO_FONT, fontSize: 11}]}>
                    {rep.available ? `Available (${rep.segmentCount})` : 'Unavailable'}
                  </Text>
                  <Text style={[styles.colConvOrigin, {color: levelStatusColor(rep.status), fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '800'}]}>
                    {rep.status} · {rep.originSummary}
                  </Text>
                </View>
              ))}
              <Text style={{color: theme.textMuted, fontFamily: BOXY_MONO_FONT, fontSize: 10}}>
                Note: Timings marked Estimated or Generated by Lyrq are proportional estimates, not acoustic timing.
              </Text>
            </View>
          )}

          {/* PROVIDER SYNCHRONIZATION CAPABILITIES (DEFAULT COLLAPSED) */}
          <Pressable
            testID="details-capabilities-toggle"
            onPress={() => setCapabilitiesExpanded(v => !v)}
            style={styles.collapsibleHeader}>
            <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>
              PROVIDER SYNCHRONIZATION CAPABILITIES
            </Text>
            <Text style={{color: theme.accent, fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '800'}}>
              {capabilitiesExpanded ? '▾ HIDE' : '▸ SHOW'}
            </Text>
          </Pressable>
          {capabilitiesExpanded && (
            <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
              <Text style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 11}}>
                Verified protocol support across integrated Lyrq adapters vs runtime data returned for a specific song.
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View>
                  <View
                    style={[
                      styles.tableRow,
                      {borderBottomColor: hexWithAlpha(theme.accent, 0.35), borderBottomWidth: 1},
                    ]}>
                    <Text style={[styles.colProvider, styles.colHead, {color: theme.textMuted}]}>Provider</Text>
                    <Text style={[styles.colLyrics, styles.colHead, {color: theme.textMuted}]}>Lyrics</Text>
                    <Text style={[styles.colCap, styles.colHead, {color: theme.textMuted}]}>LINE</Text>
                    <Text style={[styles.colCap, styles.colHead, {color: theme.textMuted}]}>WORD</Text>
                    <Text style={[styles.colCap, styles.colHead, {color: theme.textMuted}]}>SYL</Text>
                    <Text style={[styles.colCap, styles.colHead, {color: theme.textMuted}]}>PHN</Text>
                  </View>
                  {capabilities.map(cap => (
                    <View
                      key={cap.id}
                      style={[styles.tableRow, {borderBottomColor: theme.cardBorder, borderBottomWidth: 1}]}>
                      <View style={styles.colProvider}>
                        <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
                          {cap.name}
                        </Text>
                        <Text style={{color: theme.textMuted, fontFamily: BOXY_MONO_FONT, fontSize: 10}}>
                          {cap.formats}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.colLyrics,
                          {
                            color: cap.configured ? theme.textSecondary : theme.warning,
                            fontFamily: BOXY_MONO_FONT,
                            fontSize: 11,
                          },
                        ]}>
                        {cap.lyricsSupport}
                      </Text>
                      <Text style={[styles.colCap, {color: capabilityColor(cap.line), fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '700'}]}>
                        {formatCapabilityLabel(cap.line)}
                      </Text>
                      <Text style={[styles.colCap, {color: capabilityColor(cap.word), fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '700'}]}>
                        {formatCapabilityLabel(cap.word)}
                      </Text>
                      <Text style={[styles.colCap, {color: capabilityColor(cap.syllable), fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '700'}]}>
                        {formatCapabilityLabel(cap.syllable)}
                      </Text>
                      <Text style={[styles.colCap, {color: capabilityColor(cap.phoneme), fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '700'}]}>
                        {formatCapabilityLabel(cap.phoneme)}
                      </Text>
                    </View>
                  ))}
                </View>
              </ScrollView>
            </View>
          )}

          {/* SEGREGATED FORMAT TABS · SOURCE (<SYNC_LEVEL>) & LYRQ */}
          <BoxySectionHeader theme={theme} label="FORMAT DETAILS & TOOLS" withDivider />
          <View style={styles.tabBar}>
            <Pressable
              testID="details-tab-source"
              accessibilityRole="tab"
              accessibilityState={{selected: activeTab === 'source'}}
              onPress={() => setActiveTab('source')}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: activeTab === 'source' ? theme.accent : theme.surface,
                  borderColor: activeTab === 'source' ? theme.accent : theme.cardBorder,
                },
              ]}>
              <Text
                style={[
                  styles.tabText,
                  {color: activeTab === 'source' ? theme.onAccent : theme.textPrimary},
                ]}>
                SOURCE ({provenance.originalSyncLevel.toUpperCase()})
              </Text>
            </Pressable>

            <Pressable
              testID="details-tab-lyrq"
              accessibilityRole="tab"
              accessibilityState={{selected: activeTab === 'lyrq'}}
              onPress={() => setActiveTab('lyrq')}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: activeTab === 'lyrq' ? theme.accent : theme.surface,
                  borderColor: activeTab === 'lyrq' ? theme.accent : theme.cardBorder,
                },
              ]}>
              <Text
                style={[
                  styles.tabText,
                  {color: activeTab === 'lyrq' ? theme.onAccent : theme.textPrimary},
                ]}>
                LYRQ
              </Text>
            </Pressable>
          </View>

          {activeTab === 'source' ? (
            <View testID="details-source-pane" style={styles.tabPane}>
              <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
                <Text style={[styles.monoSub, {color: theme.textSecondary, fontWeight: '800'}]}>
                  SOURCE FILE ACTIONS
                </Text>
                <View style={styles.actionsGrid}>
                  {sourceRawFile ? (
                    <>
                      <Pressable
                        testID="source-code-preview-btn"
                        accessibilityRole="button"
                        accessibilityLabel="Preview Source Code"
                        onPress={() => setSourceCodeOpen(true)}
                        style={[
                          styles.actionBtn,
                          {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
                        ]}>
                        <EyeIcon size={15} color={theme.textPrimary} />
                        <Text style={[styles.actionBtnText, {color: theme.textPrimary}]}>
                          PREVIEW (.{sourceRawFile.extension.toUpperCase()})
                        </Text>
                      </Pressable>
                      <Pressable
                        testID="source-file-download-btn"
                        accessibilityRole="button"
                        accessibilityLabel="Download Source File"
                        disabled={downloadingSource}
                        onPress={handleDownloadSourceFile}
                        style={[
                          styles.actionBtn,
                          {
                            backgroundColor: theme.surfaceElevated,
                            borderColor: theme.accent,
                            opacity: downloadingSource ? 0.6 : 1,
                          },
                        ]}>
                        <Text style={[styles.actionBtnText, {color: theme.accent}]}>
                          {downloadingSource
                            ? 'DOWNLOADING…'
                            : `DOWNLOAD (.${sourceRawFile.extension.toUpperCase()})`}
                        </Text>
                      </Pressable>
                    </>
                  ) : (
                    <Text style={{color: theme.textMuted, fontFamily: BOXY_MONO_FONT, fontSize: 11}}>
                      Raw source file payload unavailable for this document.
                    </Text>
                  )}
                </View>
              </View>

              <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
                <View style={styles.providerHeader}>
                  <View style={[styles.providerBadge, {backgroundColor: theme.accent}]}>
                    <Text style={{color: theme.onAccent, fontFamily: BOXY_MONO_FONT, fontWeight: '900', fontSize: 12}}>
                      {provenance.providerBadge}
                    </Text>
                  </View>
                  <View style={{flex: 1}}>
                    <Text style={[styles.providerName, {color: theme.textPrimary}]}>
                      {provenance.providerName}
                    </Text>
                    {sessionMatchesTrack && session?.displayAppName ? (
                      <Text style={{color: theme.textMuted, fontFamily: BOXY_MONO_FONT, fontSize: 11}}>
                        Playing via {session.displayAppName} · Supplied by {provenance.providerName}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <InfoRow label="Provider ID" value={provenance.providerId} />
                <InfoRow label="Source Track ID" value={provenance.sourceTrackId} />
                {provenance.sourceUrl ? (
                  <InfoRow label="Source URL" value={provenance.sourceUrl} />
                ) : null}
                <InfoRow label="Retrieved" value={formatTimestampIso(provenance.retrievedAtIso)} />
                <InfoRow label="Original Language" value={provenance.language.toUpperCase()} />
                <InfoRow label="Original Format" value={provenance.originalFormat} />
                <InfoRow
                  label="Delivery Source"
                  value={
                    managedFilePath
                      ? 'Local Canonical JSON'
                      : fromCache
                      ? 'Offline SQLite Cache'
                      : 'Live Network'
                  }
                />
              </View>

              <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
                <Text style={[styles.monoSub, {color: theme.textSecondary, fontWeight: '800'}]}>
                  ORIGINAL SYNCHRONIZATION SUPPLY
                </Text>
                <InfoRow label="Original Source" value={provenance.providerName} />
                <InfoRow
                  label="Original Sync Level"
                  value={provenance.originalSyncLevel.toUpperCase()}
                />
                <View style={[styles.divider, {backgroundColor: theme.cardBorder}]} />
                <OriginalSupplyRow
                  label="Line timestamps"
                  supplied={provenance.originalSupplied.line}
                />
                <OriginalSupplyRow
                  label="Word timestamps"
                  supplied={provenance.originalSupplied.word}
                />
                <OriginalSupplyRow
                  label="Syllable timestamps"
                  supplied={provenance.originalSupplied.syllable}
                />
                <OriginalSupplyRow
                  label="Phoneme timestamps"
                  supplied={provenance.originalSupplied.phoneme}
                />
              </View>
            </View>
          ) : (
            <View testID="details-lyrq-pane" style={styles.tabPane}>
              <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
                <Text style={[styles.monoSub, {color: theme.textSecondary, fontWeight: '800'}]}>
                  LYRQ JSON ACTIONS
                </Text>
                <View style={styles.actionsGrid}>
                  <Pressable
                    testID="converted-lyrics-edit-btn"
                    accessibilityRole="button"
                    accessibilityLabel="Edit Sync"
                    onPress={handleOpenEditor}
                    style={[
                      styles.actionBtn,
                      {backgroundColor: theme.accent, borderColor: theme.accent},
                    ]}>
                    <Text style={[styles.actionBtnText, {color: theme.onAccent}]}>EDIT SYNC</Text>
                  </Pressable>
                  <Pressable
                    testID="converted-lyrics-preview-eye"
                    accessibilityRole="button"
                    accessibilityLabel="Preview Converted Lyrics"
                    onPress={() => setPreviewOpen(true)}
                    style={[
                      styles.actionBtn,
                      {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
                    ]}>
                    <EyeIcon size={15} color={theme.textPrimary} />
                    <Text style={[styles.actionBtnText, {color: theme.textPrimary}]}>PREVIEW</Text>
                  </Pressable>
                  <Pressable
                    testID="converted-phoneme-download-btn"
                    accessibilityRole="button"
                    accessibilityLabel="Download Lyrq JSON"
                    disabled={downloadingPhonemeJson}
                    onPress={handleDownloadPhonemeJson}
                    style={[
                      styles.actionBtn,
                      {
                        backgroundColor: theme.surfaceElevated,
                        borderColor: theme.accent,
                        opacity: downloadingPhonemeJson ? 0.6 : 1,
                      },
                    ]}>
                    <Text style={[styles.actionBtnText, {color: theme.accent}]}>
                      {downloadingPhonemeJson ? 'DOWNLOADING…' : 'DOWNLOAD LYRQ JSON'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
                <Text style={[styles.convertedHeading, {color: theme.textPrimary}]}>
                  Converted Lyrics (Lyrq JSON)
                </Text>
                <InfoRow label="Schema Version" value={provenance.convertedCanonical.schemaVersion} />
                <InfoRow label="Target Level" value="PHONEME / HIERARCHICAL" />
                <InfoRow
                  label="Segments"
                  value={`${lyrqCounts.lines} lines · ${lyrqCounts.words} words · ${lyrqCounts.syllables} syl · ${lyrqCounts.phonemes} phn`}
                />

                {phonemeConversion?.processing.conversionSummary ? (
                  <View
                    style={[
                      styles.confidenceStrip,
                      {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
                    ]}>
                    <Text style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '800'}}>
                      Lyrq JSON Confidence (Source: {phonemeConversion.processing.conversionSummary.analyzedSourceLevel.toUpperCase()})
                    </Text>
                    <Text style={{color: theme.accent, fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '800'}}>
                      LINE {Math.round(phonemeConversion.processing.conversionSummary.lineConfidence * 100)}% · WORD{' '}
                      {Math.round(phonemeConversion.processing.conversionSummary.wordConfidence * 100)}% · SYL{' '}
                      {Math.round(phonemeConversion.processing.conversionSummary.syllableConfidence * 100)}% · PHN{' '}
                      {Math.round(phonemeConversion.processing.conversionSummary.phonemeConfidence * 100)}%
                    </Text>
                  </View>
                ) : null}

                <View style={styles.hierarchyPills}>
                  {provenance.levelReports.map(rep => (
                    <View
                      key={rep.level}
                      style={[
                        styles.levelPill,
                        {
                          backgroundColor: theme.surfaceElevated,
                          borderColor: rep.available ? levelStatusColor(rep.status) : theme.cardBorder,
                        },
                      ]}>
                      <Text style={{color: theme.textPrimary, fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '800'}}>
                        {rep.level}
                      </Text>
                      <Text style={{color: levelStatusColor(rep.status), fontFamily: BOXY_MONO_FONT, fontSize: 9, fontWeight: '700'}}>
                        {rep.status}
                      </Text>
                    </View>
                  ))}
                </View>

                <View style={styles.sampleLinesBox}>
                  {convLines.slice(0, 4).map(l => (
                    <Text key={l.id} style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 12}} numberOfLines={1}>
                      {l.sequence}. {l.text} ({l.startMs}–{l.endMs}ms)
                    </Text>
                  ))}
                  {convLines.length > 4 ? (
                    <Text style={{color: theme.textMuted, fontFamily: BOXY_MONO_FONT, fontSize: 11}}>
                      + {convLines.length - 4} more lines (tap Preview to inspect full hierarchy & JSON)
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
          )}
        </>
      )}

      {provenance && (
        <ConvertedLyricsPreviewModal
          visible={previewOpen}
          onClose={() => setPreviewOpen(false)}
          canonicalDoc={provenance.convertedCanonical}
          lyricsDoc={effectiveLyricsDoc}
        />
      )}
      <SourceCodePreviewModal
        visible={sourceCodeOpen}
        onClose={() => setSourceCodeOpen(false)}
        descriptor={sourceRawFile}
        title={
          effectiveLyricsDoc
            ? `${effectiveLyricsDoc.title} — Source File`
            : 'Source Lyrics Code'
        }
        onDownload={handleDownloadSourceFile}
        downloading={downloadingSource}
      />
    </ScrollView>
  );
};

const InfoRow: React.FC<{label: string; value: string}> = ({label, value}) => {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 12}}>
        {label}
      </Text>
      <Text style={[styles.rowVal, {color: theme.textPrimary}]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
};

const OriginalSupplyRow: React.FC<{label: string; supplied: boolean}> = ({label, supplied}) => {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 12}}>
        {label}
      </Text>
      <Text
        style={{
          color: supplied ? theme.success : theme.textMuted,
          fontFamily: BOXY_MONO_FONT,
          fontSize: 11,
          fontWeight: '800',
        }}>
        {supplied ? 'AVAILABLE (SUPPLIED)' : 'NOT SUPPLIED'}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 10, paddingBottom: 44},
  sectionTitle: {
    fontFamily: BOXY_MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 6,
  },
  collapsibleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  card: {borderWidth: 1, borderRadius: 0, padding: spacing.md, gap: 10},
  songHero: {flexDirection: 'row', alignItems: 'flex-start', gap: 12},
  resetIconBox: {
    width: 34,
    height: 34,
    borderWidth: 1,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artwork: {width: 58, height: 58, borderRadius: 0},
  artworkFallback: {
    width: 58,
    height: 58,
    borderRadius: 0,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  songTitle: {fontSize: 17, fontWeight: '900'},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 12},
  langTabRow: {flexDirection: 'row', gap: 8, paddingVertical: 2},
  langTabBtn: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  langTabText: {fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.6},
  badgeRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  statusTag: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 8, paddingVertical: 3},
  statusTagText: {fontFamily: BOXY_MONO_FONT, fontSize: 10, fontWeight: '800', letterSpacing: 0.6},
  actionsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  actionBtnText: {fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '800', letterSpacing: 0.6},
  monoFeedback: {fontFamily: BOXY_MONO_FONT, fontSize: 11, fontWeight: '700'},
  input: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: BOXY_MONO_FONT,
    fontSize: 13,
  },
  tabBar: {flexDirection: 'row', gap: 8},
  tabBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 0,
    paddingVertical: 11,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {fontFamily: BOXY_MONO_FONT, fontSize: 12, fontWeight: '900', letterSpacing: 0.8},
  tabPane: {gap: 10},
  providerHeader: {flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2},
  providerBadge: {
    width: 34,
    height: 34,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerName: {fontSize: 15, fontWeight: '900'},
  row: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12},
  rowVal: {fontFamily: BOXY_MONO_FONT, fontSize: 12, fontWeight: '700', flexShrink: 1, textAlign: 'right'},
  divider: {height: 1, marginVertical: 2},
  tableRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 8},
  colHead: {fontFamily: BOXY_MONO_FONT, fontSize: 10, fontWeight: '800'},
  colProvider: {width: 155},
  colLyrics: {width: 105},
  colCap: {width: 78},
  colConvLevel: {width: 72},
  colConvAvail: {width: 96},
  colConvOrigin: {flex: 1},
  hierarchyFlow: {gap: 4, alignItems: 'center', paddingVertical: 4},
  flowStepWrap: {alignItems: 'center', width: '100%', gap: 3},
  flowNode: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  convertedHeading: {fontSize: 15, fontWeight: '900'},
  confidenceStrip: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  hierarchyPills: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  levelPill: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    minWidth: 74,
  },
  sampleLinesBox: {gap: 4, marginTop: 2},
});
