import {lyricTextOn} from './LyricColors';
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {LyricPhoneme, LyricWord} from '../models/lyrics';
import {isCustomBundledLyricsFont} from '../synchronization/lyricsFontResolver';

interface SyllableTextProps {
  word: LyricWord;
  isActiveLine: boolean;
  isPastLine: boolean;
  isActiveWord: boolean;
  isCompletedWordInLine: boolean;
  activeSyllableIndex: number;
  activePhonemeIndex: number;
  phonemeProgress: number;
  currentPositionMs?: number;
  isLightTheme: boolean;
  inkBackground?: string;
  fontSize: number;
  fontFamily?: string;
  enableGlow: boolean;
  activeColorOverride?: string;
  completedColorOverride?: string;
  upcomingColorOverride?: string;
  glowColorOverride?: string;
}

/**
 * Pure typography-first renderer for PHONEME mode:
 * - Zero boxes, zero pills, zero borders, zero background chips
 * - Completed phonemes inside current line stay crisp bright white (#FFFFFF)
 * - Current phoneme is brightest white with subtle glow
 * - Upcoming phonemes are dimmed dark grey
 * - Backward/forward seeks recalculate directly from timestamps
 */
export const SyllableText: React.FC<SyllableTextProps> = ({
  word,
  isActiveLine,
  isPastLine,
  isActiveWord,
  isCompletedWordInLine,
  activeSyllableIndex,
  activePhonemeIndex,
  phonemeProgress,
  currentPositionMs,
  isLightTheme,
  inkBackground = isLightTheme ? '#FFFFFF' : '#101114',
  fontSize,
  fontFamily,
  enableGlow,
  activeColorOverride,
  completedColorOverride,
  upcomingColorOverride,
  glowColorOverride,
}) => {
  const flatPhonemes: Array<{
    phoneme: LyricPhoneme;
    sIdx: number;
    pIdx: number;
  }> = [];

  (word.syllables ?? []).forEach((syl, sIdx) => {
    (syl.phonemes ?? []).forEach((phoneme, pIdx) => {
      flatPhonemes.push({phoneme, sIdx, pIdx});
    });
  });

  const brightColor = activeColorOverride || (isLightTheme ? '#0F172A' : '#FFFFFF');
  const pastLineColor =
    completedColorOverride ||
    (isLightTheme ? 'rgba(15, 23, 42, 0.44)' : 'rgba(255, 255, 255, 0.44)');
  const upcomingColor =
    upcomingColorOverride ||
    (isLightTheme ? 'rgba(15, 23, 42, 0.28)' : 'rgba(255, 255, 255, 0.30)');
  const glowColor =
    glowColorOverride ||
    (isLightTheme ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.72)');

  const phonemeFontSize = Math.max(13, Math.round(fontSize * 0.72));
  const litPhonemeFontSize = Math.max(phonemeFontSize + 2, Math.round(phonemeFontSize * 1.12));
  const phonemeLineHeight = Math.round(litPhonemeFontSize * 1.32);
  const useCustomAssetFont = isCustomBundledLyricsFont(fontFamily);

  if (flatPhonemes.length === 0) {
    const isLitWord = isActiveLine && (isActiveWord || isCompletedWordInLine);
    const color = !isActiveLine
      ? isPastLine
        ? pastLineColor
        : upcomingColor
      : isLitWord
      ? brightColor
      : upcomingColor;
    return (
      <View style={styles.phonemeWordSlot}>
        <Text
          style={[
            styles.wordText,
            {
              fontSize: isLitWord ? litPhonemeFontSize : phonemeFontSize,
              lineHeight: phonemeLineHeight,
              fontFamily,
              fontWeight: useCustomAssetFont ? 'normal' : isActiveWord ? '800' : '700',
              color,
              textShadowColor: enableGlow && isActiveWord ? glowColor : 'transparent',
              textShadowOffset: {width: 0, height: 0},
              textShadowRadius: enableGlow && isActiveWord ? 8 : 0,
            },
          ]}>
          {lyricTextOn(word.text, inkBackground)}
        </Text>
      </View>
    );
  }

  const useTimestamps = typeof currentPositionMs === 'number' && currentPositionMs > 0;
  // Preserve system IPA font glyphs when bundled Latin display OTF is active
  const ipaFontFamily = useCustomAssetFont ? undefined : fontFamily;

  return (
    <View style={styles.phonemeWordSlot}>
      <Text
        style={[
          styles.wordText,
          {fontSize: phonemeFontSize, lineHeight: phonemeLineHeight, fontFamily: ipaFontFamily},
        ]}>
        {flatPhonemes.map(({phoneme, sIdx, pIdx}, idx) => {
          const isCompletedByTime = useTimestamps && currentPositionMs! >= phoneme.endTimeMs;
          const isActiveByTime =
            useTimestamps &&
            currentPositionMs! >= phoneme.startTimeMs &&
            currentPositionMs! < phoneme.endTimeMs;

          const isCompletedInCurrentLine =
            isActiveLine &&
            (isCompletedByTime ||
              isCompletedWordInLine ||
              (isActiveWord &&
                (sIdx < activeSyllableIndex ||
                  (sIdx === activeSyllableIndex && pIdx < activePhonemeIndex))));
          const isCurrentPhn =
            isActiveLine &&
            (useTimestamps
              ? isActiveByTime
              : isActiveWord && sIdx === activeSyllableIndex && pIdx === activePhonemeIndex);

          const isLitPhn = isActiveLine && (isCurrentPhn || isCompletedInCurrentLine);

          const color = !isActiveLine
            ? isPastLine
              ? pastLineColor
              : upcomingColor
            : isLitPhn
            ? brightColor
            : upcomingColor;

          const phnFontSize = isCompletedInCurrentLine
            ? litPhonemeFontSize
            : isCurrentPhn
            ? Math.round(
                phonemeFontSize +
                  (litPhonemeFontSize - phonemeFontSize) *
                    Math.max(0.45, Math.min(1, phonemeProgress * 1.4)),
              )
            : phonemeFontSize;

          return (
            <React.Fragment key={`${phoneme.id ?? phoneme.ipa}-${idx}`}>
              {idx > 0 ? (
                <Text style={{fontSize: isLitPhn ? litPhonemeFontSize : phonemeFontSize, color: upcomingColor}}>
                  {' '}
                </Text>
              ) : null}
              <Text
                style={{
                  fontSize: phnFontSize,
                  fontWeight: isCurrentPhn ? '900' : isCompletedInCurrentLine ? '800' : '600',
                  color,
                  textShadowColor:
                    enableGlow && isCurrentPhn ? glowColor : 'transparent',
                  textShadowOffset: {width: 0, height: 0},
                  textShadowRadius:
                    enableGlow && isCurrentPhn ? 7 + 3 * phonemeProgress : 0,
                }}>
                /{phoneme.ipa}/
              </Text>
            </React.Fragment>
          );
        })}
      </Text>
      <Text
        style={[
          styles.parentWordCaption,
          {
            fontFamily,
            fontWeight: useCustomAssetFont ? 'normal' : '600',
            color: !isActiveLine
              ? isPastLine
                ? pastLineColor
                : upcomingColor
              : isActiveWord || isCompletedWordInLine
              ? brightColor
              : upcomingColor,
            opacity: isActiveWord ? 0.92 : isCompletedWordInLine ? 0.85 : 0.45,
          },
        ]}>
        {lyricTextOn(word.text, inkBackground)}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  phonemeWordSlot: {
    alignItems: 'center',
    marginHorizontal: 7,
    marginVertical: 3,
  },
  wordText: {
    includeFontPadding: false,
  },
  parentWordCaption: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
});
