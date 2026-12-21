import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {CanonicalLyricsDocument} from '../canonical/canonicalSchema';
import {EditorMode} from '../store/useLyricsEditorStore';

interface EditorHierarchyNavigatorProps {
  document: CanonicalLyricsDocument;
  selectedLineId: string | null;
  selectedWordId: string | null;
  selectedSyllableId: string | null;
  selectedPhonemeId: string | null;
  onSelectLine: (lineId: string, startMs: number) => void;
  onSelectWord: (lineId: string, wordId: string, startMs: number) => void;
  onSelectSyllable: (lineId: string, wordId: string, syllableId: string, startMs: number) => void;
  onSelectPhoneme: (
    lineId: string,
    wordId: string,
    syllableId: string,
    phonemeId: string,
    startMs: number,
  ) => void;
  onSwitchMode: (mode: EditorMode) => void;
}

/**
 * Collapsible Track -> Line -> Word -> Syllable -> Phoneme hierarchy navigator.
 * Selecting any segment highlights it in the editor, switches to its editor stage,
 * and seeks audio playback to its start timestamp.
 */
export const EditorHierarchyNavigator: React.FC<EditorHierarchyNavigatorProps> = ({
  document,
  selectedLineId,
  selectedWordId,
  selectedSyllableId,
  selectedPhonemeId,
  onSelectLine,
  onSelectWord,
  onSelectSyllable,
  onSelectPhoneme,
  onSwitchMode,
}) => {
  const theme = useTheme();
  const [treeOpen, setTreeOpen] = useState(false);
  const [expandedLines, setExpandedLines] = useState<Record<string, boolean>>({});
  const [expandedWords, setExpandedWords] = useState<Record<string, boolean>>({});
  const [expandedSyls, setExpandedSyls] = useState<Record<string, boolean>>({});

  const mainTrack = document.tracks[0];
  const lines = mainTrack?.lines ?? [];

  const toggle = (
    setter: React.Dispatch<React.SetStateAction<Record<string, boolean>>>,
    id: string,
  ) => {
    setter(prev => ({...prev, [id]: !prev[id]}));
  };

  return (
    <View style={[styles.container, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
      <Pressable onPress={() => setTreeOpen(v => !v)} style={styles.header}>
        <Text style={{color: theme.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1.1}}>
          HIERARCHY NAVIGATOR · TRACK ({lines.length} LINES)
        </Text>
        <Text style={{color: theme.accent, fontSize: 11, fontWeight: '800'}}>
          {treeOpen ? '▾ Collapse' : '▸ Expand Tree'}
        </Text>
      </Pressable>

      {treeOpen && (
        <View style={styles.treeBody}>
          {lines.map(line => {
            const lineSelected = line.id === selectedLineId;
            const lineExpanded = Boolean(expandedLines[line.id]) || lineSelected;
            return (
              <View key={line.id} style={styles.lineNode}>
                <View style={styles.nodeRow}>
                  <Pressable onPress={() => toggle(setExpandedLines, line.id)} hitSlop={8}>
                    <Text style={{color: theme.textMuted, fontSize: 12, width: 18}}>
                      {lineExpanded ? '▾' : '▸'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.nodeLabelBtn}
                    onPress={() => {
                      onSelectLine(line.id, line.startMs);
                      onSwitchMode('line');
                    }}>
                    <Text
                      style={{
                        color: lineSelected ? theme.accent : theme.textPrimary,
                        fontWeight: lineSelected ? '900' : '700',
                        fontSize: 12,
                      }}
                      numberOfLines={1}>
                      L{line.sequence}: {line.text} ({line.startMs}–{line.endMs}ms)
                    </Text>
                  </Pressable>
                </View>

                {lineExpanded && line.words.length > 0 && (
                  <View style={[styles.indent, {borderLeftColor: theme.cardBorder}]}>
                    {line.words.map(word => {
                      const wordSelected = lineSelected && word.id === selectedWordId;
                      const wordExpanded = Boolean(expandedWords[word.id]) || wordSelected;
                      return (
                        <View key={word.id} style={styles.wordNode}>
                          <View style={styles.nodeRow}>
                            <Pressable onPress={() => toggle(setExpandedWords, word.id)} hitSlop={8}>
                              <Text style={{color: theme.textMuted, fontSize: 11, width: 16}}>
                                {word.syllables.length > 0 ? (wordExpanded ? '▾' : '▸') : '•'}
                              </Text>
                            </Pressable>
                            <Pressable
                              style={styles.nodeLabelBtn}
                              onPress={() => {
                                onSelectWord(line.id, word.id, word.startMs);
                                onSwitchMode('word');
                              }}>
                              <Text
                                style={{
                                  color: wordSelected ? theme.accent : theme.textSecondary,
                                  fontWeight: wordSelected ? '800' : '600',
                                  fontSize: 11,
                                }}>
                                W{word.sequence}: {word.text} ({word.startMs}–{word.endMs}ms)
                              </Text>
                            </Pressable>
                          </View>

                          {wordExpanded && word.syllables.length > 0 && (
                            <View style={[styles.indent, {borderLeftColor: theme.cardBorder}]}>
                              {word.syllables.map(syl => {
                                const sylSelected = wordSelected && syl.id === selectedSyllableId;
                                const sylExpanded = Boolean(expandedSyls[syl.id]) || sylSelected;
                                return (
                                  <View key={syl.id} style={styles.sylNode}>
                                    <View style={styles.nodeRow}>
                                      <Pressable onPress={() => toggle(setExpandedSyls, syl.id)} hitSlop={8}>
                                        <Text style={{color: theme.textMuted, fontSize: 11, width: 16}}>
                                          {syl.phonemes.length > 0 ? (sylExpanded ? '▾' : '▸') : '·'}
                                        </Text>
                                      </Pressable>
                                      <Pressable
                                        style={styles.nodeLabelBtn}
                                        onPress={() => {
                                          onSelectSyllable(line.id, word.id, syl.id, syl.startMs);
                                          onSwitchMode('syllable');
                                        }}>
                                        <Text
                                          style={{
                                            color: sylSelected ? theme.accent : theme.textSecondary,
                                            fontWeight: sylSelected ? '800' : '600',
                                            fontSize: 11,
                                          }}>
                                          S{syl.sequence}: {syl.text} ({syl.startMs}–{syl.endMs}ms)
                                        </Text>
                                      </Pressable>
                                    </View>

                                    {sylExpanded && syl.phonemes.length > 0 && (
                                      <View style={[styles.indent, styles.phnWrap, {borderLeftColor: theme.cardBorder}]}>
                                        {syl.phonemes.map(phn => {
                                          const phnSelected = sylSelected && phn.id === selectedPhonemeId;
                                          return (
                                            <Pressable
                                              key={phn.id}
                                              onPress={() => {
                                                onSelectPhoneme(
                                                  line.id,
                                                  word.id,
                                                  syl.id,
                                                  phn.id,
                                                  phn.startMs,
                                                );
                                                onSwitchMode('phoneme');
                                              }}
                                              style={[
                                                styles.phnChip,
                                                {
                                                  backgroundColor: phnSelected
                                                    ? theme.accent
                                                    : theme.surfaceElevated,
                                                  borderColor: theme.cardBorder,
                                                },
                                              ]}>
                                              <Text
                                                style={{
                                                  color: phnSelected ? '#FFFFFF' : theme.textPrimary,
                                                  fontSize: 10,
                                                  fontWeight: '700',
                                                }}>
                                                /{phn.ipa}/ ({phn.startMs}–{phn.endMs})
                                              </Text>
                                            </Pressable>
                                          );
                                        })}
                                      </View>
                                    )}
                                  </View>
                                );
                              })}
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {borderWidth: 1, borderRadius: radii.md, padding: spacing.sm, gap: 6},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  treeBody: {gap: 6, marginTop: 4},
  lineNode: {gap: 4},
  wordNode: {gap: 3},
  sylNode: {gap: 3},
  nodeRow: {flexDirection: 'row', alignItems: 'center'},
  nodeLabelBtn: {flex: 1, paddingVertical: 2},
  indent: {borderLeftWidth: 1, paddingLeft: 10, marginLeft: 6, gap: 4},
  phnWrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 2},
  phnChip: {borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3},
});
