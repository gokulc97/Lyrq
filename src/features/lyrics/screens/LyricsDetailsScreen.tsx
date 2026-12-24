import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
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
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {EyeIcon} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {hexWithAlpha} from '@/core/theme/themes';
import {spacing} from '@/core/theme/tokens';
import {formatDurationMs} from '@/core/utils/formatTime';
import {formatLyricsLanguageLabel} from '@/core/utils/syllabifier';
import {
  BOXY_MONO_FONT,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '@/features/settings/components/BoxySettingsPrimitives';
import {CanonicalLyricsDocument} from '../canonical/canonicalSchema';
import {fromCanonicalToLyricsDocument} from '../canonical/lyricsJsonParser';
import {ConvertedLyricsPreviewModal} from '../components/ConvertedLyricsPreviewModal';
import {SourceCodePreviewModal} from '../components/SourceCodePreviewModal';
import {lyricsDownloadService} from '../services/lyricsDownloadService';
import {lyricsExportService} from '../services/lyricsExportService';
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
import {doesLyricsMatchActiveSession} from '../services/trackSessionMatcher';
import {useLyricsEditorStore} from '../store/useLyricsEditorStore';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsDetails'>;

function formatTimestampIso(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
}

/**
 * Revamped Boxy Lyrics Information Screen (Sections A-F + Unified Document Actions):
 * Retains complete provenance, provider capability matrix, conversion hierarchy,
 * and inspection modals while consolidating Edit Sync, Use Now, Lyrq JSON,
 * Source File, Export Both, Rename, and Delete into one non-duplicated boxy layout.
 */
export const LyricsDetailsScreen: React.FC<Props> = ({navigation, route}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const storeDoc = useLyricsStore(s => s.document);
  const storeCanonical = useLyricsStore(s => s.canonicalDocument);
  const storeLibraryFilePath = useLyricsStore(s => s.libraryFilePath);
  const setDocument = useLyricsStore(s => s.setDocument);
  const fromCache = useLyricsStore(s => s.fromCache);
  const session = useMusicStore(s => s.session);
  const activeDisplayMode = useSettingsStore(s => s.lyricsDisplayMode);
  const loadIntoEditor = useLyricsEditorStore(s => s.loadDocument);

  const initialFilePath = route?.params?.filePath ?? storeLibraryFilePath ?? null;
  const [managedFilePath, setManagedFilePath] = useState<string | null>(initialFilePath);
  const [routeCanonical, setRouteCanonical] = useState<CanonicalLyricsDocument | null>(
    route?.params?.canonicalDocument ?? null,
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sourceCodeOpen, setSourceCodeOpen] = useState(false);
  const [downloadingSource, setDownloadingSource] = useState(false);
  const [downloadingPhonemeJson, setDownloadingPhonemeJson] = useState(false);
  const [exportingBoth, setExportingBoth] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [capabilitiesExpanded, setCapabilitiesExpanded] = useState(true);
  const [conversionExpanded, setConversionExpanded] = useState(true);

  useEffect(() => {
    const nextPath = route?.params?.filePath ?? storeLibraryFilePath ?? null;
    setManagedFilePath(nextPath);
  }, [route?.params?.filePath, storeLibraryFilePath]);

  const reloadManagedDocument = useCallback(() => {
    if (!managedFilePath) return;
    lyricsLocalStorageService
      .loadDocument(managedFilePath)
      .then(loaded => {
        if (loaded) setRouteCanonical(loaded);
      })
      .catch(() => {});
  }, [managedFilePath]);

  useEffect(() => {
    reloadManagedDocument();
    const unsub = navigation.addListener?.('focus', reloadManagedDocument);
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [navigation, reloadManagedDocument]);

  const effectiveCanonical = routeCanonical ?? storeCanonical;
  const effectiveLyricsDoc = useMemo(() => {
    if (routeCanonical) return fromCanonicalToLyricsDocument(routeCanonical);
    return storeDoc;
  }, [routeCanonical, storeDoc]);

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

  const handleOpenEditor = () => {
    if (!provenance) return;
    loadIntoEditor(
      provenance.convertedCanonical,
      managedFilePath ?? null,
    );
    navigation.navigate('LyricsSyncEditor', {
      filePath: managedFilePath ?? undefined,
    });
  };

  const handleUseNow = () => {
    if (!effectiveLyricsDoc) return;
    setDocument(effectiveLyricsDoc);
    navigation.navigate('HomeLyrics');
  };

  const handleDownloadPhonemeJson = async () => {
    if (!provenance) return;
    setDownloadingPhonemeJson(true);
    try {
      const res = await lyricsDownloadService.downloadConvertedPhonemeJson(
        effectiveLyricsDoc,
        provenance.convertedCanonical,
      );
      const sum = res.canonical.processing.conversionSummary;
      const confLine = sum
        ? `\nConfidence — LINE ${Math.round(sum.lineConfidence * 100)}% · WORD ${Math.round(sum.wordConfidence * 100)}% · SYL ${Math.round(sum.syllableConfidence * 100)}% · PHN ${Math.round(sum.phonemeConfidence * 100)}%`
        : '';
      setActionFeedback(`Saved Lyrq JSON: ${res.filename}`);
      Alert.alert(
        'Lyrq JSON Downloaded',
        `${res.safUri ? 'Exported via Downloads & saved offline' : 'Saved offline'}: ${res.filename}${confLine}`,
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

  const handleExportBoth = async () => {
    if (!provenance || !effectiveLyricsDoc) return;
    setExportingBoth(true);
    try {
      if (sourceRawFile && sourceRawFile.content.trim()) {
        await lyricsExportService.exportRawContentToUserFolder(
          sourceRawFile.suggestedFilename,
          sourceRawFile.content,
          sourceRawFile.mimeType,
        );
      }
      const lyrqCanonical = buildLyrqPhonemeDownloadDocument(
        effectiveLyricsDoc,
        provenance.convertedCanonical,
      );
      const res = await lyricsExportService.exportToUserFolder(lyrqCanonical);
      if (res.uri) {
        setActionFeedback('Exported Source File and Lyrq JSON.');
        Alert.alert('Exported Both', 'Saved Source File and Lyrq JSON to your selected folder.');
      }
    } catch (e) {
      Alert.alert('Export Error', (e as Error).message);
    } finally {
      setExportingBoth(false);
    }
  };

  const handleStartRename = () => {
    if (!managedFilePath) return;
    const baseName = (managedFilePath.split('/').pop() ?? effectiveLyricsDoc?.title ?? 'Lyrics').replace(
      /\.json$/i,
      '',
    );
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
      setManagedFilePath(renamed.filePath);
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
      `Delete "${effectiveLyricsDoc.title}" and its saved Source + Lyrq JSON files?`,
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await lyricsLocalStorageService.deleteDocument(managedFilePath);
            lyricsHistoryService.removeDownloadEntry(managedFilePath);
            navigation.goBack();
          },
        },
      ],
    );
  };

  const convLines = provenance?.convertedCanonical.tracks[0]?.lines ?? [];
  const sourceFilenameDisplay = managedFilePath
    ? managedFilePath.split('/').pop() ?? managedFilePath
    : null;
  const originTag = effectiveCanonical?.metadata.autoDownloaded
    ? 'AUTO'
    : managedFilePath
    ? managedFilePath.includes('/Created/') || effectiveCanonical?.metadata.sourceType === 'created'
      ? 'CREATED'
      : managedFilePath.includes('/Exports/')
      ? 'EXPORTS'
      : 'DOWNLOADS'
    : fromCache
    ? 'CACHED'
    : 'LIVE';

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
        subtitle={
          provenance
            ? `${provenance.providerName} · ${provenance.originalFormat} · ${provenance.originalSyncLevel.toUpperCase()}`
            : 'Provenance, formats, sync hierarchy & actions'
        }
      />

      {!effectiveLyricsDoc || !provenance ? (
        <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 12}}>
            No lyrics currently loaded. Play a song, pick a document in Library, or search lyrics first.
          </Text>
        </View>
      ) : (
        <>
          {/* SONG HERO + STATUS SUMMARY */}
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
                  {effectiveLyricsDoc.title}
                </Text>
                <Text style={[styles.monoSub, {color: theme.textSecondary}]} numberOfLines={1}>
                  {effectiveLyricsDoc.artist}
                </Text>
                {effectiveLyricsDoc.album ? (
                  <Text style={[styles.monoSub, {color: theme.textMuted}]} numberOfLines={1}>
                    {effectiveLyricsDoc.album}
                  </Text>
                ) : null}
              </View>
            </View>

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
          </View>

          {/* CONSOLIDATED DOCUMENT ACTIONS (NO DUPLICATES) */}
          <BoxySectionHeader theme={theme} label="DOCUMENT ACTIONS" />
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.actionsGrid}>
              <Pressable
                testID="converted-lyrics-edit-btn"
                accessibilityRole="button"
                accessibilityLabel="Edit Sync"
                onPress={handleOpenEditor}
                style={[styles.actionBtn, {backgroundColor: theme.accent, borderColor: theme.accent}]}>
                <Text style={[styles.actionBtnText, {color: theme.onAccent}]}>EDIT SYNC</Text>
              </Pressable>

              {sessionMatchesTrack ? (
                <Pressable
                  testID="details-use-now-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Use Now"
                  onPress={handleUseNow}
                  style={[
                    styles.actionBtn,
                    {backgroundColor: theme.surfaceElevated, borderColor: theme.accent},
                  ]}>
                  <Text style={[styles.actionBtnText, {color: theme.accent}]}>USE NOW</Text>
                </Pressable>
              ) : null}

              <Pressable
                testID="converted-phoneme-download-btn"
                accessibilityRole="button"
                accessibilityLabel="Export Lyrq JSON"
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
                  {downloadingPhonemeJson ? 'SAVING JSON…' : 'LYRQ JSON'}
                </Text>
              </Pressable>

              {sourceRawFile ? (
                <Pressable
                  testID="source-code-preview-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Source File"
                  onPress={() => setSourceCodeOpen(true)}
                  style={[
                    styles.actionBtn,
                    {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
                  ]}>
                  <EyeIcon size={14} color={theme.textPrimary} />
                  <Text style={[styles.actionBtnText, {color: theme.textPrimary}]}>
                    SOURCE FILE (.{sourceRawFile.extension.toUpperCase()})
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                testID="details-export-both-btn"
                accessibilityRole="button"
                accessibilityLabel="Export Both"
                disabled={exportingBoth}
                onPress={handleExportBoth}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.cardBorder,
                    opacity: exportingBoth ? 0.6 : 1,
                  },
                ]}>
                <Text style={[styles.actionBtnText, {color: theme.textPrimary}]}>
                  {exportingBoth ? 'EXPORTING…' : 'EXPORT BOTH'}
                </Text>
              </Pressable>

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
                    <Text style={[styles.actionBtnText, {color: theme.textSecondary}]}>RENAME</Text>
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
              <Text style={[styles.monoFeedback, {color: theme.success}]}>{actionFeedback}</Text>
            ) : null}
          </View>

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

          {/* SECTION A – Song Information */}
          <BoxySectionHeader theme={theme} label="SECTION A · SONG INFORMATION" withDivider />
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <InfoRow
              label="Duration"
              value={
                effectiveLyricsDoc.durationMs > 0
                  ? formatDurationMs(effectiveLyricsDoc.durationMs)
                  : '—'
              }
            />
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

          {/* SECTION B – Lyrics Source Information */}
          <BoxySectionHeader theme={theme} label="SECTION B · LYRICS SOURCE INFORMATION" withDivider />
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
                    Playing via {session.displayAppName} · Lyrics supplied by {provenance.providerName}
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
                routeCanonical
                  ? 'Local Canonical JSON'
                  : fromCache
                  ? 'Offline SQLite Cache'
                  : 'Live Network'
              }
            />
          </View>

          {/* SECTION C – Provider Synchronization Capabilities */}
          <Pressable
            onPress={() => setCapabilitiesExpanded(v => !v)}
            style={styles.collapsibleHeader}>
            <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>
              SECTION C · PROVIDER SYNCHRONIZATION CAPABILITIES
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

          {/* SECTION D – Original Lyrics Synchronization Level */}
          <BoxySectionHeader theme={theme} label="SECTION D · ORIGINAL LYRICS SYNCHRONIZATION LEVEL" withDivider />
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <InfoRow label="Original Source" value={provenance.providerName} />
            <InfoRow
              label="Original Synchronization Level"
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

          {/* SECTION E – Lyrq Lyrics Conversion Information */}
          <Pressable
            onPress={() => setConversionExpanded(v => !v)}
            style={styles.collapsibleHeader}>
            <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>
              SECTION E · LYRQ CONVERSION INFORMATION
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

          {/* SECTION F – Converted Lyrics Preview */}
          <BoxySectionHeader theme={theme} label="SECTION F · CONVERTED LYRICS" withDivider />
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.convertedHeader}>
              <Text style={[styles.convertedHeading, {color: theme.textPrimary}]}>
                Converted Lyrics
              </Text>
              <Pressable
                testID="converted-lyrics-preview-eye"
                accessibilityRole="button"
                accessibilityLabel="Preview Converted Lyrics"
                onPress={() => setPreviewOpen(true)}
                style={[styles.actionBtn, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder}]}>
                <EyeIcon size={16} color={theme.textPrimary} />
                <Text style={[styles.actionBtnText, {color: theme.textPrimary}]}>
                  PREVIEW INSPECTOR
                </Text>
              </Pressable>
            </View>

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
              {convLines.slice(0, 3).map(l => (
                <Text key={l.id} style={{color: theme.textSecondary, fontFamily: BOXY_MONO_FONT, fontSize: 12}} numberOfLines={1}>
                  {l.sequence}. {l.text} ({l.startMs}–{l.endMs}ms)
                </Text>
              ))}
              {convLines.length > 3 ? (
                <Text style={{color: theme.textMuted, fontFamily: BOXY_MONO_FONT, fontSize: 11}}>
                  + {convLines.length - 3} more lines (tap Preview Inspector to inspect full hierarchy)
                </Text>
              ) : null}
            </View>
          </View>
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
  songHero: {flexDirection: 'row', alignItems: 'center', gap: 12},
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
  badgeRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2},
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
  convertedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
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
