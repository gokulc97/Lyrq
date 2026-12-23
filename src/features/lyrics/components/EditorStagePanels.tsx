import React, {useEffect, useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {
  CanonicalLine,
  CanonicalPhoneme,
  CanonicalSyllable,
  CanonicalWord,
  PhonemeType,
} from '../canonical/canonicalSchema';

export const SegmentPagerRow: React.FC<{
  title: string;
  currentIndex: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
}> = ({title, currentIndex, total, onPrev, onNext}) => {
  const theme = useTheme();
  return (
    <View style={styles.pagerRow}>
      <Pressable
        disabled={currentIndex <= 0}
        onPress={onPrev}
        style={[
          styles.pagerBtn,
          {backgroundColor: theme.surfaceElevated, opacity: currentIndex <= 0 ? 0.45 : 1},
        ]}>
        <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '800'}}>◀ Prev</Text>
      </Pressable>
      <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '800'}}>
        {title} ({total > 0 ? `${currentIndex + 1}/${total}` : '0'})
      </Text>
      <Pressable
        disabled={currentIndex < 0 || currentIndex >= total - 1}
        onPress={onNext}
        style={[
          styles.pagerBtn,
          {
            backgroundColor: theme.surfaceElevated,
            opacity: currentIndex < 0 || currentIndex >= total - 1 ? 0.45 : 1,
          },
        ]}>
        <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '800'}}>Next ▶</Text>
      </Pressable>
    </View>
  );
};

