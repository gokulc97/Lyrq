import React, {useCallback, useEffect, useId, useMemo, useRef, useState} from 'react';
import {
  FlatList,
  Image,
  ListRenderItemInfo,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {
  AppleMapsBrandIcon,
  MapNavigationFooterIcon,
  PlayTriangleIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {LyricsDisplayMode, LyricsStyleSettings} from '@/core/types';
import {
  ActiveSyncState,
  LyricLine,
  LyricsDocument,
  LyricSyllable,
  LyricWord,
} from '../models/lyrics';
import {resolveLyricsColorsForMode} from '../synchronization/lyricsColorResolver';
import {resolveLyricsFontFamily} from '../synchronization/lyricsFontResolver';
import {resolveLyricsHierarchyForDisplay} from '../synchronization/lyricsHierarchyResolver';
import {lyricsPlaybackSynchronizer} from '../synchronization/lyricsPlaybackSynchronizer';
import {computeSyncState} from '../synchronization/syncEngine';
import {
  buildChatConversation,
  ChatBubbleDescriptor,
  formatChatDayTimeStamp,
  formatMusicSourceLabel,
  formatPlaybackMmSs,
  getRevealedSyllableCount,
  getRevealedWordCount,
  MUSIC_CARD_PALETTES,
  resolveBubbleWords,
} from './chatConversationModel';

interface ChatLyricsViewProps {
  document: LyricsDocument | null;
  syncState?: ActiveSyncState;
  styleSettings: LyricsStyleSettings;
  displayMode: LyricsDisplayMode;
  isLoading?: boolean;
  error?: string | null;
  compact?: boolean;
}

const MAX_RENDERED_HISTORY_BUBBLES = 20;
const SCROLL_AWAY_OFFSET_PX = 40;

const MAP_ROUTE_VARIANTS: readonly string[] = [
  'M 14 58 L 62 56 L 96 42 L 154 64 L 204 42 L 268 48',
  'M 14 48 L 78 66 L 138 38 L 194 64 L 236 52 L 282 70',
  'M 16 74 L 74 44 L 132 56 L 192 38 L 234 56 L 274 36',
];

const MAP_WAYPOINTS: ReadonlyArray<{cx: number; cy: number; deg: number}> = [
  {cx: 204, cy: 42, deg: 6},
  {cx: 194, cy: 64, deg: -14},
  {cx: 192, cy: 38, deg: 22},
];

const MAP_PIN_COORDS: ReadonlyArray<{cx: number; cy: number}> = [
  {cx: 268, cy: 48},
  {cx: 282, cy: 70},
  {cx: 274, cy: 36},
];

/**
 * Finds the next word/syllable/phoneme boundary strictly within a single active line
 * so intra-line animations never trigger list-wide re-renders.
 */
function findNextLineBoundaryMs(
  line: LyricLine,
  words: LyricWord[],
  posMs: number,
  displayMode: LyricsDisplayMode,
): number | null {
  let candidate: number | null = null;
  const pick = (ms: number | undefined) => {
    if (ms === undefined || ms <= posMs) return;
    if (candidate === null || ms < candidate) candidate = ms;
  };

  pick(line.endTimeMs);
  if (displayMode !== 'line') {
    for (const w of words) {
      pick(w.startTimeMs);
      pick(w.endTimeMs);
      if (displayMode === 'syllable' && w.syllables) {
        for (const s of w.syllables) {
          pick(s.startTimeMs);
          pick(s.endTimeMs);
        }
      }
      if (displayMode === 'phoneme' && w.syllables) {
        for (const s of w.syllables) {
          if (s.phonemes) {
            for (const p of s.phonemes) {
              pick(p.startTimeMs);
              pick(p.endTimeMs);
            }
          }
        }
      }
    }
  }
  return candidate;
}

/**
 * Crisp curved iMessage bottom corner tail rendered flush at the outer bubble edge.
 */
const ChatBubbleTail: React.FC<{
  side: 'left' | 'right';
  color: string;
}> = React.memo(({side, color}) => {
  const d =
    side === 'right'
      ? 'M 0 5 C 1.2 11 4.2 15.6 9.6 17.6 C 6.4 18 3.2 18 0 18 Z'
      : 'M 10 5 C 8.8 11 5.8 15.6 0.4 17.6 C 3.6 18 6.8 18 10 18 Z';

  return (
    <View
      pointerEvents="none"
      style={[
        styles.tailContainer,
        side === 'right' ? styles.tailRight : styles.tailLeft,
      ]}>
      <Svg width={10} height={18} viewBox="0 0 10 18" fill="none">
        <Path d={d} fill={color} />
      </Svg>
    </View>
  );
});

/**
 * Memoized top gradient vignette mask so SVG gradients never re-render during lyrics ticks.
 */
const ChatTopFadeMask: React.FC<{
  height: number;
  fadeMaskColor: string;
  hasExternalBgEffect: boolean;
}> = React.memo(({height, fadeMaskColor, hasExternalBgEffect}) => {
  const topFadeId = useId().replace(/[^a-zA-Z0-9_]/g, '_');
  return (
    <View pointerEvents="none" style={[styles.topFadeMask, {height}]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`topFade-${topFadeId}`} x1="0" y1="0" x2="0" y2="1">
            <Stop
              offset="0%"
              stopColor={fadeMaskColor}
              stopOpacity={hasExternalBgEffect ? '0.78' : '0.96'}
            />
            <Stop offset="58%" stopColor={fadeMaskColor} stopOpacity="0.54" />
            <Stop offset="100%" stopColor={fadeMaskColor} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#topFade-${topFadeId})`} />
      </Svg>
    </View>
  );
});

/**
 * Individual syllable revealed smoothly on UI thread inside the active bubble.
 */
const ChatAnimatedSyllable: React.FC<{
  syllable: LyricSyllable;
  isCurrent: boolean;
  isSettledInitial: boolean;
  fontSize: number;
  lineHeight: number;
  fontFamily?: string;
  textColor: string;
  activeTextColor: string;
  glowColor: string;
}> = React.memo(
  ({
    syllable,
    isCurrent,
    isSettledInitial,
    fontSize,
    lineHeight,
    fontFamily,
    textColor,
    activeTextColor,
    glowColor,
  }) => {
    const reveal = useSharedValue(isSettledInitial ? 1 : 0);
    const sylDurMs = Math.max(65, syllable.endTimeMs - syllable.startTimeMs);
    const enterDurMs = Math.min(180, Math.max(75, Math.round(sylDurMs * 0.65)));

    useEffect(() => {
      if (isSettledInitial) {
        reveal.value = 1;
        return;
      }
      reveal.value = withTiming(1, {
        duration: enterDurMs,
        easing: Easing.inOut(Easing.quad),
      });
    }, [isSettledInitial, enterDurMs, reveal]);

    const animatedSylStyle = useAnimatedStyle(() => {
      'worklet';
      const p = reveal.value;
      const inv = 1 - p;
      const easeOut = 1 - inv * inv;
      const popOvershoot = Math.sin(Math.PI * p) * 0.16;
      const scale = isSettledInitial ? 1 : 0.72 + 0.28 * easeOut + popOvershoot;
      const opacity = isSettledInitial ? 1 : Math.min(1, p * 2.5);
      const translateY = isSettledInitial ? 0 : 5 * inv * inv;

      return {
        opacity,
        transform: [{translateY}, {scale}],
      };
    });

    return (
      <Animated.View style={[styles.syllableInlineItem, animatedSylStyle]}>
        <Text
          style={[
            styles.wordText,
            {
              fontSize,
              lineHeight,
              fontFamily,
              color: isCurrent ? activeTextColor : textColor,
              fontWeight: isCurrent ? '800' : '600',
              textShadowColor: isCurrent ? glowColor : 'transparent',
              textShadowRadius: isCurrent ? 7 : 0,
            },
          ]}>
          {syllable.text}
        </Text>
      </Animated.View>
    );
  },
);

/**
 * Active word / syllable streaming token rendered strictly for the single active line.
 */
const ChatAnimatedWord: React.FC<{
  lineIndex: number;
  word: LyricWord;
  wordIndex: number;
  totalWords: number;
  isCurrentWord: boolean;
  posMs: number;
  displayMode: LyricsDisplayMode;
  fontSize: number;
  fontFamily?: string;
  textColor: string;
  activeTextColor: string;
  glowColor: string;
}> = React.memo(
  ({
    lineIndex,
    word,
    wordIndex,
    totalWords,
    isCurrentWord,
    posMs,
    displayMode,
    fontSize,
    fontFamily,
    textColor,
    activeTextColor,
    glowColor,
  }) => {
    const startSettled = displayMode === 'line';
    const reveal = useSharedValue(startSettled ? 1 : 0);

    const wordDurMs = Math.max(80, word.endTimeMs - word.startTimeMs);
    const enterDurMs = Math.min(240, Math.max(115, Math.round(wordDurMs * 0.58)));

    const isSyllableStreaming =
      displayMode === 'syllable' &&
      Boolean(word.syllables && word.syllables.length > 1);

    useEffect(() => {
      if (startSettled || isSyllableStreaming) {
        reveal.value = 1;
        return;
      }
      reveal.value = withTiming(1, {
        duration: enterDurMs,
        easing: Easing.inOut(Easing.quad),
      });
    }, [startSettled, isSyllableStreaming, enterDurMs, reveal]);

    const animatedWordStyle = useAnimatedStyle(() => {
      'worklet';
      if (startSettled || isSyllableStreaming) {
        return {opacity: 1, transform: [{translateY: 0}, {scale: 1}]};
      }
      const p = reveal.value;
      const inv = 1 - p;
      const easeOut = 1 - inv * inv;
      const popOvershoot = Math.sin(Math.PI * p) * 0.16;
      const scale = 0.78 + 0.22 * easeOut + popOvershoot;
      const opacity = Math.min(1, p * 2.35);
      const translateY = 6 * inv * inv;

      return {
        opacity,
        transform: [{translateY}, {scale}],
      };
    });

    const trailingSpace = wordIndex < totalWords - 1 ? ' ' : '';
    const lineHeight = Math.round(fontSize * 1.28);

    if (isSyllableStreaming && word.syllables) {
      const revealedSylCount = getRevealedSyllableCount(
        word,
        posMs,
        displayMode,
        false,
        false,
      );
      const visibleSyllables = word.syllables.slice(0, revealedSylCount);

      return (
        <View style={styles.syllableWordCluster}>
          {visibleSyllables.map((syl, sIdx) => {
            const isSylCurrent =
              posMs >= syl.startTimeMs &&
              (posMs < syl.endTimeMs ||
                (isCurrentWord && sIdx === visibleSyllables.length - 1));
            const sylSettled = posMs >= word.endTimeMs;

            return (
              <ChatAnimatedSyllable
                key={syl.id ?? `${lineIndex}-w-${wordIndex}-s-${sIdx}`}
                syllable={syl}
                isCurrent={isSylCurrent}
                isSettledInitial={sylSettled}
                fontSize={fontSize}
                lineHeight={lineHeight}
                fontFamily={fontFamily}
                textColor={textColor}
                activeTextColor={activeTextColor}
                glowColor={glowColor}
              />
            );
          })}
          {trailingSpace ? (
            <Text style={[styles.wordText, {fontSize, lineHeight, fontFamily}]}>
              {trailingSpace}
            </Text>
          ) : null}
        </View>
      );
    }

    const highlightNow = isCurrentWord && displayMode !== 'line';

    return (
      <Animated.View style={[styles.wordInlineWrapper, animatedWordStyle]}>
        <Text
          style={[
            styles.wordText,
            {
              fontSize,
              lineHeight,
              fontFamily,
              color: highlightNow ? activeTextColor : textColor,
              fontWeight: highlightNow ? '800' : '600',
              textShadowColor: highlightNow ? glowColor : 'transparent',
              textShadowRadius: highlightNow ? 8 : 0,
            },
          ]}>
          {word.text}
          {trailingSpace}
        </Text>
      </Animated.View>
    );
  },
);

/**
 * Lightweight settled bubble body for already-completed bubbles (`isPast` / `isPlain`).
 * Renders a single native `<Text>` with zero word worklets so scrolling and navigation stay instant.
 */
const ChatSettledBubbleBody: React.FC<{
  line: LyricLine;
  fontSize: number;
  fontFamily?: string;
  textColor: string;
}> = React.memo(({line, fontSize, fontFamily, textColor}) => {
  const lineHeight = Math.round(fontSize * 1.28);
  return (
    <Text
      style={[
        styles.wordText,
        {
          fontSize,
          lineHeight,
          fontFamily,
          color: textColor,
          fontWeight: '600',
        },
      ]}>
      {line.text}
    </Text>
  );
});

/**
 * Isolated active-line streaming controller: subscribes to playback ticks strictly for
 * the ONE currently singing bubble so FlatList and historical bubbles never re-render on intra-line ticks.
 */
const ChatActiveBubbleBody: React.FC<{
  descriptor: ChatBubbleDescriptor;
  displayMode: LyricsDisplayMode;
  fontSize: number;
  fontFamily?: string;
  textColor: string;
  activeHighlightColor: string;
  glowColor: string;
  fallbackSyncState?: ActiveSyncState;
  onTokenReveal?: () => void;
}> = React.memo(
  ({
    descriptor,
    displayMode,
    fontSize,
    fontFamily,
    textColor,
    activeHighlightColor,
    glowColor,
    fallbackSyncState,
    onTokenReveal,
  }) => {
    const session = useMusicStore(s => s.session);
    const storeLastPositionMs = useLyricsStore(s => s.lastPositionMs);
    const lyricsSyncOffsetMs = useSettingsStore(s => s.lyricsSyncOffsetMs);
    const customFonts = useSettingsStore(s => s.customFonts);
    const [boundaryTick, setBoundaryTick] = useState(0);
    const lastRevealedTokenCountRef = useRef(-1);

    const words = useMemo(
      () => resolveBubbleWords(descriptor.line),
      [descriptor.line],
    );

    const nowMs = session?.isPlaying ? Date.now() : 0;
    void boundaryTick;

    let posMs = storeLastPositionMs;
    if (session) {
      posMs = lyricsPlaybackSynchronizer.computeCurrentPositionMs(
        {
          positionMs: session.positionMs,
          isPlaying: session.isPlaying,
          playbackSpeed: session.playbackSpeed,
          updatedAt: session.updatedAt,
          syncOffsetMs: lyricsSyncOffsetMs,
        },
        session.isPlaying ? nowMs : session.updatedAt,
      );
    } else if (
      storeLastPositionMs === 0 &&
      fallbackSyncState &&
      fallbackSyncState.lineIndex === descriptor.lineIndex
    ) {
      const word = words[fallbackSyncState.wordIndex];
      if (word) {
        posMs =
          word.startTimeMs +
          Math.max(0, word.endTimeMs - word.startTimeMs) * fallbackSyncState.wordProgress;
      } else {
        posMs = descriptor.line.startTimeMs;
      }
    }

    useEffect(() => {
      if (!session?.isPlaying) return;
      const nextMs = findNextLineBoundaryMs(
        descriptor.line,
        words,
        posMs,
        displayMode,
      );
      if (nextMs === null) return;
      const speed = session.playbackSpeed > 0 ? session.playbackSpeed : 1;
      const waitMs = Math.max(
        10,
        Math.min(700, Math.round((nextMs - posMs) / speed) + 10),
      );
      const timer = setTimeout(() => setBoundaryTick(t => t + 1), waitMs);
      return () => clearTimeout(timer);
    }, [
      session?.isPlaying,
      session?.playbackSpeed,
      descriptor.line,
      words,
      posMs,
      displayMode,
    ]);

    const revealedCount = useMemo(
      () => getRevealedWordCount(words, posMs, displayMode, false, false),
      [words, posMs, displayMode],
    );
    const visibleWords = useMemo(
      () => words.slice(0, revealedCount),
      [words, revealedCount],
    );

    // Trigger subtle whole-bubble micro-bounce every time a new word/syllable arrives
    const activeTokenStep = useMemo(() => {
      if (displayMode !== 'syllable' || visibleWords.length === 0) {
        return revealedCount;
      }
      const lastWord = visibleWords[visibleWords.length - 1]!;
      const lastSylCount = getRevealedSyllableCount(
        lastWord,
        posMs,
        displayMode,
        false,
        false,
      );
      return revealedCount * 32 + lastSylCount;
    }, [displayMode, visibleWords, revealedCount, posMs]);

    useEffect(() => {
      if (lastRevealedTokenCountRef.current === -1) {
        lastRevealedTokenCountRef.current = activeTokenStep;
        return;
      }
      if (activeTokenStep > lastRevealedTokenCountRef.current) {
        lastRevealedTokenCountRef.current = activeTokenStep;
        onTokenReveal?.();
      } else {
        lastRevealedTokenCountRef.current = activeTokenStep;
      }
    }, [activeTokenStep, onTokenReveal]);

    const phonemeTokens = useMemo(() => {
      if (displayMode !== 'phoneme') return [];
      const out: Array<{key: string; symbol: string; active: boolean; done: boolean}> = [];
      for (let wIdx = 0; wIdx < visibleWords.length; wIdx += 1) {
        const w = visibleWords[wIdx]!;
        if (!w.syllables) continue;
        for (let sIdx = 0; sIdx < w.syllables.length; sIdx += 1) {
          const syl = w.syllables[sIdx]!;
          if (!syl.phonemes) continue;
          for (let pIdx = 0; pIdx < syl.phonemes.length; pIdx += 1) {
            const ph = syl.phonemes[pIdx]!;
            const active = posMs >= ph.startTimeMs && posMs < ph.endTimeMs;
            const done = posMs >= ph.endTimeMs;
            out.push({
              key: ph.id ?? `${wIdx}-${sIdx}-${pIdx}`,
              symbol: ph.ipa || ph.symbol,
              active,
              done,
            });
          }
        }
      }
      return out.slice(-14);
    }, [displayMode, visibleWords, posMs]);

    return (
      <>
        <View style={styles.wordsFlow}>
          {visibleWords.map((word, wIdx) => {
            const isCurrentWord =
              displayMode !== 'line' &&
              ((posMs >= word.startTimeMs && posMs < word.endTimeMs) ||
                (wIdx === revealedCount - 1 && posMs >= word.startTimeMs));

            return (
              <ChatAnimatedWord
                key={word.id ?? `${descriptor.lineIndex}-w-${wIdx}`}
                lineIndex={descriptor.lineIndex}
                word={word}
                wordIndex={wIdx}
                totalWords={visibleWords.length}
                isCurrentWord={isCurrentWord}
                posMs={posMs}
                displayMode={displayMode}
                fontSize={fontSize}
                fontFamily={fontFamily}
                textColor={textColor}
                activeTextColor={activeHighlightColor}
                glowColor={glowColor}
              />
            );
          })}
        </View>

        {phonemeTokens.length > 0 ? (
          <Text style={styles.phonemeRowText}>
            {phonemeTokens.map((ph, idx) => (
              <Text
                key={ph.key}
                style={{
                  color: ph.active
                    ? '#FFFFFF'
                    : ph.done
                    ? 'rgba(255,255,255,0.82)'
                    : 'rgba(255,255,255,0.45)',
                  fontWeight: ph.active ? '800' : '600',
                }}>
                /{ph.symbol}/{idx < phonemeTokens.length - 1 ? ' ' : ''}
              </Text>
            ))}
          </Text>
        ) : null}
      </>
    );
  },
);

/**
 * Memoized Chat row: past bubbles stay frozen without worklet overhead, while the
 * active row runs localized word/syllable streaming.
 */
const ChatBubbleRow: React.FC<{
  descriptor: ChatBubbleDescriptor;
  isActive: boolean;
  isPast: boolean;
  isAgedOut: boolean;
  isPlain: boolean;
  displayMode: LyricsDisplayMode;
  showRomanized: boolean;
  showTranslation: boolean;
  fontSize: number;
  fontFamily?: string;
  compact: boolean;
  isLightTheme: boolean;
  sourceAppLabel: string;
  trackTitleLabel: string;
  artistOrAlbumLabel: string;
  albumOrArtistLabel: string;
  artworkUri?: string | null;
  audioRouteLabel: string;
  syncLevelLabel: string;
  isPlayingTrack: boolean;
  activeTextColor: string;
  glowColor: string;
  sessionStartEpochMs: number;
  fallbackSyncState?: ActiveSyncState;
}> = React.memo(
  ({
    descriptor,
    isActive,
    isPast,
    isAgedOut,
    isPlain,
    displayMode,
    showRomanized,
    showTranslation,
    fontSize,
    fontFamily,
    compact,
    isLightTheme,
    sourceAppLabel,
    trackTitleLabel,
    artistOrAlbumLabel,
    albumOrArtistLabel,
    artworkUri,
    audioRouteLabel,
    syncLevelLabel,
    isPlayingTrack,
    activeTextColor,
    glowColor,
    sessionStartEpochMs,
    fallbackSyncState,
  }) => {
    const gradId = useId().replace(/[^a-zA-Z0-9_]/g, '_');
    const rowEnter = useSharedValue(isPast || isPlain ? 1 : 0);
    const wordBump = useSharedValue(1);
    const bubbleDim = useSharedValue(isAgedOut ? 0.56 : 1);
    const isRightSide = descriptor.side === 'right';

    useEffect(() => {
      if (isPast || isPlain) {
        rowEnter.value = 1;
        return;
      }
      rowEnter.value = withTiming(1, {
        duration: 420,
        easing: Easing.inOut(Easing.quad),
      });
    }, [isPast, isPlain, rowEnter]);

    useEffect(() => {
      bubbleDim.value = withTiming(isAgedOut ? 0.56 : 1, {
        duration: 220,
        easing: Easing.inOut(Easing.quad),
      });
    }, [isAgedOut, bubbleDim]);

    const triggerWordBounce = useCallback(() => {
      wordBump.value = 0;
      wordBump.value = withTiming(1, {
        duration: 250,
        easing: Easing.inOut(Easing.quad),
      });
    }, [wordBump]);

    // Entry cross-tilt -> horizontal damped spring bounce + per-word whole-bubble bounce
    const rowAnimatedStyle = useAnimatedStyle(() => {
      'worklet';
      const tiltDir = isRightSide ? 1 : -1;
      const p = rowEnter.value;
      let entryScale = 1;
      let entryY = 0;
      let entryRotDeg = 0;
      let entryOpacity = 1;
      if (p < 0.995) {
        const damp = Math.exp(-4.1 * p);
        const osc = damp * Math.cos(Math.PI * 2.0 * p);
        entryRotDeg = tiltDir * 3.2 * osc;
        entryScale = 1 - 0.095 * damp * Math.cos(Math.PI * 1.85 * p);
        entryY = 14 * (1 - p) * (1 - p);
        entryOpacity = Math.min(1, p * 2.2);
      }

      const wp = wordBump.value;
      let bumpScale = 1;
      let bumpY = 0;
      let bumpRotDeg = 0;
      if (wp < 0.995) {
        const env = Math.sin(Math.PI * Math.pow(wp, 0.72)) * Math.exp(-2.1 * wp);
        bumpScale = 1 + env * 0.032;
        bumpY = -env * 2.6;
        bumpRotDeg = tiltDir * env * 0.85;
      }

      return {
        opacity: entryOpacity * bubbleDim.value,
        transform: [
          {translateY: entryY + bumpY},
          {rotate: `${(entryRotDeg + bumpRotDeg).toFixed(3)}deg`},
          {scale: entryScale * bumpScale},
        ],
      };
    });

    const isOutgoing = descriptor.kind === 'outgoing';
    const isRichCard = descriptor.kind === 'rich_card';
    const isMusicCard = descriptor.kind === 'music_card';

    const bubbleBg = isRichCard
      ? isRightSide
        ? isLightTheme
          ? '#EFF6FF'
          : '#0B2249'
        : isLightTheme
        ? '#FFFFFF'
        : '#1B1C20'
      : isOutgoing
      ? '#0A84FF'
      : isLightTheme
      ? '#E5E5EA'
      : '#262629';

    const settledTextColor =
      isOutgoing ||
      isMusicCard ||
      (isRichCard && isRightSide && !isLightTheme) ||
      !isLightTheme
        ? '#FFFFFF'
        : '#111827';
    const activeHighlightColor =
      isOutgoing || isMusicCard ? '#FFFFFF' : activeTextColor;
    const secondaryColor =
      isRichCard && isRightSide && !isLightTheme
        ? '#BFDBFE'
        : isLightTheme
        ? '#4B5563'
        : '#9CA3AF';
    const cardBorderColor =
      isRichCard && isRightSide
        ? 'rgba(59, 130, 246, 0.36)'
        : isLightTheme
        ? 'rgba(15, 23, 42, 0.10)'
        : 'rgba(255, 255, 255, 0.09)';

    const spacingBottom =
      isRichCard || isMusicCard
        ? compact
          ? 9
          : 12
        : descriptor.isLastInGroup
        ? compact
          ? 8
          : 11
        : compact
        ? 3
        : 4;

    const separatorNode = descriptor.sessionSeparator ? (
      <View
        testID={`chat-separator-${descriptor.lineIndex}`}
        style={[styles.separatorBlock, compact && styles.separatorBlockCompact]}>
        {descriptor.sessionSeparator.kind === 'new_chat' ? (
          <View style={styles.newChatRuleRow}>
            <View
              style={[
                styles.newChatHairline,
                {
                  backgroundColor: isLightTheme
                    ? 'rgba(0,0,0,0.12)'
                    : 'rgba(255,255,255,0.14)',
                },
              ]}
            />
            <Text
              style={[
                styles.newChatRuleText,
                {color: isLightTheme ? '#6B7280' : '#8E8E93'},
              ]}>
              NEW CHAT
            </Text>
            <View
              style={[
                styles.newChatHairline,
                {
                  backgroundColor: isLightTheme
                    ? 'rgba(0,0,0,0.12)'
                    : 'rgba(255,255,255,0.14)',
                },
              ]}
            />
          </View>
        ) : null}
        <Text
          style={[
            styles.separatorTimeText,
            {color: isLightTheme ? '#6B7280' : '#8E8E93'},
          ]}>
          {formatChatDayTimeStamp(
            sessionStartEpochMs + descriptor.sessionSeparator.offsetMs,
          )}
        </Text>
      </View>
    ) : null;

    const textContent = isActive && !isPlain ? (
      <ChatActiveBubbleBody
        descriptor={descriptor}
        displayMode={displayMode}
        fontSize={isRichCard || isMusicCard ? fontSize + 1 : fontSize}
        fontFamily={fontFamily}
        textColor={settledTextColor}
        activeHighlightColor={activeHighlightColor}
        glowColor={glowColor}
        fallbackSyncState={fallbackSyncState}
        onTokenReveal={triggerWordBounce}
      />
    ) : (
      <ChatSettledBubbleBody
        line={descriptor.line}
        fontSize={isRichCard || isMusicCard ? fontSize + 1 : fontSize}
        fontFamily={fontFamily}
        textColor={settledTextColor}
      />
    );

    if (isRichCard) {
      const bannerH = compact ? 72 : 108;
      const routePath =
        MAP_ROUTE_VARIANTS[descriptor.mapVariant % MAP_ROUTE_VARIANTS.length]!;
      const way = MAP_WAYPOINTS[descriptor.mapVariant % MAP_WAYPOINTS.length]!;
      const pin = MAP_PIN_COORDS[descriptor.mapVariant % MAP_PIN_COORDS.length]!;
      const navFooterVariant = descriptor.mapVariant % 2 === 0 ? 'turn' : 'arrow';

      return (
        <View style={styles.rowWrapper}>
          {separatorNode}
          <Animated.View
            testID={`chat-rich-card-${descriptor.side}-${descriptor.lineIndex}`}
            style={[
              styles.rowWrapper,
              isRightSide ? styles.alignRight : styles.alignLeft,
              {
                marginTop: compact ? 2 : 3,
                marginBottom: spacingBottom,
              },
              rowAnimatedStyle,
            ]}>
            <View
              style={[
                styles.richCard,
                {
                  backgroundColor: bubbleBg,
                  borderColor: cardBorderColor,
                  maxWidth: compact ? '94%' : '76%',
                  width: compact ? '92%' : 362,
                },
              ]}>
              <View style={[styles.richBanner, {height: bannerH}]}>
                {artworkUri ? (
                  <Image
                    testID="chat-rich-card-artwork"
                    source={{uri: artworkUri}}
                    style={[StyleSheet.absoluteFillObject, {opacity: 0.34}]}
                    resizeMode="cover"
                    fadeDuration={0}
                  />
                ) : null}
                <Svg
                  width="100%"
                  height="100%"
                  viewBox="0 0 360 120"
                  preserveAspectRatio="xMidYMid slice"
                  style={StyleSheet.absoluteFillObject}>
                  <Defs>
                    <LinearGradient id={`mapWash-${gradId}`} x1="0" y1="0" x2="1" y2="1">
                      <Stop
                        offset="0%"
                        stopColor={isRightSide ? '#122952' : '#14213D'}
                        stopOpacity={artworkUri ? '0.80' : '1'}
                      />
                      <Stop
                        offset="100%"
                        stopColor={isRightSide ? '#091836' : '#0B1325'}
                        stopOpacity={artworkUri ? '0.90' : '1'}
                      />
                    </LinearGradient>
                    <RadialGradient id={`routeGlow-${gradId}`} cx="56%" cy="46%" r="48%">
                      <Stop offset="0%" stopColor="#3B82F6" stopOpacity="0.34" />
                      <Stop offset="100%" stopColor="#0B1325" stopOpacity="0" />
                    </RadialGradient>
                  </Defs>
                  <Rect width="360" height="120" fill={`url(#mapWash-${gradId})`} />
                  <Circle cx="200" cy="54" r="78" fill={`url(#routeGlow-${gradId})`} />

                  {/* Dark Apple Maps style 3D city blocks & street avenues */}
                  <Polygon points="28,12 88,16 82,42 22,38" fill="rgba(51,65,85,0.42)" />
                  <Polygon points="116,10 182,20 174,48 110,38" fill="rgba(51,65,85,0.36)" />
                  <Polygon points="212,12 276,8 286,36 222,40" fill="rgba(51,65,85,0.40)" />
                  <Polygon points="38,76 106,68 114,104 46,112" fill="rgba(30,41,59,0.55)" />
                  <Polygon points="154,78 214,68 228,108 166,114" fill="rgba(51,65,85,0.38)" />
                  <Polygon points="244,68 326,64 336,108 254,112" fill="rgba(30,41,59,0.52)" />
                  <Line x1="0" y1="30" x2="360" y2="44" stroke="rgba(148,163,184,0.18)" strokeWidth="1.2" />
                  <Line x1="0" y1="74" x2="360" y2="58" stroke="rgba(148,163,184,0.20)" strokeWidth="1.4" />
                  <Line x1="78" y1="0" x2="108" y2="120" stroke="rgba(148,163,184,0.18)" strokeWidth="1.3" />
                  <Line x1="188" y1="0" x2="164" y2="120" stroke="rgba(148,163,184,0.22)" strokeWidth="1.5" />
                  <Line x1="286" y1="0" x2="306" y2="120" stroke="rgba(148,163,184,0.16)" strokeWidth="1.2" />

                  {/* Blue route casing & turn-by-turn path */}
                  <Path
                    d={routePath}
                    stroke={isRightSide ? 'rgba(56,189,248,0.36)' : 'rgba(37,99,235,0.42)'}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                  <Path
                    d={routePath}
                    stroke={isRightSide ? '#38BDF8' : '#1D6BFF'}
                    strokeWidth="5.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />

                  {/* Navigation directional arrow puck directly on the route */}
                  <Circle
                    cx={way.cx}
                    cy={way.cy}
                    r="8.5"
                    fill="#1D6BFF"
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                  />
                  <Path
                    d={`M ${way.cx - 2.6} ${way.cy + 2.4} L ${way.cx + 0.6} ${way.cy - 3.0} L ${way.cx + 3.2} ${way.cy + 2.2} L ${way.cx + 0.4} ${way.cy + 0.9} Z`}
                    fill="#FFFFFF"
                    transform={`rotate(${way.deg} ${way.cx} ${way.cy})`}
                  />

                  {/* Destination coral-red teardrop Map Pin with shadow */}
                  <Ellipse
                    cx={pin.cx}
                    cy={pin.cy + 2}
                    rx="5.5"
                    ry="2.2"
                    fill="rgba(0,0,0,0.45)"
                  />
                  <Path
                    d={`M ${pin.cx} ${pin.cy + 1} C ${pin.cx - 3.5} ${pin.cy - 5} ${pin.cx - 10} ${pin.cy - 10} ${pin.cx - 10} ${pin.cy - 16} C ${pin.cx - 10} ${pin.cy - 21.6} ${pin.cx - 5.5} ${pin.cy - 26} ${pin.cx} ${pin.cy - 26} C ${pin.cx + 5.5} ${pin.cy - 26} ${pin.cx + 10} ${pin.cy - 21.6} ${pin.cx + 10} ${pin.cy - 16} C ${pin.cx + 10} ${pin.cy - 10} ${pin.cx + 3.5} ${pin.cy - 5} ${pin.cx} ${pin.cy + 1} Z`}
                    fill="#FF453A"
                    stroke="#FFFFFF"
                    strokeWidth="1.2"
                  />
                  <Circle cx={pin.cx} cy={pin.cy - 16} r="3.4" fill="#FFFFFF" />
                </Svg>

                <View style={styles.richBannerTopRight}>
                  <Text style={styles.richPillText}>
                    {syncLevelLabel} · {descriptor.timestampLabel}
                  </Text>
                </View>
                <View testID="chat-map-brand-badge" style={styles.richBannerBottomLeft}>
                  <AppleMapsBrandIcon size={12} color="#FFFFFF" />
                  <Text style={styles.richBrandText}>Maps</Text>
                </View>
              </View>

              <View style={[styles.richCardBody, compact && styles.richCardBodyCompact]}>
                {textContent}

                {showTranslation && descriptor.line.translation ? (
                  <Text style={[styles.subCaptionText, {color: secondaryColor}]}>
                    {descriptor.line.translation}
                  </Text>
                ) : null}

                <View style={styles.richFooterRow}>
                  <MapNavigationFooterIcon
                    size={13}
                    variant={navFooterVariant}
                    color={secondaryColor}
                  />
                  <Text
                    style={[styles.richFooterText, {color: secondaryColor}]}
                    numberOfLines={1}>
                    {albumOrArtistLabel} · {sourceAppLabel}
                    {audioRouteLabel ? ` · ${audioRouteLabel}` : ''}
                  </Text>
                </View>
              </View>
            </View>
          </Animated.View>
        </View>
      );
    }

    if (isMusicCard) {
      const palette =
        MUSIC_CARD_PALETTES[
          descriptor.musicPaletteIndex % MUSIC_CARD_PALETTES.length
        ]!;
      const isAppleMusicSource = sourceAppLabel === 'Apple Music';

      return (
        <View style={styles.rowWrapper}>
          {separatorNode}
          <Animated.View
            testID={`chat-music-card-${descriptor.side}-${descriptor.lineIndex}`}
            style={[
              styles.rowWrapper,
              isRightSide ? styles.alignRight : styles.alignLeft,
              {
                marginTop: compact ? 2 : 3,
                marginBottom: spacingBottom,
              },
              rowAnimatedStyle,
            ]}>
            <View
              style={[
                styles.musicCardShell,
                {
                  maxWidth: compact ? '94%' : '76%',
                  width: compact ? '90%' : 352,
                },
              ]}>
              <ChatBubbleTail side={descriptor.side} color={palette.tailColor} />
              <View
                style={[
                  styles.musicCardSurface,
                  {
                    borderBottomRightRadius: isRightSide ? 2 : 18,
                    borderBottomLeftRadius: !isRightSide ? 2 : 18,
                  },
                ]}>
                <Svg
                  width="100%"
                  height="100%"
                  viewBox="0 0 360 220"
                  preserveAspectRatio="none"
                  style={StyleSheet.absoluteFillObject}>
                  <Defs>
                    <LinearGradient
                      id={`musicGrad-${gradId}`}
                      x1="0"
                      y1="0"
                      x2="0.88"
                      y2="1">
                      <Stop offset="0%" stopColor={palette.gradientTop} />
                      <Stop offset="52%" stopColor={palette.gradientMid} />
                      <Stop offset="100%" stopColor={palette.gradientBottom} />
                    </LinearGradient>
                    <RadialGradient
                      id={`musicGlowA-${gradId}`}
                      cx="0.76"
                      cy="0.26"
                      rx="0.64"
                      ry="0.64">
                      <Stop
                        offset="0%"
                        stopColor={palette.glowPrimary}
                        stopOpacity="0.85"
                      />
                      <Stop
                        offset="100%"
                        stopColor={palette.glowPrimary}
                        stopOpacity="0"
                      />
                    </RadialGradient>
                    <RadialGradient
                      id={`musicGlowB-${gradId}`}
                      cx="0.20"
                      cy="0.84"
                      rx="0.66"
                      ry="0.62">
                      <Stop
                        offset="0%"
                        stopColor={palette.glowSecondary}
                        stopOpacity="0.62"
                      />
                      <Stop
                        offset="100%"
                        stopColor={palette.glowSecondary}
                        stopOpacity="0"
                      />
                    </RadialGradient>
                  </Defs>
                  <Rect
                    x="0"
                    y="0"
                    width="360"
                    height="220"
                    fill={`url(#musicGrad-${gradId})`}
                  />
                  <Ellipse
                    cx="274"
                    cy="58"
                    rx="190"
                    ry="140"
                    fill={`url(#musicGlowA-${gradId})`}
                  />
                  <Ellipse
                    cx="78"
                    cy="184"
                    rx="180"
                    ry="130"
                    fill={`url(#musicGlowB-${gradId})`}
                  />
                </Svg>

                <View
                  style={[
                    styles.musicCardLyricsArea,
                    compact && styles.musicCardLyricsAreaCompact,
                  ]}>
                  {textContent}

                  {showTranslation && descriptor.line.translation ? (
                    <Text
                      style={[
                        styles.subCaptionText,
                        {color: 'rgba(255,255,255,0.78)'},
                      ]}>
                      {descriptor.line.translation}
                    </Text>
                  ) : null}

                  <Text
                    testID={`chat-music-card-time-${descriptor.lineIndex}`}
                    style={[
                      styles.musicCardTimestamp,
                      compact && styles.musicCardTimestampCompact,
                    ]}>
                    {descriptor.timestampLabel}
                  </Text>
                </View>

                <View
                  style={[
                    styles.musicCardFooter,
                    compact && styles.musicCardFooterCompact,
                    {
                      backgroundColor: palette.footerBg,
                      borderTopColor: palette.dividerColor,
                    },
                  ]}>
                  <View style={styles.musicCardMetaCol}>
                    <Text
                      style={[
                        styles.musicCardTrackTitle,
                        compact && styles.musicCardTrackTitleCompact,
                      ]}
                      numberOfLines={1}>
                      {trackTitleLabel}
                    </Text>
                    <Text
                      style={[
                        styles.musicCardArtistText,
                        compact && styles.musicCardArtistTextCompact,
                      ]}
                      numberOfLines={1}>
                      {artistOrAlbumLabel}
                    </Text>
                    <View style={styles.musicCardSourceRow}>
                      {isAppleMusicSource ? (
                        <>
                          <AppleMapsBrandIcon
                            size={compact ? 10 : 12}
                            color="rgba(255,255,255,0.72)"
                          />
                          <Text
                            style={[
                              styles.musicCardSourceText,
                              compact && styles.musicCardSourceTextCompact,
                            ]}>
                            Music
                          </Text>
                        </>
                      ) : (
                        <Text
                          style={[
                            styles.musicCardSourceText,
                            compact && styles.musicCardSourceTextCompact,
                          ]}
                          numberOfLines={1}>
                          ♫ {sourceAppLabel}
                        </Text>
                      )}
                    </View>
                  </View>

                  <Pressable
                    testID={`chat-music-card-play-${descriptor.lineIndex}`}
                    onPress={() => {
                      useMusicStore
                        .getState()
                        .sendAction('seekTo', descriptor.line.startTimeMs);
                      if (!isPlayingTrack) {
                        useMusicStore.getState().sendAction('play');
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Play ${trackTitleLabel}`}
                    style={[
                      styles.musicCardPlayBtn,
                      compact && styles.musicCardPlayBtnCompact,
                      {backgroundColor: palette.playButtonBg},
                    ]}>
                    <PlayTriangleIcon
                      size={compact ? 11 : 13}
                      color="#FFFFFF"
                    />
                  </Pressable>
                </View>
              </View>
            </View>

            {isRightSide && isPast ? (
              <Text
                style={[
                  styles.receiptText,
                  {color: isLightTheme ? '#4B5563' : '#9CA3AF'},
                ]}>
                Delivered
              </Text>
            ) : null}
          </Animated.View>
        </View>
      );
    }

    return (
      <View style={styles.rowWrapper}>
        {separatorNode}
        <Animated.View
          testID={`chat-bubble-${descriptor.kind}-${descriptor.lineIndex}`}
          style={[
            styles.rowWrapper,
            isOutgoing ? styles.alignRight : styles.alignLeft,
            {marginBottom: spacingBottom},
            rowAnimatedStyle,
          ]}>
        <View
          style={[
            styles.bubbleContainer,
            {
              backgroundColor: bubbleBg,
              maxWidth: compact ? '86%' : '74%',
              borderBottomRightRadius:
                isOutgoing && descriptor.isLastInGroup ? 2 : 18,
              borderBottomLeftRadius:
                !isOutgoing && descriptor.isLastInGroup ? 2 : 18,
              paddingHorizontal: compact ? 12 : 16,
              paddingVertical: compact ? 8 : 10,
            },
          ]}>
          {descriptor.isLastInGroup ? (
            <ChatBubbleTail side={descriptor.side} color={bubbleBg} />
          ) : null}

          {textContent}

          {showRomanized && descriptor.line.romanized ? (
            <Text
              style={[
                styles.subCaptionText,
                {color: isOutgoing ? 'rgba(255,255,255,0.78)' : secondaryColor},
              ]}>
              {descriptor.line.romanized}
            </Text>
          ) : null}

          {showTranslation && descriptor.line.translation ? (
            <Text
              style={[
                styles.subCaptionText,
                {color: isOutgoing ? 'rgba(255,255,255,0.82)' : secondaryColor},
              ]}>
              {descriptor.line.translation}
            </Text>
          ) : null}
        </View>

        {isOutgoing && descriptor.isLastInGroup && isPast ? (
          <Text style={[styles.receiptText, {color: secondaryColor}]}>
            Delivered · {descriptor.timestampLabel}
          </Text>
        ) : null}
        </Animated.View>
      </View>
    );
  },
);

/**
 * Animated iMessage typing indicator bubble (`• • •`).
 */
const ChatTypingIndicatorBubble: React.FC<{
  side: 'left' | 'right';
  isLightTheme: boolean;
}> = React.memo(({side, isLightTheme}) => {
  const wave = useSharedValue(0);

  useEffect(() => {
    wave.value = 0;
    wave.value = withRepeat(
      withTiming(1, {duration: 1100, easing: Easing.inOut(Easing.quad)}),
      -1,
      true,
    );
  }, [wave]);

  const dot0 = useAnimatedStyle(() => {
    'worklet';
    return {
      opacity: 0.4 + 0.6 * Math.abs(Math.sin(wave.value * Math.PI)),
      transform: [{translateY: -2.2 * Math.sin(wave.value * Math.PI)}],
    };
  });
  const dot1 = useAnimatedStyle(() => {
    'worklet';
    const v = Math.sin((wave.value + 0.25) * Math.PI);
    return {
      opacity: 0.4 + 0.6 * Math.abs(v),
      transform: [{translateY: -2.2 * Math.abs(v)}],
    };
  });
  const dot2 = useAnimatedStyle(() => {
    'worklet';
    const v = Math.sin((wave.value + 0.5) * Math.PI);
    return {
      opacity: 0.4 + 0.6 * Math.abs(v),
      transform: [{translateY: -2.2 * Math.abs(v)}],
    };
  });

  const isOutgoing = side === 'right';
  const bubbleColor = isOutgoing
    ? '#0A84FF'
    : isLightTheme
    ? '#E5E5EA'
    : '#262629';
  const dotColor = isOutgoing || !isLightTheme ? '#D1D5DB' : '#6B7280';

  return (
    <View
      testID="chat-typing-indicator"
      style={[
        styles.rowWrapper,
        isOutgoing ? styles.alignRight : styles.alignLeft,
        {marginBottom: 8},
      ]}>
      <View
        style={[
          styles.typingBubble,
          {
            backgroundColor: bubbleColor,
            borderBottomLeftRadius: isOutgoing ? 18 : 2,
            borderBottomRightRadius: isOutgoing ? 2 : 18,
          },
        ]}>
        <ChatBubbleTail side={side} color={bubbleColor} />
        <Animated.View style={[styles.typingDot, {backgroundColor: dotColor}, dot0]} />
        <Animated.View style={[styles.typingDot, {backgroundColor: dotColor}, dot1]} />
        <Animated.View style={[styles.typingDot, {backgroundColor: dotColor}, dot2]} />
      </View>
    </View>
  );
});

/**
 * Self-contained bottom typing indicator accessory at offset 0 so vocal-gap typing
 * transitions never re-render the FlatList items.
 */
const ChatBottomTypingAccessory: React.FC<{
  activeLine?: LyricLine;
  nextDescriptor?: ChatBubbleDescriptor;
  firstLineStartMs: number;
  visibleCount: number;
  isPlain: boolean;
  isLightTheme: boolean;
  mutedColor: string;
}> = React.memo(
  ({
    activeLine,
    nextDescriptor,
    firstLineStartMs,
    visibleCount,
    isPlain,
    isLightTheme,
    mutedColor,
  }) => {
    const isPlaying = useMusicStore(s => Boolean(s.session?.isPlaying));
    const positionMs = useMusicStore(s => s.session?.positionMs ?? 0);
    const updatedAt = useMusicStore(s => s.session?.updatedAt ?? 0);
    const speed = useMusicStore(s => s.session?.playbackSpeed ?? 1);
    const syncOffsetMs = useSettingsStore(s => s.lyricsSyncOffsetMs);
    const [, setTick] = useState(0);

    const posMs = lyricsPlaybackSynchronizer.computeCurrentPositionMs({
      positionMs,
      isPlaying,
      playbackSpeed: speed,
      updatedAt,
      syncOffsetMs,
    });

    const showGapTyping =
      !isPlain &&
      isPlaying &&
      Boolean(nextDescriptor) &&
      (visibleCount === 0 ||
        (activeLine !== undefined &&
          posMs >= activeLine.endTimeMs + 40 &&
          nextDescriptor!.line.startTimeMs - posMs > 180));

    useEffect(() => {
      if (!isPlaying || isPlain || !activeLine || !nextDescriptor) return;
      const triggerAt = activeLine.endTimeMs + 45;
      if (posMs >= triggerAt) return;
      if (nextDescriptor.line.startTimeMs - activeLine.endTimeMs <= 260) return;
      const waitMs = Math.max(20, Math.round((triggerAt - posMs) / (speed || 1)));
      const t = setTimeout(() => setTick(v => v + 1), waitMs);
      return () => clearTimeout(t);
    }, [isPlaying, isPlain, activeLine, nextDescriptor, posMs, speed]);

    if (showGapTyping && nextDescriptor) {
      return (
        <ChatTypingIndicatorBubble
          side={nextDescriptor.side}
          isLightTheme={isLightTheme}
        />
      );
    }

    if (visibleCount === 0 && !isPlain) {
      return (
        <View style={styles.readyIntroBox}>
          <ChatTypingIndicatorBubble side="left" isLightTheme={isLightTheme} />
          <Text style={[styles.readySubText, {color: mutedColor}]}>
            Waiting for vocal entry ({formatPlaybackMmSs(firstLineStartMs)})
          </Text>
        </View>
      );
    }

    return null;
  },
);

/**
 * DashLock Chat Lyrics Style — Inverted-list messaging feed optimized so ONLY the single
 * active bubble runs intra-line streaming while historical bubbles, Map Cards, and controls
 * remain zero-cost and 100% responsive.
 */
export const ChatLyricsView: React.FC<ChatLyricsViewProps> = React.memo(
  ({
    document,
    syncState: syncStateProp,
    styleSettings,
    displayMode,
    isLoading,
    error,
    compact = false,
  }) => {
    const theme = useTheme();
    const insets = useSafeInsets();
    const isLightTheme = theme.mode === 'light';

    // Select strictly coarse scalar session fields so 10Hz ticks NEVER re-render FlatList
    const sessionPackage = useMusicStore(s => s.session?.packageName);
    const sessionTitle = useMusicStore(s => s.session?.title);
    const sessionArtist = useMusicStore(s => s.session?.artist);
    const sessionAlbum = useMusicStore(s => s.session?.album);
    const sessionArtworkUri = useMusicStore(s => s.session?.artworkUri);
    const sessionIsPlaying = useMusicStore(s => Boolean(s.session?.isPlaying));
    const sessionPosMs = useMusicStore(s => s.session?.positionMs ?? 0);
    const sessionUpdatedAt = useMusicStore(s => s.session?.updatedAt ?? 0);
    const sessionSpeed = useMusicStore(s => s.session?.playbackSpeed ?? 1);

    const storeLineIndex = useLyricsStore(s => s.syncState.lineIndex);
    const lyricsSyncOffsetMs = useSettingsStore(s => s.lyricsSyncOffsetMs);
    const customFonts = useSettingsStore(s => s.customFonts);
    const audioDeviceName = useSystemStore(s => s.audioOutput.deviceName);
    const audioCodec = useSystemStore(s => s.audioOutput.bluetoothCodec);
    const effectsType = useSettingsStore(s => s.visualEffects.effectType);

    const flatListRef = useRef<FlatList<ChatBubbleDescriptor>>(null);
    const [showScrollToBottom, setShowScrollToBottom] = useState(false);
    const [, setLineAdvanceTick] = useState(0);
    const sessionStartEpochMs = useMemo(() => Date.now(), [document]);
    const dayTimeHeader = useMemo(
      () => formatChatDayTimeStamp(sessionStartEpochMs),
      [sessionStartEpochMs],
    );

    const resolved = useMemo(
      () => resolveLyricsHierarchyForDisplay(document, displayMode),
      [document, displayMode],
    );
    const activeDoc = resolved.resolvedDoc;
    const isPlain = activeDoc?.syncLevel === 'plain';

    // Also compute exact lineIndex directly so line transitions trigger right at nextLine.startTimeMs
    const computedLineIdx = useMemo(() => {
      if (!activeDoc) return -1;
      if (syncStateProp && !sessionPackage && storeLineIndex < 0) {
        return syncStateProp.lineIndex;
      }
      if (!sessionIsPlaying) {
        return syncStateProp?.lineIndex ?? storeLineIndex;
      }
      const pos = lyricsPlaybackSynchronizer.computeCurrentPositionMs({
        positionMs: sessionPosMs,
        isPlaying: true,
        playbackSpeed: sessionSpeed,
        updatedAt: sessionUpdatedAt,
        syncOffsetMs: lyricsSyncOffsetMs,
      });
      return computeSyncState(activeDoc, pos).lineIndex;
    }, [
      activeDoc,
      syncStateProp,
      sessionPackage,
      storeLineIndex,
      sessionIsPlaying,
      sessionPosMs,
      sessionSpeed,
      sessionUpdatedAt,
      lyricsSyncOffsetMs,
    ]);

    const effectiveLineIdx =
      syncStateProp && syncStateProp.lineIndex >= 0 && !sessionPackage && storeLineIndex < 0
        ? syncStateProp.lineIndex
        : Math.max(storeLineIndex, computedLineIdx);

    const conversation = useMemo(
      () => (activeDoc ? buildChatConversation(activeDoc) : []),
      [activeDoc],
    );

    // Schedule wake strictly at next LINE startTimeMs while playing
    useEffect(() => {
      if (!sessionIsPlaying || !activeDoc || isPlain) return;
      const nextIdx = effectiveLineIdx + 1;
      if (nextIdx >= activeDoc.lines.length) return;
      const nextLine = activeDoc.lines[nextIdx];
      if (!nextLine) return;
      const nowPos = lyricsPlaybackSynchronizer.computeCurrentPositionMs({
        positionMs: sessionPosMs,
        isPlaying: true,
        playbackSpeed: sessionSpeed,
        updatedAt: sessionUpdatedAt,
        syncOffsetMs: lyricsSyncOffsetMs,
      });
      if (nextLine.startTimeMs <= nowPos) return;
      const waitMs = Math.max(
        16,
        Math.round((nextLine.startTimeMs - nowPos) / (sessionSpeed || 1)) + 8,
      );
      const t = setTimeout(() => setLineAdvanceTick(v => v + 1), waitMs);
      return () => clearTimeout(t);
    }, [
      sessionIsPlaying,
      activeDoc,
      isPlain,
      effectiveLineIdx,
      sessionPosMs,
      sessionSpeed,
      sessionUpdatedAt,
      lyricsSyncOffsetMs,
    ]);

    // Reset scroll position to bottom (offset 0 in inverted FlatList) whenever track changes
    useEffect(() => {
      setShowScrollToBottom(false);
      flatListRef.current?.scrollToOffset({offset: 0, animated: false});
    }, [document]);

    const handleScroll = useCallback(
      (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        const offsetY = e.nativeEvent.contentOffset.y;
        const scrolledUp = offsetY > SCROLL_AWAY_OFFSET_PX;
        setShowScrollToBottom(prev => (prev === scrolledUp ? prev : scrolledUp));
      },
      [],
    );

    const handleScrollToBottomPress = useCallback(() => {
      setShowScrollToBottom(false);
      flatListRef.current?.scrollToOffset({offset: 0, animated: true});
    }, []);

    const visibleCount = isPlain
      ? conversation.length
      : effectiveLineIdx >= 0
      ? Math.min(conversation.length, effectiveLineIdx + 1)
      : 0;
    const windowStart = isPlain
      ? 0
      : Math.max(0, visibleCount - MAX_RENDERED_HISTORY_BUBBLES);

    // Memoize data array so intra-line word/syllable updates keep identical array identity
    const invertedBubbles = useMemo(
      () => conversation.slice(windowStart, visibleCount).reverse(),
      [conversation, windowStart, visibleCount],
    );

    const resolvedColors = useMemo(
      () =>
        resolveLyricsColorsForMode(
          styleSettings,
          displayMode,
          isLightTheme,
          true,
          effectsType === 'solid_color'
            ? {enabled: true, textColor: theme.textPrimary}
            : undefined,
        ),
      [styleSettings, displayMode, isLightTheme, effectsType, theme.textPrimary],
    );

    const fontSize = compact
      ? Math.max(15, Math.min(20, styleSettings.fontSize - 8))
      : Math.max(18, Math.min(25, styleSettings.fontSize - 4));

    const sourceAppLabel = formatMusicSourceLabel(
      sessionPackage,
      activeDoc?.provider,
    );
    const trackTitleLabel =
      sessionTitle?.trim() || activeDoc?.title?.trim() || 'Unknown Song';
    const artistOrAlbumLabel =
      sessionArtist?.trim() ||
      activeDoc?.artist?.trim() ||
      sessionAlbum?.trim() ||
      activeDoc?.album?.trim() ||
      'Unknown Artist';
    const albumOrArtistLabel =
      sessionAlbum ||
      activeDoc?.album ||
      sessionArtist ||
      activeDoc?.artist ||
      'Unknown Track';
    const audioRouteLabel = audioCodec
      ? `${audioDeviceName} · ${audioCodec}`
      : audioDeviceName || '';
    const syncLevelLabel = displayMode.toUpperCase();
    const providerLabel = activeDoc?.provider
      ? activeDoc.provider.toUpperCase()
      : 'LYRQ';

    const docLanguage = activeDoc?.language;

    const renderBubbleItem = useCallback(
      ({item: desc}: ListRenderItemInfo<ChatBubbleDescriptor>) => {
        const isActive = !isPlain && desc.lineIndex === effectiveLineIdx;
        const isPast = isPlain || desc.lineIndex < effectiveLineIdx;
        const isAgedOut =
          !isPlain &&
          effectiveLineIdx >= 0 &&
          desc.lineIndex <= effectiveLineIdx - 4;
        const bubbleFontFamily = resolveLyricsFontFamily(
          styleSettings.fontFamily,
          desc.line.text,
          docLanguage,
          customFonts,
        );

        return (
          <ChatBubbleRow
            descriptor={desc}
            isActive={isActive}
            isPast={isPast}
            isAgedOut={isAgedOut}
            isPlain={isPlain}
            displayMode={displayMode}
            showRomanized={styleSettings.showRomanized}
            showTranslation={styleSettings.showTranslation}
            fontSize={fontSize}
            fontFamily={bubbleFontFamily}
            compact={compact}
            isLightTheme={isLightTheme}
            sourceAppLabel={sourceAppLabel}
            trackTitleLabel={trackTitleLabel}
            artistOrAlbumLabel={artistOrAlbumLabel}
            albumOrArtistLabel={albumOrArtistLabel}
            artworkUri={sessionArtworkUri}
            audioRouteLabel={audioCodec || audioDeviceName || ''}
            syncLevelLabel={`${syncLevelLabel} SYNC`}
            isPlayingTrack={sessionIsPlaying}
            activeTextColor={resolvedColors.activeColor}
            glowColor={resolvedColors.glowColor}
            sessionStartEpochMs={sessionStartEpochMs}
            fallbackSyncState={isActive ? syncStateProp : undefined}
          />
        );
      },
      [
        isPlain,
        effectiveLineIdx,
        styleSettings.fontFamily,
        styleSettings.showRomanized,
        styleSettings.showTranslation,
        docLanguage,
        customFonts,
        displayMode,
        fontSize,
        compact,
        isLightTheme,
        sourceAppLabel,
        trackTitleLabel,
        artistOrAlbumLabel,
        albumOrArtistLabel,
        sessionArtworkUri,
        audioCodec,
        audioDeviceName,
        syncLevelLabel,
        sessionIsPlaying,
        resolvedColors.activeColor,
        resolvedColors.glowColor,
        sessionStartEpochMs,
        syncStateProp,
      ],
    );

    const keyExtractor = useCallback(
      (item: ChatBubbleDescriptor) =>
        `${item.line.id ?? item.lineIndex}-${item.line.startTimeMs}`,
      [],
    );

    const contentContainerStyle = useMemo(
      () => [
        styles.scrollContent,
        {
          paddingTop: compact ? 10 : Math.max(16, insets.bottom + 10),
          paddingBottom: compact ? 14 : Math.max(70, insets.top + 54),
          paddingLeft: compact ? 12 : Math.max(20, insets.left + 12),
          paddingRight: compact ? 12 : Math.max(20, insets.right + 12),
        },
      ],
      [compact, insets.bottom, insets.top, insets.left, insets.right],
    );

    if (isLoading) {
      return (
        <View style={styles.centerBox}>
          <Text style={[styles.statusText, {color: theme.accent}]}>
            Searching lyrics providers…
          </Text>
        </View>
      );
    }

    if (!activeDoc || activeDoc.lines.length === 0) {
      return (
        <View style={styles.centerBox}>
          <Text style={[styles.statusText, {color: theme.textSecondary}]}>
            {error || 'Detecting song… Play music to view Chat lyrics'}
          </Text>
        </View>
      );
    }

    const activeLine =
      effectiveLineIdx >= 0 ? activeDoc.lines[effectiveLineIdx] : undefined;
    const nextDescriptor =
      visibleCount < conversation.length ? conversation[visibleCount] : undefined;

    // The shared background layer is always mounted. Only the explicit None option should make
    // this canvas supply its own black surface; all cinematic modes stay behind chat content.
    const hasExternalBgEffect = effectsType !== 'none';
    const canvasBg = isLightTheme
      ? '#F2F2F7'
      : hasExternalBgEffect
      ? 'transparent'
      : '#000000';
    const fadeMaskColor = isLightTheme ? '#F2F2F7' : '#000000';

    const bottomAccessory = (
      <ChatBottomTypingAccessory
        activeLine={activeLine}
        nextDescriptor={nextDescriptor}
        firstLineStartMs={activeDoc.lines[0]?.startTimeMs ?? 0}
        visibleCount={visibleCount}
        isPlain={isPlain}
        isLightTheme={isLightTheme}
        mutedColor={theme.textMuted}
      />
    );

    const topConversationHeader = (
      <View style={[styles.chatHeaderBlock, compact && styles.chatHeaderCompact]}>
        <Text
          style={[
            styles.dayStampText,
            {color: isLightTheme ? '#6B7280' : '#8E8E93'},
          ]}>
          {dayTimeHeader} · {sourceAppLabel}
        </Text>
        {!compact ? (
          <View
            testID="chat-session-detail-pill"
            style={[
              styles.contactPill,
              {
                backgroundColor: isLightTheme
                  ? 'rgba(0,0,0,0.06)'
                  : 'rgba(255,255,255,0.07)',
                borderColor: isLightTheme
                  ? 'rgba(0,0,0,0.08)'
                  : 'rgba(255,255,255,0.08)',
              },
            ]}>
            {sessionArtworkUri ? (
              <Image
                source={{uri: sessionArtworkUri}}
                style={styles.contactAvatar}
              />
            ) : (
              <View style={styles.contactAvatarFallback}>
                <Text style={styles.contactAvatarGlyph}>♫</Text>
              </View>
            )}
            <View style={styles.contactMetaCol}>
              <Text
                style={[
                  styles.contactTitle,
                  {color: isLightTheme ? '#111827' : '#F9FAFB'},
                ]}
                numberOfLines={1}>
                {sessionTitle || activeDoc.title} — {sessionArtist || activeDoc.artist}
              </Text>
              <Text
                style={[
                  styles.contactSub,
                  {color: isLightTheme ? '#4B5563' : '#9CA3AF'},
                ]}
                numberOfLines={1}>
                {syncLevelLabel} SYNC · {providerLabel}
                {audioRouteLabel ? ` · ${audioRouteLabel}` : ''}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    );

    return (
      <View
        testID="chat-lyrics-view"
        style={[styles.container, {backgroundColor: canvasBg}]}>
        <FlatList
          ref={flatListRef}
          inverted
          data={invertedBubbles}
          keyExtractor={keyExtractor}
          renderItem={renderBubbleItem}
          ListHeaderComponent={bottomAccessory}
          ListFooterComponent={topConversationHeader}
          initialNumToRender={12}
          maxToRenderPerBatch={6}
          windowSize={5}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={48}
          onScroll={handleScroll}
          showsVerticalScrollIndicator={false}
          style={styles.scroll}
          contentContainerStyle={contentContainerStyle}
        />

        {showScrollToBottom ? (
          <View pointerEvents="box-none" style={styles.jumpPillOverlay}>
            <Pressable
              testID="chat-jump-to-live"
              accessibilityRole="button"
              accessibilityLabel="Scroll to bottom"
              onPress={handleScrollToBottomPress}
              style={[
                styles.jumpPillBtn,
                {
                  backgroundColor: isLightTheme
                    ? 'rgba(255,255,255,0.95)'
                    : 'rgba(28, 28, 32, 0.95)',
                  borderColor: isLightTheme
                    ? 'rgba(10,132,255,0.35)'
                    : 'rgba(10,132,255,0.55)',
                },
              ]}>
              <Text style={styles.jumpPillText}>↓ Scroll to bottom</Text>
            </Pressable>
          </View>
        ) : null}

        <ChatTopFadeMask
          height={compact ? 22 : 64}
          fadeMaskColor={fadeMaskColor}
          hasExternalBgEffect={hasExternalBgEffect}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
  },
  chatHeaderBlock: {
    alignItems: 'center',
    marginBottom: 12,
    gap: 6,
  },
  chatHeaderCompact: {
    marginBottom: 6,
    gap: 4,
  },
  dayStampText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  contactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '88%',
  },
  contactAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  contactAvatarFallback: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactAvatarGlyph: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  contactMetaCol: {
    flexShrink: 1,
  },
  contactTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  contactSub: {
    fontSize: 10,
    fontWeight: '600',
  },
  rowWrapper: {
    width: '100%',
  },
  alignLeft: {
    alignItems: 'flex-start',
  },
  alignRight: {
    alignItems: 'flex-end',
  },
  bubbleContainer: {
    borderRadius: 18,
    position: 'relative',
  },
  tailContainer: {
    position: 'absolute',
    bottom: 0,
    width: 10,
    height: 18,
  },
  tailRight: {
    right: -9,
  },
  tailLeft: {
    left: -9,
  },
  wordsFlow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    rowGap: 2,
  },
  wordInlineWrapper: {
    flexDirection: 'row',
    alignItems: 'baseline',
    maxWidth: '100%',
  },
  syllableWordCluster: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'nowrap',
    maxWidth: '100%',
  },
  syllableInlineItem: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  wordText: {
    letterSpacing: -0.2,
  },
  phonemeRowText: {
    marginTop: 4,
    fontSize: 11,
    letterSpacing: 0.4,
  },
  subCaptionText: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '500',
  },
  receiptText: {
    marginTop: 3,
    marginRight: 4,
    fontSize: 10,
    fontWeight: '600',
  },
  richCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  richBanner: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#0A1A3A',
  },
  richBannerTopRight: {
    position: 'absolute',
    top: 8,
    right: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.52)',
  },
  richPillText: {
    color: '#E5E7EB',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  richBannerBottomLeft: {
    position: 'absolute',
    bottom: 7,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  richBrandText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.2,
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowRadius: 3,
  },
  separatorBlock: {
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 10,
    gap: 4,
  },
  separatorBlockCompact: {
    marginTop: 4,
    marginBottom: 7,
    gap: 3,
  },
  newChatRuleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '72%',
  },
  newChatHairline: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  newChatRuleText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  separatorTimeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  richCardBody: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 5,
  },
  richCardBodyCompact: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 4,
  },
  richFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 1,
  },
  richFooterText: {
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  musicCardShell: {
    position: 'relative',
  },
  musicCardSurface: {
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  musicCardLyricsArea: {
    paddingHorizontal: 18,
    paddingTop: 15,
    paddingBottom: 10,
  },
  musicCardLyricsAreaCompact: {
    paddingHorizontal: 13,
    paddingTop: 11,
    paddingBottom: 7,
  },
  musicCardTimestamp: {
    alignSelf: 'flex-end',
    marginTop: 4,
    color: 'rgba(255,255,255,0.56)',
    fontSize: 12,
    fontWeight: '500',
  },
  musicCardTimestampCompact: {
    fontSize: 10.5,
    marginTop: 2,
  },
  musicCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  musicCardFooterCompact: {
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  musicCardMetaCol: {
    flex: 1,
    paddingRight: 10,
    gap: 1.5,
  },
  musicCardTrackTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  musicCardTrackTitleCompact: {
    fontSize: 12.5,
  },
  musicCardArtistText: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 12.5,
    fontWeight: '500',
  },
  musicCardArtistTextCompact: {
    fontSize: 11,
  },
  musicCardSourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  musicCardSourceText: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  musicCardSourceTextCompact: {
    fontSize: 10.5,
  },
  musicCardPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  musicCardPlayBtnCompact: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 18,
    position: 'relative',
  },
  typingDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  readyIntroBox: {
    alignItems: 'flex-start',
    gap: 6,
  },
  readySubText: {
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 4,
  },
  jumpPillOverlay: {
    position: 'absolute',
    bottom: 14,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 8,
  },
  jumpPillBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  jumpPillText: {
    color: '#0A84FF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  topFadeMask: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 5,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 8,
  },
  statusText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
});
