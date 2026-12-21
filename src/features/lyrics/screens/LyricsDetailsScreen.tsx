import React, {useEffect, useMemo, useState} from 'react';
import {Alert, Image, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {EyeIcon} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {formatDurationMs} from '@/core/utils/formatTime';
import {CanonicalLyricsDocument} from '../canonical/canonicalSchema';
import {fromCanonicalToLyricsDocument} from '../canonical/lyricsJsonParser';
import {ConvertedLyricsPreviewModal} from '../components/ConvertedLyricsPreviewModal';
import {SourceCodePreviewModal} from '../components/SourceCodePreviewModal';
import {lyricsDownloadService} from '../services/lyricsDownloadService';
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
import {useLyricsEditorStore} from '../store/useLyricsEditorStore';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsDetails'>;

function formatTimestampIso(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
}

/**
 * Enhanced Lyrics Information Page:
 * Displays Sections A-F (Song Metadata, Actual Source Provider, Verified Provider
 * Capabilities Comparison, Original Supply Level, Lyrq Conversion Hierarchy & Status,
 * and Converted Lyrics with Read-Only Eye Preview + Edit in LyricsSyncEditor).
 */
export const LyricsDetailsScreen: React.FC<Props> = ({navigation, route}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const storeDoc = useLyricsStore(s => s.document);
  const storeCanonical = useLyricsStore(s => s.canonicalDocument);
  const fromCache = useLyricsStore(s => s.fromCache);
  const session = useMusicStore(s => s.session);
  const activeDisplayMode = useSettingsStore(s => s.lyricsDisplayMode);
  const loadIntoEditor = useLyricsEditorStore(s => s.loadDocument);

  const [routeCanonical, setRouteCanonical] = useState<CanonicalLyricsDocument | null>(
    route?.params?.canonicalDocument ?? null,
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sourceCodeOpen, setSourceCodeOpen] = useState(false);
  const [downloadingSource, setDownloadingSource] = useState(false);
  const [downloadingPhonemeJson, setDownloadingPhonemeJson] = useState(false);
  const [capabilitiesExpanded, setCapabilitiesExpanded] = useState(true);
  const [conversionExpanded, setConversionExpanded] = useState(true);

  useEffect(() => {
    const filePath = route?.params?.filePath;
    if (!filePath || routeCanonical) return;
    lyricsLocalStorageService
      .loadDocument(filePath)
      .then(loaded => {
        if (loaded) setRouteCanonical(loaded);
      })
      .catch(() => {});
  }, [route?.params?.filePath, routeCanonical]);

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
    session &&
      effectiveLyricsDoc &&
      session.title.trim().toLowerCase() === effectiveLyricsDoc.title.trim().toLowerCase(),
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
      route?.params?.filePath ?? null,
    );
    navigation.navigate('LyricsSyncEditor', {
      filePath: route?.params?.filePath,
    });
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
      Alert.alert(
        'Phoneme JSON Downloaded',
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

  const convLines = provenance?.convertedCanonical.tracks[0]?.lines ?? [];

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
          paddingTop: Math.max(36, insets.top + 8),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()}>
          <Text style={[styles.backBtn, {color: theme.textSecondary}]}>← Back</Text>
        </Pressable>
        <Text style={[styles.heading, {color: theme.textPrimary}]}>Lyrics Information</Text>
        <View style={{width: 46}} />
      </View>

      {!effectiveLyricsDoc || !provenance ? (
        <View style={styles.emptyBox}>
          <Text style={{color: theme.textSecondary}}>
            No lyrics currently loaded. Play a song or search lyrics first.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {/* SECTION A – Song Information */}
          <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>
            SECTION A · SONG INFORMATION
          </Text>
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.songHero}>
              {artworkUri ? (
                <Image source={{uri: artworkUri}} style={styles.artwork} />
              ) : (
                <View style={[styles.artworkFallback, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder}]}>
                  <Text style={{color: theme.accent, fontWeight: '900', fontSize: 18}}>♪</Text>
                </View>
              )}
              <View style={{flex: 1, gap: 2}}>
                <Text style={[styles.songTitle, {color: theme.textPrimary}]} numberOfLines={2}>
                  {effectiveLyricsDoc.title}
                </Text>
                <Text style={{color: theme.textSecondary, fontSize: 13, fontWeight: '700'}} numberOfLines={1}>
                  {effectiveLyricsDoc.artist}
                </Text>
                {effectiveLyricsDoc.album ? (
                  <Text style={{color: theme.textMuted, fontSize: 12}} numberOfLines={1}>
                    Album: {effectiveLyricsDoc.album}
                  </Text>
                ) : null}
              </View>
            </View>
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
            <InfoRow label="Match Confidence" value={`${Math.round(effectiveLyricsDoc.confidence * 100)}%`} />
          </View>

          {/* SECTION B – Lyrics Source Information */}
          <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>
            SECTION B · LYRICS SOURCE INFORMATION
          </Text>
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.providerHeader}>
              <View style={[styles.providerBadge, {backgroundColor: theme.accent}]}>
                <Text style={{color: '#FFFFFF', fontWeight: '900', fontSize: 12}}>
                  {provenance.providerBadge}
                </Text>
              </View>
              <View style={{flex: 1}}>
                <Text style={[styles.providerName, {color: theme.textPrimary}]}>
                  {provenance.providerName}
                </Text>
                {sessionMatchesTrack && session?.displayAppName ? (
                  <Text style={{color: theme.textMuted, fontSize: 11}}>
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
            {sourceRawFile ? (
              <View style={[styles.sourceActionsRow, {borderTopColor: theme.cardBorder}]}>
                <Pressable
                  testID="source-code-preview-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Preview Source Code"
                  onPress={() => setSourceCodeOpen(true)}
                  style={[styles.iconActionBtn, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder}]}>
                  <EyeIcon size={15} color={theme.textPrimary} />
                  <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
                    Preview Code (.{sourceRawFile.extension.toUpperCase()})
                  </Text>
                </Pressable>
                <Pressable
                  testID="source-file-download-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Download Source File"
                  disabled={downloadingSource}
                  onPress={handleDownloadSourceFile}
                  style={[
                    styles.iconActionBtn,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.accent,
                      opacity: downloadingSource ? 0.6 : 1,
                    },
                  ]}>
                  <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>
                    {downloadingSource
                      ? 'Saving...'
                      : `Download .${sourceRawFile.extension.toUpperCase()}`}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {/* SECTION C – Provider Synchronization Capabilities */}
          <Pressable
            onPress={() => setCapabilitiesExpanded(v => !v)}
            style={styles.collapsibleHeader}>
            <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>
              SECTION C · PROVIDER SYNCHRONIZATION CAPABILITIES
            </Text>
            <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>
              {capabilitiesExpanded ? '▾ Hide' : '▸ Show'}
            </Text>
          </Pressable>
          {capabilitiesExpanded && (
            <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
              <Text style={{color: theme.textSecondary, fontSize: 11}}>
                Verified protocol support across integrated Lyrq adapters vs runtime data returned for a specific song.
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View>
                  <View style={[styles.tableRow, {borderBottomColor: theme.cardBorder, borderBottomWidth: 1}]}>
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
                      style={[styles.tableRow, {borderBottomColor: theme.cardBorder, borderBottomWidth: StyleSheet.hairlineWidth}]}>
                      <View style={styles.colProvider}>
                        <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
                          {cap.name}
                        </Text>
                        <Text style={{color: theme.textMuted, fontSize: 10}}>
                          {cap.formats}
                        </Text>
                      </View>
                      <Text style={[styles.colLyrics, {color: cap.configured ? theme.textSecondary : theme.warning, fontSize: 11}]}>
                        {cap.lyricsSupport}
                      </Text>
                      <Text style={[styles.colCap, {color: capabilityColor(cap.line), fontSize: 11, fontWeight: '700'}]}>
                        {formatCapabilityLabel(cap.line)}
                      </Text>
                      <Text style={[styles.colCap, {color: capabilityColor(cap.word), fontSize: 11, fontWeight: '700'}]}>
                        {formatCapabilityLabel(cap.word)}
                      </Text>
                      <Text style={[styles.colCap, {color: capabilityColor(cap.syllable), fontSize: 11, fontWeight: '700'}]}>
                        {formatCapabilityLabel(cap.syllable)}
                      </Text>
                      <Text style={[styles.colCap, {color: capabilityColor(cap.phoneme), fontSize: 11, fontWeight: '700'}]}>
                        {formatCapabilityLabel(cap.phoneme)}
                      </Text>
                    </View>
                  ))}
                </View>
              </ScrollView>
            </View>
          )}

          {/* SECTION D – Original Lyrics Synchronization Level */}
          <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>
            SECTION D · ORIGINAL LYRICS SYNCHRONIZATION LEVEL
          </Text>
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
            <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>
              {conversionExpanded ? '▾ Hide' : '▸ Show'}
            </Text>
          </Pressable>
          {conversionExpanded && (
            <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
              <Text style={{color: theme.textSecondary, fontSize: 12, fontWeight: '700'}}>
                Conversion Hierarchy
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
                      <Text style={{color: theme.accent, fontSize: 10, fontWeight: '800'}}>
                        {step.originBadge}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>

              <Text style={{color: theme.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 4}}>
                Actual Processing Steps
              </Text>
              {provenance.processingSteps.map((step, i) => (
                <Text key={i} style={{color: theme.textPrimary, fontSize: 12}}>
                  {i + 1}. {step}
                </Text>
              ))}

              <Text style={{color: theme.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 6}}>
                Conversion Status Table
              </Text>
              <View style={[styles.tableRow, {borderBottomColor: theme.cardBorder, borderBottomWidth: 1}]}>
                <Text style={[styles.colConvLevel, styles.colHead, {color: theme.textMuted}]}>Level</Text>
                <Text style={[styles.colConvAvail, styles.colHead, {color: theme.textMuted}]}>Availability</Text>
                <Text style={[styles.colConvOrigin, styles.colHead, {color: theme.textMuted}]}>Origin / Status</Text>
              </View>
              {provenance.levelReports.map(rep => (
                <View
                  key={rep.level}
                  style={[styles.tableRow, {borderBottomColor: theme.cardBorder, borderBottomWidth: StyleSheet.hairlineWidth}]}>
                  <Text style={[styles.colConvLevel, {color: theme.textPrimary, fontSize: 12, fontWeight: '800'}]}>
                    {rep.level}
                  </Text>
                  <Text style={[styles.colConvAvail, {color: rep.available ? theme.textPrimary : theme.textMuted, fontSize: 11}]}>
                    {rep.available ? `Available (${rep.segmentCount})` : 'Unavailable'}
                  </Text>
                  <Text style={[styles.colConvOrigin, {color: levelStatusColor(rep.status), fontSize: 11, fontWeight: '800'}]}>
                    {rep.status} · {rep.originSummary}
                  </Text>
                </View>
              ))}
              <Text style={{color: theme.textMuted, fontSize: 10}}>
                Note: Timings marked Estimated or Generated by Lyrq are proportional estimates, not acoustic timing.
              </Text>
            </View>
          )}

          {/* SECTION F – Converted Lyrics Preview & Edit */}
          <Text style={[styles.sectionTitle, {color: theme.textMuted}]}>
            SECTION F · CONVERTED LYRICS
          </Text>
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.convertedHeader}>
              <Text style={[styles.convertedHeading, {color: theme.textPrimary}]}>
                Converted Lyrics
              </Text>
              <View style={styles.convertedActions}>
                <Pressable
                  testID="converted-lyrics-preview-eye"
                  accessibilityRole="button"
                  accessibilityLabel="Preview Converted Lyrics"
                  onPress={() => setPreviewOpen(true)}
                  style={[styles.iconActionBtn, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder}]}>
                  <EyeIcon size={16} color={theme.textPrimary} />
                  <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
                    Preview
                  </Text>
                </Pressable>
                <Pressable
                  testID="converted-phoneme-download-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Download Phoneme JSON"
                  disabled={downloadingPhonemeJson}
                  onPress={handleDownloadPhonemeJson}
                  style={[
                    styles.iconActionBtn,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.accent,
                      opacity: downloadingPhonemeJson ? 0.6 : 1,
                    },
                  ]}>
                  <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>
                    {downloadingPhonemeJson ? 'Saving...' : 'Download JSON'}
                  </Text>
                </Pressable>
                <Pressable
                  testID="converted-lyrics-edit-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Edit Converted Lyrics"
                  onPress={handleOpenEditor}
                  style={[styles.editActionBtn, {backgroundColor: theme.accent}]}>
                  <Text style={{color: '#FFFFFF', fontSize: 12, fontWeight: '900'}}>
                    Edit
                  </Text>
                </Pressable>
              </View>
            </View>

            {phonemeConversion?.processing.conversionSummary ? (
              <View style={[styles.confidenceStrip, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder}]}>
                <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '800'}}>
                  Phoneme JSON Export Confidence (Source: {phonemeConversion.processing.conversionSummary.analyzedSourceLevel.toUpperCase()})
                </Text>
                <Text style={{color: theme.accent, fontSize: 11, fontWeight: '800'}}>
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
                  <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '800'}}>
                    {rep.level}
                  </Text>
                  <Text style={{color: levelStatusColor(rep.status), fontSize: 9, fontWeight: '700'}}>
                    {rep.status}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.sampleLinesBox}>
              {convLines.slice(0, 3).map(l => (
                <Text key={l.id} style={{color: theme.textSecondary, fontSize: 12}} numberOfLines={1}>
                  {l.sequence}. {l.text} ({l.startMs}–{l.endMs}ms)
                </Text>
              ))}
              {convLines.length > 3 ? (
                <Text style={{color: theme.textMuted, fontSize: 11}}>
                  + {convLines.length - 3} more lines (tap Preview to inspect full hierarchy)
                </Text>
              ) : null}
            </View>
          </View>
        </ScrollView>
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
    </View>
  );
};

