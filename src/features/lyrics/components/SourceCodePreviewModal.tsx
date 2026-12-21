import React, {useMemo} from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {SourceRawFileDescriptor} from '../services/lyricsPhonemeExportConverter';

const CODE_FONT = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
const CHUNK_LINES = 80;

interface CodeViewerPaneProps {
  code: string;
  formatLabel: string;
  filename?: string;
  subtitle?: string;
  isReconstructed?: boolean;
  onDownload?: () => void;
  downloadLabel?: string;
  downloading?: boolean;
  downloadTestID?: string;
}

function buildNumberedChunks(code: string): Array<{key: string; text: string}> {
  const rawLines = code.split(/\r?\n/);
  const padWidth = Math.max(3, String(rawLines.length).length);
  const chunks: Array<{key: string; text: string}> = [];

  for (let start = 0; start < rawLines.length; start += CHUNK_LINES) {
    const slice = rawLines.slice(start, start + CHUNK_LINES);
    const formatted = slice
      .map((line, idx) => `${String(start + idx + 1).padStart(padWidth, ' ')} │ ${line}`)
      .join('\n');
    chunks.push({key: `chunk_${start}`, text: formatted});
  }
  return chunks;
}

/**
 * Reusable monospace code viewer with aligned line numbers, format badge,
 * horizontal + vertical scroll, and optional direct file download action.
 */
export const CodeViewerPane: React.FC<CodeViewerPaneProps> = ({
  code,
  formatLabel,
  filename,
  subtitle,
  isReconstructed,
  onDownload,
  downloadLabel,
  downloading = false,
  downloadTestID,
}) => {
  const theme = useTheme();
  const lineCount = useMemo(() => (code ? code.split(/\r?\n/).length : 0), [code]);
  const chunks = useMemo(() => buildNumberedChunks(code || ''), [code]);

  return (
    <View style={styles.paneWrap}>
      <View
        style={[
          styles.metaBar,
          {backgroundColor: theme.surface, borderColor: theme.cardBorder},
        ]}>
        <View style={styles.metaLeft}>
          <View style={styles.metaTopLine}>
            <View style={[styles.formatBadge, {backgroundColor: theme.accent}]}>
              <Text style={styles.formatBadgeText}>{formatLabel.toUpperCase()}</Text>
            </View>
            <Text style={{color: theme.textMuted, fontSize: 11, fontWeight: '700'}}>
              {lineCount} lines · {code.length} chars
            </Text>
          </View>
          {filename ? (
            <Text
              style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700', fontFamily: CODE_FONT}}
              numberOfLines={1}>
              {filename}
            </Text>
          ) : null}
          {subtitle ? (
            <Text style={{color: theme.textSecondary, fontSize: 11}} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
          {isReconstructed ? (
            <Text style={{color: theme.warning, fontSize: 10, fontWeight: '700'}}>
              Reconstructed from cached source snapshot (exact raw text was not cached)
            </Text>
          ) : null}
        </View>

        {onDownload ? (
          <Pressable
            testID={downloadTestID}
            accessibilityRole="button"
            disabled={downloading}
            onPress={onDownload}
            style={[
              styles.downloadBtn,
              {backgroundColor: theme.accent, opacity: downloading ? 0.65 : 1},
            ]}>
            {downloading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.downloadBtnText}>
                {downloadLabel || `Download`}
              </Text>
            )}
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        style={[styles.codeFrame, {borderColor: theme.cardBorder}]}
        contentContainerStyle={styles.codeVerticalContent}>
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View style={styles.chunksColumn}>
            {chunks.map((chunk, idx) => (
              <Text
                key={chunk.key}
                testID={idx === 0 ? 'source-code-viewer-text' : undefined}
                selectable
                style={styles.codeText}>
                {chunk.text}
              </Text>
            ))}
          </View>
        </ScrollView>
      </ScrollView>
    </View>
  );
};

interface SourceCodePreviewModalProps {
  visible: boolean;
  onClose: () => void;
  descriptor: SourceRawFileDescriptor | null;
  title?: string;
  onDownload?: () => void;
  downloading?: boolean;
}

/**
 * Full-screen code preview modal for raw lyrics files (.lrc, .ttml, .yrc, .json, .txt).
 */
export const SourceCodePreviewModal: React.FC<SourceCodePreviewModalProps> = ({
  visible,
  onClose,
  descriptor,
  title = 'Source Lyrics Code',
  onDownload,
  downloading = false,
}) => {
  const theme = useTheme();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View
        testID="source-code-preview-modal"
        style={[styles.modalContainer, {backgroundColor: theme.background}]}>
        <View style={[styles.topBar, {borderBottomColor: theme.cardBorder}]}>
          <View style={{flex: 1}}>
            <Text style={[styles.headerTitle, {color: theme.textPrimary}]} numberOfLines={1}>
              {title}
            </Text>
            <Text style={{color: theme.textSecondary, fontSize: 11}} numberOfLines={1}>
              Original raw source payload preview
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close Source Code Preview"
            onPress={onClose}
            style={[styles.closeBtn, {backgroundColor: theme.surfaceElevated}]}>
            <Text style={{color: theme.textPrimary, fontWeight: '800', fontSize: 12}}>
              ✕ Close
            </Text>
          </Pressable>
        </View>

        {!descriptor || !descriptor.content.trim() ? (
          <View style={styles.emptyWrap}>
            <Text style={{color: theme.textSecondary, textAlign: 'center'}}>
              No raw source lyrics content is available for this track.
            </Text>
          </View>
        ) : (
          <CodeViewerPane
            code={descriptor.content}
            formatLabel={descriptor.formatLabel}
            filename={descriptor.suggestedFilename}
            isReconstructed={descriptor.isReconstructed}
            onDownload={onDownload}
            downloadLabel={`Download .${descriptor.extension.toUpperCase()}`}
            downloading={downloading}
            downloadTestID="source-code-download-btn"
          />
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalContainer: {flex: 1, paddingTop: 36},
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerTitle: {fontSize: 17, fontWeight: '900'},
  closeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  emptyWrap: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  paneWrap: {flex: 1, padding: spacing.md, gap: 10},
  metaBar: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  metaLeft: {flex: 1, gap: 4},
  metaTopLine: {flexDirection: 'row', alignItems: 'center', gap: 8},
  formatBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  formatBadgeText: {color: '#FFFFFF', fontSize: 10, fontWeight: '900'},
  downloadBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadBtnText: {color: '#FFFFFF', fontSize: 12, fontWeight: '900'},
  codeFrame: {
    flex: 1,
    backgroundColor: '#0A0B10',
    borderWidth: 1,
    borderRadius: radii.md,
  },
  codeVerticalContent: {padding: 12, flexGrow: 1},
  chunksColumn: {gap: 0},
  codeText: {
    fontFamily: CODE_FONT,
    fontSize: 11.5,
    lineHeight: 17.5,
    color: '#D8DFEE',
  },
});