export const TimingNudgeRow: React.FC<{
  label: string;
  valueMs: number;
  onMarkHere: () => void;
  onChange: (nextMs: number) => void;
}> = ({label, valueMs, onMarkHere, onChange}) => {
  const theme = useTheme();
  const [numericDraft, setNumericDraft] = useState(String(valueMs));

  useEffect(() => {
    setNumericDraft(String(valueMs));
  }, [valueMs]);

  const applyNumeric = () => {
    const parsed = parseInt(numericDraft.trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onChange(parsed);
    } else {
      setNumericDraft(String(valueMs));
    }
  };

  return (
    <View style={styles.nudgeRow}>
      <Text style={{color: theme.textSecondary, fontSize: 12, fontWeight: '700', flex: 1}} numberOfLines={1}>
        {label}:
      </Text>
      <TextInput
        value={numericDraft}
        onChangeText={setNumericDraft}
        onSubmitEditing={applyNumeric}
        onBlur={applyNumeric}
        keyboardType="numeric"
        accessibilityLabel={`${label} milliseconds`}
        style={[
          styles.numInput,
          {
            backgroundColor: theme.surfaceElevated,
            color: theme.textPrimary,
            borderColor: theme.cardBorder,
          },
        ]}
      />
      <View style={styles.nudgeBtns}>
        <Pressable
          onPress={() => onChange(Math.max(0, valueMs - 100))}
          style={[styles.nudgeBtn, {backgroundColor: theme.surfaceElevated}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>-100</Text>
        </Pressable>
        <Pressable
          onPress={() => onChange(Math.max(0, valueMs - 20))}
          style={[styles.nudgeBtn, {backgroundColor: theme.surfaceElevated}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>-20</Text>
        </Pressable>
        <Pressable
          onPress={() => onChange(valueMs + 20)}
          style={[styles.nudgeBtn, {backgroundColor: theme.surfaceElevated}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>+20</Text>
        </Pressable>
        <Pressable
          onPress={() => onChange(valueMs + 100)}
          style={[styles.nudgeBtn, {backgroundColor: theme.surfaceElevated}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>+100</Text>
        </Pressable>
        <Pressable onPress={onMarkHere} style={[styles.nudgeBtn, {backgroundColor: theme.accent}]}>
          <Text style={{color: '#FFFFFF', fontSize: 11, fontWeight: '800'}}>Set</Text>
        </Pressable>
      </View>
    </View>
  );
};

export const LineTextEditControls: React.FC<{
  line: CanonicalLine;
  lineIndex: number;
  lineCount: number;
  onEditLineText: (text: string) => void;
  onReorder: (delta: -1 | 1) => void;
  onSplit: () => void;
  onMergeNext: () => void;
  onDelete: () => void;
  onAddLineAfter: (text: string) => void;
}> = ({
  line,
  lineIndex,
  lineCount,
  onEditLineText,
  onReorder,
  onSplit,
  onMergeNext,
  onDelete,
  onAddLineAfter,
}) => {
  const theme = useTheme();
  const [lineDraft, setLineDraft] = useState(line.text);
  const [newLineDraft, setNewLineDraft] = useState('');

  useEffect(() => {
    setLineDraft(line.text);
  }, [line.id, line.text]);

  return (
    <View style={styles.structGroup}>
      <View style={styles.editInputRow}>
        <TextInput
          value={lineDraft}
          onChangeText={setLineDraft}
          placeholder="Edit line text"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.editInput,
            {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
          ]}
        />
        <Pressable
          onPress={() => {
            if (lineDraft.trim() && lineDraft.trim() !== line.text) {
              onEditLineText(lineDraft);
            }
          }}
          style={[styles.smallPrimaryBtn, {backgroundColor: theme.accent}]}>
          <Text style={styles.btnTextWhite}>Save Text</Text>
        </Pressable>
      </View>

      <View style={styles.stageActionRow}>
        <Pressable
          disabled={lineIndex <= 0}
          onPress={() => onReorder(-1)}
          style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: lineIndex <= 0 ? 0.45 : 1}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>↑ Up</Text>
        </Pressable>
        <Pressable
          disabled={lineIndex >= lineCount - 1}
          onPress={() => onReorder(1)}
          style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: lineIndex >= lineCount - 1 ? 0.45 : 1}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>↓ Down</Text>
        </Pressable>
        <Pressable onPress={onSplit} style={[styles.secondaryAction, {borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>Split Line</Text>
        </Pressable>
        <Pressable
          disabled={lineIndex >= lineCount - 1}
          onPress={onMergeNext}
          style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: lineIndex >= lineCount - 1 ? 0.45 : 1}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>Merge Next</Text>
        </Pressable>
        <Pressable
          disabled={lineCount <= 1}
          onPress={onDelete}
          style={[styles.secondaryAction, {borderColor: theme.danger, opacity: lineCount <= 1 ? 0.45 : 1}]}>
          <Text style={{color: theme.danger, fontSize: 11, fontWeight: '700'}}>Delete Line</Text>
        </Pressable>
      </View>

      <View style={styles.editInputRow}>
        <TextInput
          value={newLineDraft}
          onChangeText={setNewLineDraft}
          placeholder="Add new line after selected"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.editInput,
            {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
          ]}
        />
        <Pressable
          onPress={() => {
            if (newLineDraft.trim()) {
              onAddLineAfter(newLineDraft);
              setNewLineDraft('');
            }
          }}
          style={[styles.smallPrimaryBtn, {backgroundColor: theme.accent}]}>
          <Text style={styles.btnTextWhite}>+ Add Line</Text>
        </Pressable>
      </View>
    </View>
  );
};

export const WordTextEditControls: React.FC<{
  word: CanonicalWord;
  wordIndex: number;
  wordCount: number;
  onEditWordText: (text: string) => void;
  onReorder: (delta: -1 | 1) => void;
  onSplit: () => void;
  onMergeNext: () => void;
  onDelete: () => void;
  onAddWord: (text: string) => void;
}> = ({
  word,
  wordIndex,
  wordCount,
  onEditWordText,
  onReorder,
  onSplit,
  onMergeNext,
  onDelete,
  onAddWord,
}) => {
  const theme = useTheme();
  const [wordDraft, setWordDraft] = useState(word.text);
  const [newWordDraft, setNewWordDraft] = useState('');

  useEffect(() => {
    setWordDraft(word.text);
  }, [word.id, word.text]);

  return (
    <View style={styles.structGroup}>
      <View style={styles.editInputRow}>
        <TextInput
          value={wordDraft}
          onChangeText={setWordDraft}
          placeholder="Edit word text"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.editInput,
            {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
          ]}
        />
        <Pressable
          onPress={() => {
            if (wordDraft.trim() && wordDraft.trim() !== word.text) {
              onEditWordText(wordDraft);
            }
          }}
          style={[styles.smallPrimaryBtn, {backgroundColor: theme.accent}]}>
          <Text style={styles.btnTextWhite}>Apply</Text>
        </Pressable>
      </View>

      <View style={styles.stageActionRow}>
        <Pressable
          disabled={wordIndex <= 0}
          onPress={() => onReorder(-1)}
          style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: wordIndex <= 0 ? 0.45 : 1}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>◀ Move</Text>
        </Pressable>
        <Pressable
          disabled={wordIndex >= wordCount - 1}
          onPress={() => onReorder(1)}
          style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: wordIndex >= wordCount - 1 ? 0.45 : 1}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>Move ▶</Text>
        </Pressable>
        <Pressable onPress={onSplit} style={[styles.secondaryAction, {borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>Split Word</Text>
        </Pressable>
        <Pressable
          disabled={wordIndex >= wordCount - 1}
          onPress={onMergeNext}
          style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: wordIndex >= wordCount - 1 ? 0.45 : 1}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>Merge Next</Text>
        </Pressable>
        <Pressable onPress={onDelete} style={[styles.secondaryAction, {borderColor: theme.danger}]}>
          <Text style={{color: theme.danger, fontSize: 11, fontWeight: '700'}}>Delete</Text>
        </Pressable>
      </View>

      <View style={styles.editInputRow}>
        <TextInput
          value={newWordDraft}
          onChangeText={setNewWordDraft}
          placeholder="Add word to line"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.editInput,
            {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
          ]}
        />
        <Pressable
          onPress={() => {
            if (newWordDraft.trim()) {
              onAddWord(newWordDraft);
              setNewWordDraft('');
            }
          }}
          style={[styles.smallPrimaryBtn, {backgroundColor: theme.accent}]}>
          <Text style={styles.btnTextWhite}>+ Word</Text>
        </Pressable>
      </View>
    </View>
  );
};

const PHONEME_TYPES: PhonemeType[] = ['consonant', 'vowel', 'diphthong', 'long_vowel'];

export const PhonemeTextEditControls: React.FC<{
  phoneme: CanonicalPhoneme;
  phonemeIndex: number;
  phonemeCount: number;
  language: string;
  onUpdateDetails: (patch: {symbol?: string; ipa?: string; type?: PhonemeType}) => void;
  onReorder: (delta: -1 | 1) => void;
  onDelete: () => void;
  onAddPhoneme: (ipa: string, symbol: string, type: PhonemeType) => void;
}> = ({
  phoneme,
  phonemeIndex,
  phonemeCount,
  language,
  onUpdateDetails,
  onReorder,
  onDelete,
  onAddPhoneme,
}) => {
  const theme = useTheme();
  const [ipaDraft, setIpaDraft] = useState(phoneme.ipa);
  const [symDraft, setSymDraft] = useState(phoneme.symbol);
  const [newIpa, setNewIpa] = useState('');

  useEffect(() => {
    setIpaDraft(phoneme.ipa);
    setSymDraft(phoneme.symbol);
  }, [phoneme.id, phoneme.ipa, phoneme.symbol]);

  return (
    <View style={styles.structGroup}>
      <Text style={{color: theme.textMuted, fontSize: 10, fontWeight: '700'}}>
        Language: {language.toUpperCase()} · Origin: {phoneme.timingOrigin} · Confidence:{' '}
        {phoneme.confidence !== null ? `${Math.round(phoneme.confidence * 100)}%` : 'Estimated / Manual'}
      </Text>

      <View style={styles.editInputRow}>
        <TextInput
          value={ipaDraft}
          onChangeText={setIpaDraft}
          placeholder="IPA (e.g. æ)"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.editInput,
            {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
          ]}
        />
        <TextInput
          value={symDraft}
          onChangeText={setSymDraft}
          placeholder="Symbol"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.editInput,
            {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
          ]}
        />
        <Pressable
          onPress={() => onUpdateDetails({ipa: ipaDraft.trim() || phoneme.ipa, symbol: symDraft.trim() || phoneme.symbol})}
          style={[styles.smallPrimaryBtn, {backgroundColor: theme.accent}]}>
          <Text style={styles.btnTextWhite}>Apply</Text>
        </Pressable>
      </View>

      <View style={styles.stageActionRow}>
        {PHONEME_TYPES.map(pt => {
          const active = phoneme.type === pt;
          return (
            <Pressable
              key={pt}
              onPress={() => onUpdateDetails({type: pt})}
              style={[
                styles.secondaryAction,
                {
                  borderColor: active ? theme.accent : theme.cardBorder,
                  backgroundColor: active ? theme.accent : 'transparent',
                },
              ]}>
              <Text style={{color: active ? '#FFFFFF' : theme.textSecondary, fontSize: 10, fontWeight: '700'}}>
                {pt}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.stageActionRow}>
        <Pressable
          disabled={phonemeIndex <= 0}
          onPress={() => onReorder(-1)}
          style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: phonemeIndex <= 0 ? 0.45 : 1}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>◀ Move</Text>
        </Pressable>
        <Pressable
          disabled={phonemeIndex >= phonemeCount - 1}
          onPress={() => onReorder(1)}
          style={[styles.secondaryAction, {borderColor: theme.cardBorder, opacity: phonemeIndex >= phonemeCount - 1 ? 0.45 : 1}]}>
          <Text style={{color: theme.textPrimary, fontSize: 11, fontWeight: '700'}}>Move ▶</Text>
        </Pressable>
        <Pressable onPress={onDelete} style={[styles.secondaryAction, {borderColor: theme.danger}]}>
          <Text style={{color: theme.danger, fontSize: 11, fontWeight: '700'}}>Delete Phoneme</Text>
        </Pressable>
      </View>

      <View style={styles.editInputRow}>
        <TextInput
          value={newIpa}
          onChangeText={setNewIpa}
          placeholder="Add IPA phoneme (e.g. tʃ)"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.editInput,
            {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
          ]}
        />
        <Pressable
          onPress={() => {
            if (newIpa.trim()) {
              onAddPhoneme(newIpa.trim(), newIpa.trim(), 'consonant');
              setNewIpa('');
            }
          }}
          style={[styles.smallPrimaryBtn, {backgroundColor: theme.accent}]}>
          <Text style={styles.btnTextWhite}>+ Phoneme</Text>
        </Pressable>
      </View>
    </View>
  );
};

export const SyllableTextEditControl: React.FC<{
  syllable: CanonicalSyllable;
  onEditText: (text: string) => void;
}> = ({syllable, onEditText}) => {
  const theme = useTheme();
  const [draft, setDraft] = useState(syllable.text);

  useEffect(() => {
    setDraft(syllable.text);
  }, [syllable.id, syllable.text]);

  return (
    <View style={styles.editInputRow}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        placeholder="Edit syllable text"
        placeholderTextColor={theme.textMuted}
        style={[
          styles.editInput,
          {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
        ]}
      />
      <Pressable
        onPress={() => {
          if (draft.trim() && draft.trim() !== syllable.text) {
            onEditText(draft.trim());
          }
        }}
        style={[styles.smallPrimaryBtn, {backgroundColor: theme.accent}]}>
        <Text style={styles.btnTextWhite}>Apply Text</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  pagerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  pagerBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 0,
  },
  nudgeRow: {flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap'},
  numInput: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12,
    fontWeight: '700',
    minWidth: 68,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  nudgeBtns: {flexDirection: 'row', gap: 4},
  nudgeBtn: {paddingHorizontal: 7, paddingVertical: 5, borderRadius: 0},
  structGroup: {gap: 8, marginTop: 2},
  editInputRow: {flexDirection: 'row', gap: 8, alignItems: 'center'},
  editInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
  },
  smallPrimaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.sm,
    justifyContent: 'center',
  },
  btnTextWhite: {color: '#FFFFFF', fontWeight: '800', fontSize: 11},
  stageActionRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  secondaryAction: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
});