const InfoRow: React.FC<{label: string; value: string}> = ({label, value}) => {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={{color: theme.textSecondary, fontSize: 13}}>{label}</Text>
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
      <Text style={{color: theme.textSecondary, fontSize: 13}}>{label}</Text>
      <Text
        style={{
          color: supplied ? theme.success : theme.textMuted,
          fontSize: 12,
          fontWeight: '800',
        }}>
        {supplied ? 'Available (supplied)' : 'Not supplied'}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, paddingTop: 36},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: 8,
  },
  backBtn: {fontSize: 14, fontWeight: '700', width: 52},
  heading: {fontSize: 18, fontWeight: '900'},
  emptyBox: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  content: {padding: spacing.md, gap: 10, paddingBottom: 44},
  sectionTitle: {fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginTop: 6},
  collapsibleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 10},
  songHero: {flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4},
  artwork: {width: 56, height: 56, borderRadius: 10},
  artworkFallback: {
    width: 56,
    height: 56,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  songTitle: {fontSize: 16, fontWeight: '900'},
  providerHeader: {flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2},
  providerBadge: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerName: {fontSize: 15, fontWeight: '900'},
  row: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12},
  rowVal: {fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right'},
  divider: {height: 1, marginVertical: 2},
  tableRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 8},
  colHead: {fontSize: 10, fontWeight: '800'},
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
    borderRadius: radii.sm,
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
  convertedHeading: {fontSize: 16, fontWeight: '900'},
  convertedActions: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8},
  sourceActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 10,
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  confidenceStrip: {
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  iconActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  editActionBtn: {
    borderRadius: radii.pill,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  hierarchyPills: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  levelPill: {
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    minWidth: 74,
  },
  sampleLinesBox: {gap: 4, marginTop: 2},
});
