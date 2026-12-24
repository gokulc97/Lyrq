import {isInterlude, inVocalGap, showInterlude} from '../synchronization/interlude';
import {WavingDots} from './WavingDots';
import React, {useEffect, useMemo, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useTheme} from '@/core/theme/ThemeContext';
import {LyricsStyleSettings} from '@/core/types';
import {ActiveSyncState, LyricLine, LyricsDocument, LyricWord} from '../models/lyrics';
import {resolveLyricsColorsForMode} from '../synchronization/lyricsColorResolver';
import {resolveLyricsFontFamily} from '../synchronization/lyricsFontResolver';
import {resolveLyricsHierarchyForDisplay} from '../synchronization/lyricsHierarchyResolver';
import {lyricsPlaybackSynchronizer} from '../synchronization/lyricsPlaybackSynchronizer';
import {computeSyncState} from '../synchronization/syncEngine';
import {isNativeKaraokeViewAvailable, KaraokeLineText} from './KaraokeLineText';

interface ActiveWordSpotlightViewProps {
  document: LyricsDocument | null;
  syncState: ActiveSyncState;
  styleSettings: LyricsStyleSettings;
  isLoading?: boolean;
  error?: string | null;
  compact?: boolean;
}

interface WordSlotEntry {
  key: string;
  line: LyricLine;
  word: LyricWord;
  stage: 'active' | 'exiting';
  expiresAt: number;
  exitMs: number;
}

const EXIT_ANIMATION_MS = 160;

interface FocusWordSlotProps {
  entry: WordSlotEntry;
  fontSize: number;
  fontFamily?: string;
  lineSpacing: number;
  activeColor: string;
  completedColor: string;
  upcomingColor: string;
  glowColor: string;
  basePositionMs: number;
  baseUpdatedAtMs: number;
  isPlaying: boolean;
  playbackSpeed: number;
  fallbackPositionMs: number;
}

const FocusWordSlot: React.FC<FocusWordSlotProps> = ({
  entry,
  fontSize,
  fontFamily,
  lineSpacing,
  activeColor,
  completedColor,
  upcomingColor,
  glowColor,
  basePositionMs,
  baseUpdatedAtMs,
  isPlaying,
  playbackSpeed,
  fallbackPositionMs,
}) => {
  // Keep the glyph layout fixed. The two centered layers can overlap briefly
  // without the new word inheriting a half-completed transform from the old one.
  const enter = useSharedValue(0);
  const release = useSharedValue(0);
  const wordMs = (entry.word.endTimeMs - entry.word.startTimeMs) / Math.max(0.1, playbackSpeed);
  const enterMs = Math.min(300, Math.max(85, Math.round(wordMs * 0.68)));

  useEffect(() => {
    if (entry.stage === 'active') {
      release.value = 0;
      enter.value = withTiming(1, {duration: enterMs, easing: Easing.linear});
    } else {
      release.value = withTiming(1, {duration: entry.exitMs, easing: Easing.linear});
    }
  }, [entry.stage, entry.exitMs, enterMs, enter, release]);

  const animatedStyle = useAnimatedStyle(() => {
    const t = enter.value - 1;
    // A single gentle overshoot settles with zero velocity at full size.
    const pop = 1 + 0.43 * t * t * (2.9 * t + 1.9);
    const fade = Math.min(1, enter.value * 2.35);
    const out = release.value;
    const shrink = out * out * (3 - 2 * out);
    return {
      opacity: fade * fade * (3 - 2 * fade) * (1 - out) * (1 - out),
      transform: [{scale: pop * (1 - 0.46 * shrink)}],
    };
  });

  const singleWordLine = useMemo<LyricLine>(
    () => ({
      index: entry.line.index,
      text: entry.word.text,
      startTimeMs: entry.word.startTimeMs,
      endTimeMs: entry.word.endTimeMs,
      words: [entry.word],
    }),
    [entry.line.index, entry.word],
  );

  const isExiting = entry.stage === 'exiting';

  return (
    <Animated.View
      testID={
        isExiting ? 'exiting-word-spotlight-slot' : 'active-word-spotlight-slot'
      }
      pointerEvents="none"
      style={[styles.wordSlot, animatedStyle]}>
      <KaraokeLineText
        line={singleWordLine}
        granularity="syllable"
        fixedLayout={isNativeKaraokeViewAvailable()}
        syntheticBold={/[\u0B80-\u0BFF]/u.test(entry.word.text)}
        isActive={true}
        isPast={false}
        fontSize={fontSize}
        fontFamily={fontFamily}
        lineSpacing={lineSpacing}
        textAlign="center"
        enableGlow={false}
        activeColorOverride={activeColor}
        completedColorOverride={completedColor}
        upcomingColorOverride={upcomingColor}
        glowColorOverride="transparent"
        basePositionMs={isExiting ? entry.word.endTimeMs : basePositionMs}
        baseUpdatedAtMs={isExiting ? 0 : baseUpdatedAtMs}
        isPlaying={isExiting ? false : isPlaying}
        playbackSpeed={playbackSpeed}
        fallbackPositionMs={isExiting ? entry.word.endTimeMs : fallbackPositionMs}
      />
    </Animated.View>
  );
};

