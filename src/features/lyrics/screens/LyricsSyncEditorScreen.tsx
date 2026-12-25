import React, {useEffect, useMemo, useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {LyrqNative} from '@/native/android/LyrqNative';
import {fromCanonicalToLyricsDocument} from '../canonical/lyricsJsonParser';
import {EditorHierarchyNavigator} from '../components/EditorHierarchyNavigator';
import {
  LineTextEditControls,
  PhonemeTextEditControls,
  SegmentPagerRow,
  SyllableTextEditControl,
  TimingNudgeRow,
  WordTextEditControls,
} from '../components/EditorStagePanels';
import {KaraokeLineText} from '../components/KaraokeLineText';
import {LyricsAudioTimeline, TimelineSegment} from '../components/LyricsAudioTimeline';
import {lyricsExportService} from '../services/lyricsExportService';
import {
  hasVerifiedChildrenInLine,
  hasVerifiedPhonemesInSyllable,
  hasVerifiedSyllablesInWord,
} from '../services/lyricsTimingService';
import {EditorMode, useLyricsEditorStore} from '../store/useLyricsEditorStore';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsSyncEditor'>;

const MODES: Array<{id: EditorMode; label: string}> = [
  {id: 'line', label: '1. Line'},
  {id: 'word', label: '2. Word'},
  {id: 'syllable', label: '3. Syllable'},
  {id: 'phoneme', label: '4. Phoneme'},
];

const SPEEDS = [0.5, 0.75, 1.0, 1.25, 1.5];

export const LyricsSyncEditorScreen: React.FC<Props> = ({navigation, route}) => {
  const theme = useTheme();
  const session = useMusicStore(s => s.session);
  const mediaPosMs = useMusicStore(s => s.interpolatedPositionMs);
  const sendMediaAction = useMusicStore(s => s.sendAction);
  const applyEditedCanonical = useLyricsStore(s => s.applyEditedCanonical);

  const editor = useLyricsEditorStore();
  const doc = editor.document;

  const [zoom, setZoom] = useState(60);
  const [hasLocalAudio, setHasLocalAudio] = useState(false);
  const [localPlaying, setLocalPlaying] = useState(false);
  const [localPosMs, setLocalPosMs] = useState(0);
  const [localDurationMs, setLocalDurationMs] = useState(0);
  const [localSpeed, setLocalSpeed] = useState(1.0);
  const [newSylText, setNewSylText] = useState('');

  useEffect(() => {
    if (route.params?.filePath) {
      editor.loadFromFile(route.params.filePath);
    }
    return () => {
      LyrqNative.localAudioControl('release').catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.filePath]);

  useEffect(() => {
    if (!hasLocalAudio) return;
    const timer = setInterval(async () => {
      const st = await LyrqNative.getLocalAudioState();
      setLocalPlaying(st.isPlaying);
      setLocalPosMs(st.positionMs);
      if (st.durationMs > 0) setLocalDurationMs(st.durationMs);
    }, 100);
    return () => clearInterval(timer);
  }, [hasLocalAudio]);

  const activePositionMs = hasLocalAudio ? localPosMs : mediaPosMs;
  const activeDurationMs = hasLocalAudio
    ? localDurationMs || doc?.metadata.durationMs || 180_000
    : session?.durationMs || doc?.metadata.durationMs || 180_000;
  const activeIsPlaying = hasLocalAudio ? localPlaying : Boolean(session?.isPlaying);

  const lines = useMemo(() => doc?.tracks[0]?.lines ?? [], [doc]);
  const selectedLineIdx = Math.max(0, lines.findIndex(l => l.id === editor.selectedLineId));
  const selectedLine = lines.find(l => l.id === editor.selectedLineId) ?? lines[0];

  const selectedWordIdx = selectedLine
    ? Math.max(0, selectedLine.words.findIndex(w => w.id === editor.selectedWordId))
    : 0;
  const selectedWord =
    selectedLine?.words.find(w => w.id === editor.selectedWordId) ?? selectedLine?.words[0];

  const selectedSylIdx = selectedWord
    ? Math.max(0, selectedWord.syllables.findIndex(s => s.id === editor.selectedSyllableId))
    : 0;
  const selectedSyllable =
    selectedWord?.syllables.find(s => s.id === editor.selectedSyllableId) ??
    selectedWord?.syllables[0];

  const selectedPhnIdx = selectedSyllable
    ? Math.max(0, selectedSyllable.phonemes.findIndex(p => p.id === editor.selectedPhonemeId))
    : 0;
  const selectedPhoneme =
    selectedSyllable?.phonemes.find(p => p.id === editor.selectedPhonemeId) ??
    selectedSyllable?.phonemes[0];

  const parentTimelineSegment: TimelineSegment | null = useMemo(() => {
    if (editor.mode === 'word' && selectedLine) {
      return {
        id: selectedLine.id,
        label: selectedLine.text,
        startMs: selectedLine.startMs,
        endMs: selectedLine.endMs,
        isEstimated: selectedLine.timingOrigin === 'estimated',
        isSelected: false,
      };
    }
    if (editor.mode === 'syllable' && selectedWord) {
      return {
        id: selectedWord.id,
        label: selectedWord.text,
        startMs: selectedWord.startMs,
        endMs: selectedWord.endMs,
        isEstimated: selectedWord.timingOrigin === 'estimated',
        isSelected: false,
      };
    }
    if (editor.mode === 'phoneme' && selectedSyllable) {
      return {
        id: selectedSyllable.id,
        label: selectedSyllable.text,
        startMs: selectedSyllable.startMs,
        endMs: selectedSyllable.endMs,
        isEstimated: selectedSyllable.timingOrigin === 'estimated',
        isSelected: false,
      };
    }
    return null;
  }, [editor.mode, selectedLine, selectedWord, selectedSyllable]);

  const timelineSegments: TimelineSegment[] = useMemo(() => {
    if (editor.mode === 'line') {
      return lines.map(l => ({
        id: l.id,
        label: l.text,
        startMs: l.startMs,
        endMs: l.endMs,
        isEstimated: l.timingOrigin === 'estimated',
        isSelected: l.id === selectedLine?.id,
      }));
    }
    if (editor.mode === 'word' && selectedLine) {
      return selectedLine.words.map(w => ({
        id: w.id,
        label: w.text,
        startMs: w.startMs,
        endMs: w.endMs,
        isEstimated: w.timingOrigin === 'estimated',
        isSelected: w.id === selectedWord?.id,
      }));
    }
    if (editor.mode === 'syllable' && selectedWord) {
      return selectedWord.syllables.map(s => ({
        id: s.id,
        label: s.text,
        startMs: s.startMs,
        endMs: s.endMs,
        isEstimated: s.timingOrigin === 'estimated',
        isSelected: s.id === selectedSyllable?.id,
      }));
    }
    if (editor.mode === 'phoneme' && selectedSyllable) {
      return selectedSyllable.phonemes.map(p => ({
        id: p.id,
        label: `/${p.ipa}/`,
        startMs: p.startMs,
        endMs: p.endMs,
        isEstimated: p.timingOrigin === 'estimated',
        isSelected: p.id === selectedPhoneme?.id,
      }));
    }
    return [];
  }, [editor.mode, lines, selectedLine, selectedWord, selectedSyllable, selectedPhoneme]);

  const previewDisplayDoc = useMemo(
    () => (doc ? fromCanonicalToLyricsDocument(doc) : null),
    [doc],
  );
  const previewSelectedLine = useMemo(() => {
    if (!previewDisplayDoc || !selectedLine) return null;
    return previewDisplayDoc.lines.find(l => l.id === selectedLine.id) ?? previewDisplayDoc.lines[selectedLineIdx] ?? null;
  }, [previewDisplayDoc, selectedLine, selectedLineIdx]);

  const handleTogglePlay = async () => {
    if (hasLocalAudio) {
      const next = await LyrqNative.localAudioControl(activeIsPlaying ? 'pause' : 'play');
      setLocalPlaying(next.isPlaying);
    } else {
      await sendMediaAction(activeIsPlaying ? 'pause' : 'play');
    }
  };

  const handleSeek = async (ms: number) => {
    if (hasLocalAudio) {
      const next = await LyrqNative.localAudioControl('seekTo', ms);
      setLocalPosMs(next.positionMs);
    } else {
      await sendMediaAction('seekTo', ms);
    }
  };

  const handleCycleSpeed = async () => {
    const idx = SPEEDS.indexOf(localSpeed);
    const nextSpeed = SPEEDS[(idx + 1) % SPEEDS.length] ?? 1.0;
    setLocalSpeed(nextSpeed);
    await LyrqNative.localAudioControl('speed', nextSpeed);
  };

  const handlePickLocalAudio = async () => {
    const loaded = await LyrqNative.pickLocalAudioWithSaf();
    if (!loaded) return;
    setHasLocalAudio(true);
    setLocalDurationMs(loaded.durationMs);
    editor.setWaveformPeaks(loaded.peaks);
  };

  const handleGenerateWordsWithGuard = () => {
    if (!selectedLine) return;
    if (hasVerifiedChildrenInLine(selectedLine)) {
      Alert.alert(
        'Overwrite Verified Child Timings?',
        'This line has manually verified words/syllables. Regenerate estimated word timings?',
        [
          {text: 'Cancel', style: 'cancel'},
          {text: 'Regenerate', style: 'destructive', onPress: () => editor.generateWordsForLine(selectedLine.id)},
        ],
      );
    } else {
      editor.generateWordsForLine(selectedLine.id);
    }
  };

  const handleGenerateSyllablesWithGuard = () => {
    if (!selectedLine || !selectedWord) return;
    if (hasVerifiedSyllablesInWord(selectedWord)) {
      Alert.alert(
        'Overwrite Verified Syllables?',
        `Word "${selectedWord.text}" has manually verified syllables. Regenerate estimated syllables?`,
        [
          {text: 'Cancel', style: 'cancel'},
          {
            text: 'Regenerate',
            style: 'destructive',
            onPress: () => editor.generateSyllablesForWord(selectedLine.id, selectedWord.id),
          },
        ],
      );
    } else {
      editor.generateSyllablesForWord(selectedLine.id, selectedWord.id);
    }
  };

  const handleGeneratePhonemesWithGuard = () => {
    if (!selectedLine || !selectedWord || !selectedSyllable) return;
    if (hasVerifiedPhonemesInSyllable(selectedSyllable)) {
      Alert.alert(
        'Overwrite Verified Phonemes?',
        `Syllable "${selectedSyllable.text}" has manually verified phonemes. Regenerate estimated phonemes?`,
        [
          {text: 'Cancel', style: 'cancel'},
          {
            text: 'Regenerate',
            style: 'destructive',
            onPress: () =>
              editor.generatePhonemesForSyllable(selectedLine.id, selectedWord.id, selectedSyllable.id),
          },
        ],
      );
    } else {
      editor.generatePhonemesForSyllable(selectedLine.id, selectedWord.id, selectedSyllable.id);
    }
  };

  const handleSave = async () => {
    const ok = await editor.saveNow();
    if (!ok) {
      Alert.alert(
        'Validation Failed Before Save',
        editor.saveError ?? editor.validation?.errors[0] ?? 'Fix validation errors before saving.',
      );
    }
  };

  const handleExport = async () => {
    if (!doc) return;
    try {
      const res = await lyricsExportService.exportToUserFolder(doc);
      if (res.uri) Alert.alert('Exported', 'Canonical Lyrics JSON exported successfully.');
    } catch (e) {
      Alert.alert('Export Error', (e as Error).message);
    }
  };

  const handleApplyToDashboard = () => {
    if (!doc) return;
    applyEditedCanonical(doc);
    navigation.navigate('HomeLyrics');
  };

  if (!doc) {
    return (
      <View style={[styles.emptyContainer, {backgroundColor: theme.background}]}>
        <Text style={{color: theme.textSecondary}}>No Canonical Lyrics document loaded.</Text>
        <Pressable onPress={() => navigation.goBack()} style={{marginTop: 12}}>
          <Text style={{color: theme.accent, fontWeight: '800'}}>← Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const docVersion = doc.metadata.documentVersion ?? doc.processing.documentVersion ?? 1;

  return (
    <View style={[styles.container, {backgroundColor: theme.background}]}>
      <View style={styles.headerBar}>
        <Pressable onPress={() => navigation.goBack()}>
          <Text style={{color: theme.textSecondary, fontWeight: '700'}}>← Back</Text>
        </Pressable>
        <View style={styles.headerActions}>
          <Pressable onPress={editor.undo} disabled={editor.undoStack.length === 0}>
            <Text style={{color: editor.undoStack.length ? theme.textPrimary : theme.textMuted, fontWeight: '800'}}>
              ↶ Undo
            </Text>
          </Pressable>
          <Pressable onPress={editor.redo} disabled={editor.redoStack.length === 0}>
            <Text style={{color: editor.redoStack.length ? theme.textPrimary : theme.textMuted, fontWeight: '800'}}>
              ↷ Redo
            </Text>
          </Pressable>
          <Pressable onPress={handleSave}>
            <Text style={{color: editor.validation?.valid === false ? theme.danger : theme.success, fontWeight: '800'}}>
              v{docVersion} · {editor.isDirty ? 'Save*' : 'Saved'}
            </Text>
          </Pressable>
          <Pressable onPress={handleExport}>
            <Text style={{color: theme.accent, fontWeight: '800'}}>Export</Text>
          </Pressable>
          <Pressable onPress={handleApplyToDashboard}>
            <Text style={{color: theme.accent, fontWeight: '800'}}>Play ↗</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.metaRow}>
          <View style={{flex: 1}}>
            <Text style={[styles.title, {color: theme.textPrimary}]} numberOfLines={1}>
              {doc.metadata.title}
            </Text>
            <Text style={{color: theme.textSecondary, fontSize: 12}} numberOfLines={1}>
              {doc.metadata.artist} · {doc.metadata.language.toUpperCase()} · {doc.sync.status.replace(/_/g, ' ').toUpperCase()}
            </Text>
          </View>
          <View style={styles.overlapRow}>
            <Text style={{color: theme.textMuted, fontSize: 11}}>Overlap</Text>
            <Switch value={editor.allowOverlap} onValueChange={editor.setAllowOverlap} />
          </View>
        </View>

        <LyricsAudioTimeline
          durationMs={activeDurationMs}
          positionMs={activePositionMs}
          isPlaying={activeIsPlaying}
          speed={localSpeed}
          hasLocalAudio={hasLocalAudio}
          waveformPeaks={editor.waveformPeaks}
          mode={editor.mode}
          parentSegment={parentTimelineSegment}
          segments={timelineSegments}
          zoomPxPerSec={zoom}
          onZoomChange={setZoom}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onSpeedCycle={handleCycleSpeed}
          onPickLocalAudio={handlePickLocalAudio}
          onSelectSegment={id => {
            if (editor.mode === 'line') editor.selectLine(id);
            if (editor.mode === 'word') editor.selectWord(id);
            if (editor.mode === 'syllable') editor.selectSyllable(id);
            if (editor.mode === 'phoneme') editor.selectPhoneme(id);
          }}
          onAdjustSelectedBoundary={(id, nextStart, nextEnd) => {
            if (editor.mode === 'line') editor.editLineTime(id, nextStart, nextEnd);
            if (editor.mode === 'word' && selectedLine) {
              editor.editWordTime(selectedLine.id, id, nextStart, nextEnd);
            }
            if (editor.mode === 'syllable' && selectedLine && selectedWord) {
              editor.editSyllableTime(selectedLine.id, selectedWord.id, id, nextStart, nextEnd);
            }
            if (editor.mode === 'phoneme' && selectedLine && selectedWord && selectedSyllable) {
              editor.editPhonemeTime(selectedLine.id, selectedWord.id, selectedSyllable.id, id, nextStart, nextEnd);
            }
          }}
        />

        <EditorHierarchyNavigator
          document={doc}
          selectedLineId={selectedLine?.id ?? null}
          selectedWordId={selectedWord?.id ?? null}
          selectedSyllableId={selectedSyllable?.id ?? null}
          selectedPhonemeId={selectedPhoneme?.id ?? null}
          onSwitchMode={editor.setMode}
          onSelectLine={(lineId, startMs) => {
            editor.selectLine(lineId);
            handleSeek(startMs);
          }}
          onSelectWord={(lineId, wordId, startMs) => {
            editor.selectLine(lineId);
            editor.selectWord(wordId);
            handleSeek(startMs);
          }}
          onSelectSyllable={(lineId, wordId, syllableId, startMs) => {
            editor.selectLine(lineId);
            editor.selectWord(wordId);
            editor.selectSyllable(syllableId);
            handleSeek(startMs);
          }}
          onSelectPhoneme={(lineId, wordId, syllableId, phonemeId, startMs) => {
            editor.selectLine(lineId);
            editor.selectWord(wordId);
            editor.selectSyllable(syllableId);
            editor.selectPhoneme(phonemeId);
            handleSeek(startMs);
          }}
        />

        <View style={styles.modeRow}>
          {MODES.map(m => {
            const active = editor.mode === m.id;
            return (
              <Pressable
                key={m.id}
                onPress={() => editor.setMode(m.id)}
                style={[
                  styles.modePill,
                  {backgroundColor: active ? theme.accent : theme.surface, borderColor: theme.cardBorder},
                ]}>
                <Text style={{color: active ? '#FFFFFF' : theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionLabel, {color: theme.textMuted}]}>LINES ({lines.length})</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow: 0}}>
          {lines.map(l => {
            const active = l.id === selectedLine?.id;
            return (
              <Pressable
                key={l.id}
                onPress={() => {
                  editor.selectLine(l.id);
                  handleSeek(l.startMs);
                }}
                style={[
                  styles.itemChip,
                  {
                    backgroundColor: active ? theme.surfaceElevated : theme.surface,
                    borderColor: active ? theme.accent : theme.cardBorder,
                  },
                ]}>
                <Text style={{color: active ? theme.accent : theme.textPrimary, fontSize: 12, fontWeight: '700'}} numberOfLines={1}>
                  {l.sequence}. {l.text.slice(0, 22)}
                </Text>
                <Text style={{color: theme.textMuted, fontSize: 10}}>
                  {l.startMs}–{l.endMs}ms
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* LEVEL 1: LINE EDITOR */}
        {editor.mode === 'line' && selectedLine && (
          <View style={[styles.panel, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <SegmentPagerRow
              title={`Line ${selectedLine.sequence}`}
              currentIndex={selectedLineIdx}
              total={lines.length}
              onPrev={() => {
                const prev = lines[selectedLineIdx - 1];
                if (prev) {
                  editor.selectLine(prev.id);
                  handleSeek(prev.startMs);
                }
              }}
              onNext={() => {
                const next = lines[selectedLineIdx + 1];
                if (next) {
                  editor.selectLine(next.id);
                  handleSeek(next.startMs);
                }
              }}
            />
            <Text style={[styles.panelTitle, {color: theme.textPrimary}]}>{selectedLine.text}</Text>
            <TimingNudgeRow
              label="Line Start"
              valueMs={selectedLine.startMs}
              onMarkHere={() => editor.editLineTime(selectedLine.id, activePositionMs, Math.max(activePositionMs + 500, selectedLine.endMs))}
              onChange={v => editor.editLineTime(selectedLine.id, v, selectedLine.endMs)}
            />
            <TimingNudgeRow
              label="Line End"
              valueMs={selectedLine.endMs}
              onMarkHere={() => editor.editLineTime(selectedLine.id, selectedLine.startMs, activePositionMs)}
              onChange={v => editor.editLineTime(selectedLine.id, selectedLine.startMs, v)}
            />
            <LineTextEditControls
              line={selectedLine}
              lineIndex={selectedLineIdx}
              lineCount={lines.length}
              onEditLineText={text => editor.editLineText(selectedLine.id, text)}
              onReorder={delta => editor.reorderLine(selectedLine.id, delta)}
              onSplit={() => editor.splitLine(selectedLine.id)}
              onMergeNext={() => editor.mergeLines(selectedLine.id)}
              onDelete={() => editor.deleteLine(selectedLine.id)}
              onAddLineAfter={text => editor.addLineAfter(selectedLine.id, text)}
            />
            <View style={styles.stageActionRow}>
              <Pressable onPress={handleGenerateWordsWithGuard} style={[styles.primaryAction, {backgroundColor: theme.accent}]}>
                <Text style={styles.primaryActionText}>Generate Word Timings</Text>
              </Pressable>
              <Pressable
                onPress={() => editor.generateWordsForAllLines()}
                style={[styles.secondaryAction, {borderColor: theme.cardBorder}]}>
                <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>Generate All Lines</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* LEVEL 2: WORD EDITOR (word unit only, never highlights syllables here) */}
        {editor.mode === 'word' && selectedLine && (
          <View style={[styles.panel, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.panelHeader}>
              <Text style={[styles.panelTitle, {color: theme.textPrimary}]}>
                Words in Line {selectedLine.sequence}
              </Text>
              <Pressable onPress={handleGenerateWordsWithGuard}>
                <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>
                  + Generate Words
                </Text>
              </Pressable>
            </View>

            {previewSelectedLine && (
              <View style={[styles.previewStrip, {backgroundColor: theme.background, borderColor: theme.cardBorder}]}>
                <Text style={{color: theme.textMuted, fontSize: 9, fontWeight: '800', marginBottom: 4}}>
                  LIVE WORD PREVIEW (WHOLE-WORD UNIT)
                </Text>
                <KaraokeLineText
                  line={previewSelectedLine}
                  granularity="word"
                  isActive
                  isPast={false}
                  fontSize={16}
                  lineSpacing={1.25}
                  textAlign="center"
                  enableGlow={false}
                  basePositionMs={activePositionMs}
                  baseUpdatedAtMs={Date.now()}
                  isPlaying={activeIsPlaying}
                  playbackSpeed={localSpeed}
                  fallbackPositionMs={activePositionMs}
                />
              </View>
            )}

            <View style={styles.wrapRow}>
              {selectedLine.words.map(w => {
                const active = w.id === selectedWord?.id;
                return (
                  <Pressable
                    key={w.id}
                    onPress={() => {
                      editor.selectWord(w.id);
                      handleSeek(w.startMs);
                    }}
                    style={[
                      styles.tokenChip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceElevated,
                        borderColor: w.needsReview
                          ? theme.danger
                          : w.timingOrigin === 'estimated'
                          ? theme.warning
                          : theme.success,
                      },
                    ]}>
                    <Text style={{color: active ? '#FFFFFF' : theme.textPrimary, fontWeight: '700', fontSize: 13}}>
                      {w.text}
                    </Text>
                    <Text style={{color: active ? '#FFFFFF' : w.needsReview ? theme.warning : theme.textMuted, fontSize: 9}}>
                      {w.needsReview ? 'Review · ' : ''}
                      {w.startMs}-{w.endMs}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {selectedWord && (
              <>
                <SegmentPagerRow
                  title={`Word "${selectedWord.text}"`}
                  currentIndex={selectedWordIdx}
                  total={selectedLine.words.length}
                  onPrev={() => {
                    const prev = selectedLine.words[selectedWordIdx - 1];
                    if (prev) {
                      editor.selectWord(prev.id);
                      handleSeek(prev.startMs);
                    }
                  }}
                  onNext={() => {
                    const next = selectedLine.words[selectedWordIdx + 1];
                    if (next) {
                      editor.selectWord(next.id);
                      handleSeek(next.startMs);
                    }
                  }}
                />
                <TimingNudgeRow
                  label={`"${selectedWord.text}" Start`}
                  valueMs={selectedWord.startMs}
                  onMarkHere={() => editor.editWordTime(selectedLine.id, selectedWord.id, activePositionMs, selectedWord.endMs)}
                  onChange={v => editor.editWordTime(selectedLine.id, selectedWord.id, v, selectedWord.endMs)}
                />
                <TimingNudgeRow
                  label={`"${selectedWord.text}" End`}
                  valueMs={selectedWord.endMs}
                  onMarkHere={() => editor.editWordTime(selectedLine.id, selectedWord.id, selectedWord.startMs, activePositionMs)}
                  onChange={v => editor.editWordTime(selectedLine.id, selectedWord.id, selectedWord.startMs, v)}
                />
                <WordTextEditControls
                  word={selectedWord}
                  wordIndex={selectedWordIdx}
                  wordCount={selectedLine.words.length}
                  onEditWordText={text => editor.editWordText(selectedLine.id, selectedWord.id, text)}
                  onReorder={delta => editor.reorderWordInLine(selectedLine.id, selectedWordIdx, delta)}
                  onSplit={() => editor.splitWordInLine(selectedLine.id, selectedWord.id)}
                  onMergeNext={() => editor.mergeWordsInLine(selectedLine.id, selectedWordIdx)}
                  onDelete={() => editor.removeWordFromLine(selectedLine.id, selectedWord.id)}
                  onAddWord={text => editor.addWordToLine(selectedLine.id, text)}
                />
                <View style={styles.stageActionRow}>
                  <Pressable onPress={handleGenerateSyllablesWithGuard} style={[styles.primaryAction, {backgroundColor: theme.accent}]}>
                    <Text style={styles.primaryActionText}>Generate Syllables</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => editor.generateSyllablesForLine(selectedLine.id)}
                    style={[styles.secondaryAction, {borderColor: theme.cardBorder}]}>
                    <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '700'}}>All Words in Line</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        )}

        {/* LEVEL 3: SYLLABLE EDITOR (visible boundaries here + joined natural preview) */}
        {editor.mode === 'syllable' && selectedLine && !selectedWord && (
          <View style={[styles.panel, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <Text style={{color: theme.textSecondary, fontSize: 12}}>
              Line {selectedLine.sequence} has no segmented words yet. Generate word segments first to edit syllables.
            </Text>
            <Pressable onPress={handleGenerateWordsWithGuard} style={[styles.primaryAction, {backgroundColor: theme.accent, alignSelf: 'flex-start'}]}>
              <Text style={styles.primaryActionText}>Generate Word Timings</Text>
            </Pressable>
          </View>
        )}
        {editor.mode === 'syllable' && selectedLine && selectedWord && (
          <View style={[styles.panel, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.panelHeader}>
              <Text style={[styles.panelTitle, {color: theme.textPrimary}]}>
                Syllables of &quot;{selectedWord.text}&quot;
              </Text>
              <Pressable onPress={handleGenerateSyllablesWithGuard}>
                <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>
                  Regenerate
                </Text>
              </Pressable>
            </View>

            {previewSelectedLine && (
              <View style={[styles.previewStrip, {backgroundColor: theme.background, borderColor: theme.cardBorder}]}>
                <Text style={{color: theme.textMuted, fontSize: 9, fontWeight: '800', marginBottom: 4}}>
                  NATURAL JOINED SYLLABLE PREVIEW
                </Text>
                <KaraokeLineText
                  line={previewSelectedLine}
                  granularity="syllable"
                  isActive
                  isPast={false}
                  fontSize={16}
                  lineSpacing={1.25}
                  textAlign="center"
                  enableGlow={false}
                  basePositionMs={activePositionMs}
                  baseUpdatedAtMs={Date.now()}
                  isPlaying={activeIsPlaying}
                  playbackSpeed={localSpeed}
                  fallbackPositionMs={activePositionMs}
                />
              </View>
            )}

            <View style={styles.wrapRow}>
              {selectedWord.syllables.map((s, sIdx) => {
                const active = s.id === selectedSyllable?.id;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => {
                      editor.selectSyllable(s.id);
                      handleSeek(s.startMs);
                    }}
                    style={[
                      styles.tokenChip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceElevated,
                        borderColor: s.needsReview
                          ? theme.danger
                          : s.timingOrigin === 'estimated'
                          ? theme.warning
                          : theme.success,
                      },
                    ]}>
                    <Text style={{color: active ? '#FFFFFF' : theme.textPrimary, fontWeight: '800', fontSize: 13}}>
                      {s.text}
                    </Text>
                    <Text style={{color: active ? '#FFFFFF' : s.needsReview ? theme.warning : theme.textMuted, fontSize: 9}}>
                      {s.needsReview ? 'Review · ' : ''}#{sIdx + 1} · {s.startMs}-{s.endMs}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {selectedSyllable && (
              <>
                <SegmentPagerRow
                  title={`Syllable "${selectedSyllable.text}"`}
                  currentIndex={selectedSylIdx}
                  total={selectedWord.syllables.length}
                  onPrev={() => {
                    const prev = selectedWord.syllables[selectedSylIdx - 1];
                    if (prev) {
                      editor.selectSyllable(prev.id);
                      handleSeek(prev.startMs);
                    }
                  }}
                  onNext={() => {
                    const next = selectedWord.syllables[selectedSylIdx + 1];
                    if (next) {
                      editor.selectSyllable(next.id);
                      handleSeek(next.startMs);
                    }
                  }}
                />
                <SyllableTextEditControl
                  syllable={selectedSyllable}
                  onEditText={text =>
                    editor.editSyllableText(selectedLine.id, selectedWord.id, selectedSyllable.id, text)
                  }
                />
                <TimingNudgeRow
                  label={`"${selectedSyllable.text}" Start`}
                  valueMs={selectedSyllable.startMs}
                  onMarkHere={() =>
                    editor.editSyllableTime(selectedLine.id, selectedWord.id, selectedSyllable.id, activePositionMs, selectedSyllable.endMs)
                  }
                  onChange={v =>
                    editor.editSyllableTime(selectedLine.id, selectedWord.id, selectedSyllable.id, v, selectedSyllable.endMs)
                  }
                />
                <TimingNudgeRow
                  label={`"${selectedSyllable.text}" End`}
                  valueMs={selectedSyllable.endMs}
                  onMarkHere={() =>
                    editor.editSyllableTime(selectedLine.id, selectedWord.id, selectedSyllable.id, selectedSyllable.startMs, activePositionMs)
                  }
                  onChange={v =>
                    editor.editSyllableTime(selectedLine.id, selectedWord.id, selectedSyllable.id, selectedSyllable.startMs, v)
                  }
                />

                <View style={styles.stageActionRow}>
                  <Pressable
                    disabled={selectedSylIdx <= 0}
                    onPress={() => editor.reorderSyllableInWord(selectedLine.id, selectedWord.id, selectedSylIdx, -1)}
                    style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: selectedSylIdx <= 0 ? 0.45 : 1}]}>
                    <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>◀ Move</Text>
                  </Pressable>
                  <Pressable
                    disabled={selectedSylIdx >= selectedWord.syllables.length - 1}
                    onPress={() => editor.reorderSyllableInWord(selectedLine.id, selectedWord.id, selectedSylIdx, 1)}
                    style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: selectedSylIdx >= selectedWord.syllables.length - 1 ? 0.45 : 1}]}>
                    <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>Move ▶</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => editor.splitSyllableInWord(selectedLine.id, selectedWord.id, selectedSylIdx)}
                    style={[styles.secondaryAction, {borderColor: theme.cardBorder}]}>
                    <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>Split</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => editor.mergeSyllablesInWord(selectedLine.id, selectedWord.id, selectedSylIdx)}
                    style={[styles.secondaryAction, {borderColor: theme.cardBorder}]}>
                    <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>Merge Next</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => editor.removeSyllableFromWord(selectedLine.id, selectedWord.id, selectedSyllable.id)}
                    style={[styles.secondaryAction, {borderColor: theme.danger}]}>
                    <Text style={{color: theme.danger, fontSize: 11, fontWeight: '700'}}>Delete</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleGeneratePhonemesWithGuard}
                    style={[styles.primaryAction, {backgroundColor: theme.accent}]}>
                    <Text style={styles.primaryActionText}>Generate Phonemes</Text>
                  </Pressable>
                </View>
              </>
            )}

            <View style={styles.addRow}>
              <TextInput
                value={newSylText}
                onChangeText={setNewSylText}
                placeholder="Add syllable text"
                placeholderTextColor={theme.textMuted}
                style={[styles.addInput, {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder}]}
              />
              <Pressable
                onPress={() => {
                  if (newSylText.trim()) {
                    editor.addSyllableToWord(selectedLine.id, selectedWord.id, newSylText);
                    setNewSylText('');
                  }
                }}
                style={[styles.addBtn, {backgroundColor: theme.accent}]}>
                <Text style={{color: '#FFFFFF', fontWeight: '800', fontSize: 12}}>+ Add</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* LEVEL 4: PHONEME (IPA) EDITOR */}
        {editor.mode === 'phoneme' && selectedLine && (!selectedWord || !selectedSyllable) && (
          <View style={[styles.panel, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <Text style={{color: theme.textSecondary, fontSize: 12}}>
              {!selectedWord
                ? `Line ${selectedLine.sequence} needs word and syllable segmentation before editing phonemes.`
                : `Word "${selectedWord.text}" needs syllable segmentation before editing phonemes.`}
            </Text>
            <Pressable
              onPress={!selectedWord ? handleGenerateWordsWithGuard : handleGenerateSyllablesWithGuard}
              style={[styles.primaryAction, {backgroundColor: theme.accent, alignSelf: 'flex-start'}]}>
              <Text style={styles.primaryActionText}>
                {!selectedWord ? 'Generate Words' : 'Generate Syllables'}
              </Text>
            </Pressable>
          </View>
        )}
        {editor.mode === 'phoneme' && selectedLine && selectedWord && selectedSyllable && (
          <View style={[styles.panel, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.panelHeader}>
              <Text style={[styles.panelTitle, {color: theme.textPrimary}]}>
                IPA Phonemes for &quot;{selectedSyllable.text}&quot;
              </Text>
              <Pressable onPress={handleGeneratePhonemesWithGuard}>
                <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>
                  Generate G2P
                </Text>
              </Pressable>
            </View>

            <View style={styles.wrapRow}>
              {selectedSyllable.phonemes.map(p => {
                const active = p.id === selectedPhoneme?.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      editor.selectPhoneme(p.id);
                      handleSeek(p.startMs);
                    }}
                    style={[
                      styles.tokenChip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceElevated,
                        borderColor: p.timingOrigin === 'estimated' ? theme.warning : theme.success,
                      },
                    ]}>
                    <Text style={{color: active ? '#FFFFFF' : theme.textPrimary, fontWeight: '800', fontSize: 14}}>
                      /{p.ipa}/
                    </Text>
                    <Text style={{color: active ? '#FFFFFF' : theme.textMuted, fontSize: 9}}>
                      {p.type} · {p.startMs}-{p.endMs}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {selectedPhoneme && (
              <>
                <SegmentPagerRow
                  title={`Phoneme /${selectedPhoneme.ipa}/`}
                  currentIndex={selectedPhnIdx}
                  total={selectedSyllable.phonemes.length}
                  onPrev={() => {
                    const prev = selectedSyllable.phonemes[selectedPhnIdx - 1];
                    if (prev) {
                      editor.selectPhoneme(prev.id);
                      handleSeek(prev.startMs);
                    }
                  }}
                  onNext={() => {
                    const next = selectedSyllable.phonemes[selectedPhnIdx + 1];
                    if (next) {
                      editor.selectPhoneme(next.id);
                      handleSeek(next.startMs);
                    }
                  }}
                />
                <TimingNudgeRow
                  label={`/${selectedPhoneme.ipa}/ Start`}
                  valueMs={selectedPhoneme.startMs}
                  onMarkHere={() =>
                    editor.editPhonemeTime(
                      selectedLine.id,
                      selectedWord.id,
                      selectedSyllable.id,
                      selectedPhoneme.id,
                      activePositionMs,
                      selectedPhoneme.endMs,
                    )
                  }
                  onChange={v =>
                    editor.editPhonemeTime(
                      selectedLine.id,
                      selectedWord.id,
                      selectedSyllable.id,
                      selectedPhoneme.id,
                      v,
                      selectedPhoneme.endMs,
                    )
                  }
                />
                <TimingNudgeRow
                  label={`/${selectedPhoneme.ipa}/ End`}
                  valueMs={selectedPhoneme.endMs}
                  onMarkHere={() =>
                    editor.editPhonemeTime(
                      selectedLine.id,
                      selectedWord.id,
                      selectedSyllable.id,
                      selectedPhoneme.id,
                      selectedPhoneme.startMs,
                      activePositionMs,
                    )
                  }
                  onChange={v =>
                    editor.editPhonemeTime(
                      selectedLine.id,
                      selectedWord.id,
                      selectedSyllable.id,
                      selectedPhoneme.id,
                      selectedPhoneme.startMs,
                      v,
                    )
                  }
                />
                <PhonemeTextEditControls
                  phoneme={selectedPhoneme}
                  phonemeIndex={selectedPhnIdx}
                  phonemeCount={selectedSyllable.phonemes.length}
                  language={doc.metadata.language}
                  onUpdateDetails={patch =>
                    editor.editPhonemeDetails(
                      selectedLine.id,
                      selectedWord.id,
                      selectedSyllable.id,
                      selectedPhoneme.id,
                      patch,
                    )
                  }
                  onReorder={delta =>
                    editor.reorderPhonemeInSyllable(
                      selectedLine.id,
                      selectedWord.id,
                      selectedSyllable.id,
                      selectedPhnIdx,
                      delta,
                    )
                  }
                  onDelete={() =>
                    editor.removePhonemeFromSyllable(
                      selectedLine.id,
                      selectedWord.id,
                      selectedSyllable.id,
                      selectedPhoneme.id,
                    )
                  }
                  onAddPhoneme={(ipa, sym, type) =>
                    editor.addPhonemeToSyllable(
                      selectedLine.id,
                      selectedWord.id,
                      selectedSyllable.id,
                      ipa,
                      sym,
                      type,
                    )
                  }
                />
              </>
            )}
          </View>
        )}

        {editor.validation && (editor.validation.errors.length > 0 || editor.validation.warnings.length > 0) && (
          <View style={[styles.panel, {backgroundColor: theme.surface, borderColor: editor.validation.errors.length > 0 ? theme.danger : theme.warning}]}>
            <Text style={{color: editor.validation.errors.length > 0 ? theme.danger : theme.warning, fontWeight: '800', fontSize: 12}}>
              Validation ({editor.validation.errors.length} errors, {editor.validation.warnings.length} warnings)
            </Text>
            {editor.validation.errors.slice(0, 3).map((e, i) => (
              <Text key={`e_${i}`} style={{color: theme.danger, fontSize: 11}}>{e}</Text>
            ))}
            {editor.validation.warnings.slice(0, 3).map((w, i) => (
              <Text key={`w_${i}`} style={{color: theme.textSecondary, fontSize: 11}}>{w}</Text>
            ))}
          </View>
        )}

        {doc.processing.originalImportedSnapshot && (
          <Pressable
            onPress={() => editor.resetToOriginalSnapshot()}
            style={[styles.resetBtn, {borderColor: theme.cardBorder}]}>
            <Text style={{color: theme.textSecondary, fontSize: 12, fontWeight: '700'}}>
              Reset to Original Imported Lyrics Snapshot
            </Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, paddingTop: 36},
  emptyContainer: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: 8,
  },
  headerActions: {flexDirection: 'row', gap: 10, alignItems: 'center'},
  scrollContent: {paddingHorizontal: spacing.md, gap: 12, paddingBottom: 42},
  metaRow: {flexDirection: 'row', alignItems: 'center', gap: 8},
  title: {fontSize: 18, fontWeight: '900'},
  overlapRow: {flexDirection: 'row', alignItems: 'center', gap: 4},
  modeRow: {flexDirection: 'row', gap: 8},
  modePill: {flex: 1, borderWidth: 1, borderRadius: radii.pill, paddingVertical: 8, alignItems: 'center'},
  sectionLabel: {fontSize: 10, fontWeight: '800', letterSpacing: 1.2},
  itemChip: {borderWidth: 1, borderRadius: radii.sm, paddingHorizontal: 10, paddingVertical: 6, marginRight: 8, maxWidth: 180},
  panel: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 10},
  panelHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  panelTitle: {fontSize: 15, fontWeight: '800'},
  previewStrip: {
    borderWidth: 1,
    borderRadius: radii.sm,
    padding: spacing.sm,
    alignItems: 'center',
  },
  wrapRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  tokenChip: {borderWidth: 1, borderRadius: radii.sm, paddingHorizontal: 10, paddingVertical: 6, alignItems: 'center'},
  stageActionRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4},
  primaryAction: {paddingHorizontal: 14, paddingVertical: 9, borderRadius: radii.pill},
  primaryActionText: {color: '#FFFFFF', fontSize: 12, fontWeight: '800'},
  secondaryAction: {borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.pill},
  addRow: {flexDirection: 'row', gap: 8, marginTop: 4},
  addInput: {flex: 1, borderWidth: 1, borderRadius: radii.sm, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13},
  addBtn: {paddingHorizontal: 14, borderRadius: radii.sm, justifyContent: 'center'},
  resetBtn: {borderWidth: 1, borderRadius: radii.pill, paddingVertical: 11, alignItems: 'center'},
});