function findNextBoundaryMs(doc: LyricsDocument, posMs: number, sync: ActiveSyncState): number | null {
  if (sync.lineIndex < 0) {
    return doc.lines[0]?.startTimeMs ?? null;
  }
  const activeLine = doc.lines[sync.lineIndex];
  if (!activeLine) return null;

  const words = activeLine.words ?? [];
  if (sync.wordIndex >= 0 && sync.wordIndex < words.length) {
    const activeWord = words[sync.wordIndex]!;
    if (activeWord.endTimeMs > posMs) return activeWord.endTimeMs;
    const nextWord = words[sync.wordIndex + 1];
    if (nextWord && nextWord.startTimeMs > posMs) return nextWord.startTimeMs;
  }

  // Before first word of line or after last word of line
  for (const w of words) {
    if (w.startTimeMs > posMs) return w.startTimeMs;
  }

  const nextLine = doc.lines[sync.lineIndex + 1];
  return nextLine && nextLine.startTimeMs > posMs ? nextLine.startTimeMs : null;
}

/**
 * Isolated single-word presentation mode:
 * Displays ONLY the active word (hiding all previous/after words and lines),
 * highlighting it syllable-by-syllable with smooth scale-up & scale-down word transitions.
 */
export const ActiveWordSpotlightView: React.FC<ActiveWordSpotlightViewProps> = ({
  document,
  syncState,
  styleSettings,
  isLoading,
  error,
  compact = false,
}) => {
  const theme = useTheme();
  const isLightTheme = theme.mode === 'light';
  const session = useMusicStore(s => s.session);
  const lyricsSyncOffsetMs = useSettingsStore(s => s.lyricsSyncOffsetMs);
  const customFonts = useSettingsStore(s => s.customFonts);
  const visualEffectType = useSettingsStore(s => s.visualEffects.effectType);
  const storeLastPositionMs = useLyricsStore(s => session ? 0 : s.lastPositionMs);

  const [boundaryTick, setBoundaryTick] = useState(0);
  const [slots, setSlots] = useState<WordSlotEntry[]>([]);

  const resolved = useMemo(
    () => resolveLyricsHierarchyForDisplay(document, 'syllable'),
    [document],
  );
  const syllableDoc = resolved.resolvedDoc;

  const nowMs = session?.isPlaying ? Date.now() : 0;
  void boundaryTick;

  let effectivePosMs = storeLastPositionMs;
  if (session) {
    effectivePosMs = lyricsPlaybackSynchronizer.computeCurrentPositionMs(
      {
        positionMs: session.positionMs,
        isPlaying: session.isPlaying,
        playbackSpeed: session.playbackSpeed,
        updatedAt: session.updatedAt,
        syncOffsetMs: lyricsSyncOffsetMs,
      },
      session.isPlaying ? nowMs : session.updatedAt,
    );
  }

  let focusSync = syncState;
  if (syllableDoc && (session || storeLastPositionMs > 0 || syncState.wordIndex < 0)) {
    focusSync = computeSyncState(syllableDoc, effectivePosMs);
  } else if (
    syllableDoc &&
    !session &&
    storeLastPositionMs === 0 &&
    syncState.lineIndex >= 0 &&
    syncState.wordIndex >= 0
  ) {
    const line = syllableDoc.lines[syncState.lineIndex];
    const word = line?.words?.[syncState.wordIndex];
    if (word) {
      effectivePosMs =
        word.startTimeMs +
        Math.max(0, word.endTimeMs - word.startTimeMs) * syncState.wordProgress;
    }
  }

  const activeLine =
    syllableDoc && focusSync.lineIndex >= 0 ? syllableDoc.lines[focusSync.lineIndex] : undefined;
  // The sync engine uses words.length after line end. Hold the last word
  // through a short breath, then yield to the wave for an actual interlude.
  const words = activeLine?.words;
  const index = Math.min(focusSync.wordIndex, (words?.length ?? 0) - 1);
  const current = words?.[index];
  const nextStart = words?.[index + 1]?.startTimeMs ??
    syllableDoc?.lines[focusSync.lineIndex + 1]?.startTimeMs;
  const gap = showInterlude(syllableDoc, focusSync.lineIndex, effectivePosMs) ||
    (current && (isInterlude(current) || inVocalGap(current.endTimeMs, nextStart, effectivePosMs)));
  const activeWord = gap ? undefined : current;
  const speed = session?.playbackSpeed || 1;
  const exitMs = activeWord
    ? Math.max(58, Math.min(EXIT_ANIMATION_MS,
        Math.round((activeWord.endTimeMs - activeWord.startTimeMs) * 0.39 / speed)))
    : EXIT_ANIMATION_MS;

  const activeKey =
    activeLine && activeWord
      ? `${focusSync.lineIndex}:${index}:${activeWord.id ?? activeWord.text}`
      : null;

  // Reset slot stack whenever the track changes
  useEffect(() => {
    setSlots([]);
  }, [document]);

  // Synchronize word-by-word incoming (scale up) & outgoing (scale down) transitions
  useEffect(() => {
    const now = Date.now();
    setSlots(prev => {
      const currentActive = prev.find(s => s.stage === 'active');
      if (currentActive?.key === activeKey) {
        return prev;
      }

      const exitingPrev = prev
        .filter(s => s.expiresAt > now && s.key !== activeKey)
        .map(s =>
          s.stage === 'active'
            ? {...s, stage: 'exiting' as const, exitMs, expiresAt: now + exitMs}
            : s,
        )
        .slice(-1);

      if (!activeKey || !activeLine || !activeWord) {
        return exitingPrev;
      }

      return [
        ...exitingPrev,
        {
          key: activeKey,
          line: activeLine,
          word: activeWord,
          stage: 'active',
          expiresAt: Number.POSITIVE_INFINITY,
          exitMs,
        },
      ];
    });
  }, [activeKey, activeLine, activeWord, exitMs, document]);

  // Prune completed exiting words after their scale-down transition completes
  const earliestExitingExpiry = slots
    .filter(s => s.stage === 'exiting')
    .reduce<number | null>(
      (minExp, s) => (minExp === null ? s.expiresAt : Math.min(minExp, s.expiresAt)),
      null,
    );
  useEffect(() => {
    if (earliestExitingExpiry === null) return;
    const waitMs = Math.max(16, earliestExitingExpiry - Date.now() + 8);
    const timer = setTimeout(() => {
      const now = Date.now();
      setSlots(prev => prev.filter(s => s.stage === 'active' || s.expiresAt > now));
    }, waitMs);
    return () => clearTimeout(timer);
  }, [earliestExitingExpiry]);

  // Schedule exact wakeups at word boundaries while audio is actively playing
  useEffect(() => {
    if (!session?.isPlaying || !syllableDoc || syllableDoc.syncLevel === 'plain') {
      return;
    }
    let nextMs = findNextBoundaryMs(syllableDoc, effectivePosMs, focusSync);
    if (current && !gap) {
      const waveAt = current.endTimeMs + (nextStart === undefined ? 180 : 120);
      if (waveAt > effectivePosMs && inVocalGap(current.endTimeMs, nextStart, waveAt)) {
        nextMs = Math.min(nextMs ?? Infinity, waveAt);
      }
    }
    if (nextMs === null) return;
    const speed = session.playbackSpeed > 0 ? session.playbackSpeed : 1;
    const waitMs = Math.max(16, Math.min(1200, Math.round((nextMs - effectivePosMs) / speed) + 4));
    const timer = setTimeout(() => setBoundaryTick(t => t + 1), waitMs);
    return () => clearTimeout(timer);
  }, [session?.isPlaying, session?.playbackSpeed, syllableDoc, effectivePosMs, focusSync, current, gap, nextStart]);

  if (isLoading) {
    return (
      <View style={styles.centerBox}>
        <Text style={[styles.statusText, {color: theme.accent}]}>
          Searching lyrics providers…
        </Text>
      </View>
    );
  }

  if (!syllableDoc || syllableDoc.lines.length === 0) {
    return (
      <View style={styles.centerBox}>
        <Text style={[styles.statusText, {color: theme.textSecondary}]}>
          {error || 'Detecting song… Play music to view synchronized lyrics'}
        </Text>
      </View>
    );
  }

  if (syllableDoc.syncLevel === 'plain') {
    return (
      <View style={styles.centerBox}>
        <Text style={[styles.statusText, {color: theme.warning}]}>
          Synchronized timing unavailable for word focus
        </Text>
        <Text style={[styles.subStatusText, {color: theme.textMuted}]}>
          Switch to APPLE or MINIMAL presentation to read plain lyrics.
        </Text>
      </View>
    );
  }

  const focusFontSize = compact
    ? Math.min(34, Math.max(24, Math.round(styleSettings.fontSize * 1.25)))
    : Math.min(54, Math.max(38, Math.round(styleSettings.fontSize * 1.75)));

  const resolvedColors = resolveLyricsColorsForMode(
    styleSettings,
    'syllable',
    isLightTheme,
    true,
    visualEffectType === 'solid_color' ? {enabled: true, textColor: theme.textPrimary} : undefined,
  );

  const basePositionMs = session
    ? Math.max(0, session.positionMs + lyricsSyncOffsetMs)
    : storeLastPositionMs;
  const baseUpdatedAtMs = session?.updatedAt ?? 0;
  const isPlaying = Boolean(session?.isPlaying);
  const playbackSpeed = session?.playbackSpeed || 1;

  return (
    <View testID="active-word-spotlight-container" style={styles.spotlightStage}>
      {slots.length === 0 ? (
        <WavingDots playing={isPlaying} color={resolvedColors.activeColor} />
      ) : (
        slots.map(entry => {
          const slotFontFamily = resolveLyricsFontFamily(
            styleSettings.fontFamily,
            entry.word.text,
            syllableDoc.language,
            customFonts,
          );
          return (
            <FocusWordSlot
              key={entry.key}
              entry={entry}
              fontSize={focusFontSize}
              fontFamily={slotFontFamily}
              lineSpacing={styleSettings.lineSpacing}
              activeColor={resolvedColors.activeColor}
              completedColor={resolvedColors.completedColor}
              upcomingColor={resolvedColors.upcomingColor}
              glowColor={resolvedColors.glowColor}
              basePositionMs={basePositionMs}
              baseUpdatedAtMs={baseUpdatedAtMs}
              isPlaying={isPlaying}
              playbackSpeed={playbackSpeed}
              fallbackPositionMs={effectivePosMs}
            />
          );
        })
      )}
    </View>
  );
};

const styles = StyleSheet.create({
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
  subStatusText: {
    fontSize: 12,
    textAlign: 'center',
  },
  spotlightStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  wordSlot: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
