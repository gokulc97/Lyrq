import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import Animated, {useAnimatedStyle, withTiming} from 'react-native-reanimated';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useTheme} from '@/core/theme/ThemeContext';
import {
  CustomFontEntry,
  LyricsDisplayMode,
  LyricsPresentationStyle,
  LyricsStyleSettings,
} from '@/core/types';
import {ActiveSyncState, LyricLine, LyricsDocument} from '../models/lyrics';
import {resolveLyricsColorsForMode} from '../synchronization/lyricsColorResolver';
import {
  isCustomBundledLyricsFont,
  resolveLyricsFontFamily,
} from '../synchronization/lyricsFontResolver';
import {resolveLyricsHierarchyForDisplay} from '../synchronization/lyricsHierarchyResolver';
import {ActiveWordSpotlightView} from './ActiveWordSpotlightView';
import {ChatLyricsView} from './ChatLyricsView';
import {isNativeKaraokeViewAvailable, KaraokeLineText} from './KaraokeLineText';
import {SyllableText} from './SyllableText';

interface SynchronizedLyricsViewProps {
  document: LyricsDocument | null;
  syncState?: ActiveSyncState;
  styleSettings: LyricsStyleSettings;
  presentation: LyricsPresentationStyle;
  displayMode?: LyricsDisplayMode;
  isLoading?: boolean;
  error?: string | null;
  compact?: boolean;
}

interface AnimatedLyricLineProps {
  line: LyricLine;
  idx: number;
  displayMode: LyricsDisplayMode;
  isActive: boolean;
  isPast: boolean;
  lineDistance: number;
  syncState: ActiveSyncState;
  styleSettings: LyricsStyleSettings;
  presentation: LyricsPresentationStyle;
  fontSize: number;
  docLanguage?: string;
  customFonts: CustomFontEntry[];
  isLightTheme: boolean;
  solidThemeTextColor: string | null;
  mutedColor: string;
  accentColor: string;
  basePositionMs: number;
  baseUpdatedAtMs: number;
  isPlaying: boolean;
  playbackSpeed: number;
  fallbackPositionMs: number;
  onMeasureLayout: (idx: number, y: number, height: number) => void;
}

const useNativeKaraoke = isNativeKaraokeViewAvailable();

const AnimatedLyricLineInner: React.FC<AnimatedLyricLineProps> = ({
  line,
  idx,
  displayMode,
  isActive,
  isPast,
  lineDistance,
  syncState,
  styleSettings,
  presentation,
  fontSize,
  docLanguage,
  customFonts,
  isLightTheme,
  solidThemeTextColor,
  mutedColor,
  accentColor,
  basePositionMs,
  baseUpdatedAtMs,
  isPlaying,
  playbackSpeed,
  fallbackPositionMs,
  onMeasureLayout,
}) => {
  const isMinimal = presentation === 'minimal_centered';
  const enableGlow =
    presentation === 'classic_karaoke' ||
    presentation === 'fullscreen_immersive' ||
    presentation === 'apple_music';
  const animDuration = isMinimal ? 140 : Math.min(260, styleSettings.scrollSpeedMs);

  const isTypographyProgressiveMode = displayMode === 'word' || displayMode === 'syllable';

  const lineTargetOpacity = isActive
    ? 1
    : lineDistance <= 1
    ? 0.86
    : lineDistance === 2
    ? 0.64
    : lineDistance === 3
    ? 0.44
    : 0.28;

  const targetScale = displayMode === 'line' && isActive ? 1.075 : 1.0;

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(lineTargetOpacity, {duration: animDuration}),
    transform: [{scale: withTiming(targetScale, {duration: animDuration})}],
  }));

  const resolvedColors = resolveLyricsColorsForMode(
    styleSettings,
    displayMode,
    isLightTheme,
    enableGlow,
    solidThemeTextColor ? {enabled: true, textColor: solidThemeTextColor} : undefined,
  );
  const brightLineColor = resolvedColors.activeColor;
  const pastLineColor = resolvedColors.completedColor;
  const upcomingLineColor = resolvedColors.upcomingColor;
  const lineGlowColor = resolvedColors.glowColor;
  const lineFontFamily = resolveLyricsFontFamily(
    styleSettings.fontFamily,
    line.text,
    docLanguage,
    customFonts,
  );
  const useCustomAssetFont = isCustomBundledLyricsFont(lineFontFamily);

  return (
    <Animated.View
      onLayout={e =>
        onMeasureLayout(idx, e.nativeEvent.layout.y, e.nativeEvent.layout.height)
      }
      style={[
        styles.lineContainer,
        animatedStyle,
        {
          marginBottom: fontSize * (styleSettings.lineSpacing - 0.78),
          alignItems:
            styleSettings.textAlign === 'center'
              ? 'center'
              : styleSettings.textAlign === 'right'
              ? 'flex-end'
              : 'flex-start',
        },
      ]}>
      {isTypographyProgressiveMode ? (
        <KaraokeLineText
          line={line}
          granularity={displayMode}
          isActive={isActive}
          isPast={isPast}
          fontSize={fontSize}
          fontFamily={lineFontFamily}
          lineSpacing={styleSettings.lineSpacing}
          textAlign={styleSettings.textAlign}
          enableGlow={enableGlow}
          activeColorOverride={resolvedColors.activeColor}
          completedColorOverride={resolvedColors.completedColor}
          upcomingColorOverride={resolvedColors.upcomingColor}
          glowColorOverride={resolvedColors.glowColor}
          basePositionMs={basePositionMs}
          baseUpdatedAtMs={baseUpdatedAtMs}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          fallbackPositionMs={fallbackPositionMs}
        />
      ) : displayMode === 'phoneme' && line.words && line.words.length > 0 ? (
        <View
          style={[
            styles.wordsWrap,
            {
              justifyContent:
                styleSettings.textAlign === 'center'
                  ? 'center'
                  : styleSettings.textAlign === 'right'
                  ? 'flex-end'
                  : 'flex-start',
            },
          ]}>
          {line.words.map((word, wIdx) => {
            const isCompletedWordInLine =
              isActive && syncState.wordIndex >= 0 && wIdx < syncState.wordIndex;
            const isActiveWord = isActive && wIdx === syncState.wordIndex;
            return (
              <SyllableText
                key={`${word.id ?? wIdx}-${word.text}`}
                word={word}
                isActiveLine={isActive}
                isPastLine={isPast}
                isActiveWord={isActiveWord}
                isCompletedWordInLine={isCompletedWordInLine}
                activeSyllableIndex={isActiveWord ? syncState.syllableIndex : -1}
                activePhonemeIndex={isActiveWord ? syncState.phonemeIndex : -1}
                phonemeProgress={syncState.phonemeProgress}
                currentPositionMs={fallbackPositionMs}
                isLightTheme={isLightTheme}
                fontSize={fontSize}
                fontFamily={lineFontFamily}
                enableGlow={enableGlow}
                activeColorOverride={resolvedColors.activeColor}
                completedColorOverride={resolvedColors.completedColor}
                upcomingColorOverride={resolvedColors.upcomingColor}
                glowColorOverride={resolvedColors.glowColor}
              />
            );
          })}
        </View>
      ) : (
        <Text
          style={{
            fontSize,
            fontFamily: lineFontFamily,
            fontWeight: useCustomAssetFont ? 'normal' : isActive ? '800' : '700',
            color: isActive
              ? brightLineColor
              : isPast
              ? pastLineColor
              : upcomingLineColor,
            textAlign: styleSettings.textAlign,
            textShadowColor:
              enableGlow && isActive ? lineGlowColor : 'transparent',
            textShadowOffset: {width: 0, height: 0},
            textShadowRadius: enableGlow && isActive ? 9 : 0,
          }}>
          {line.text}
        </Text>
      )}

      {styleSettings.showRomanized && line.romanized ? (
        <Text style={[styles.subText, {color: mutedColor}]}>{line.romanized}</Text>
      ) : null}

      {styleSettings.showTranslation && line.translation ? (
        <Text style={[styles.subText, {color: accentColor}]}>{line.translation}</Text>
      ) : null}
    </Animated.View>
  );
};

const AnimatedLyricLine = React.memo(AnimatedLyricLineInner, (prev, next) => {
  if (
    prev.line !== next.line ||
    prev.displayMode !== next.displayMode ||
    prev.isActive !== next.isActive ||
    prev.isPast !== next.isPast ||
    prev.lineDistance !== next.lineDistance ||
    prev.fontSize !== next.fontSize ||
    prev.docLanguage !== next.docLanguage ||
    prev.customFonts !== next.customFonts ||
    prev.presentation !== next.presentation ||
    prev.styleSettings !== next.styleSettings ||
    prev.isLightTheme !== next.isLightTheme ||
    prev.solidThemeTextColor !== next.solidThemeTextColor ||
    prev.accentColor !== next.accentColor
  ) {
    return false;
  }

  // Native KaraokeLineView handles frame-accurate 60fps progression for BOTH WORD and SYLLABLE modes
  if (next.displayMode === 'syllable' || next.displayMode === 'word') {
    if (useNativeKaraoke) {
      return (
        prev.basePositionMs === next.basePositionMs &&
        prev.baseUpdatedAtMs === next.baseUpdatedAtMs &&
        prev.isPlaying === next.isPlaying &&
        prev.playbackSpeed === next.playbackSpeed
      );
    }
    if (!next.isActive && !prev.isActive) return true;
    return prev.fallbackPositionMs === next.fallbackPositionMs;
  }

  // In LINE / PHONEME modes, non-active lines never change until lineIndex advances
  if (!next.isActive && !prev.isActive) return true;
  return prev.syncState === next.syncState;
});

export const SynchronizedLyricsView: React.FC<SynchronizedLyricsViewProps> = props => {
  if (props.presentation === 'chat_messages') {
    return (
      <ChatLyricsView
        document={props.document}
        syncState={props.syncState}
        styleSettings={props.styleSettings}
        displayMode={props.displayMode ?? 'word'}
        isLoading={props.isLoading}
        error={props.error}
        compact={props.compact}
      />
    );
  }
  return <SynchronizedLyricsBody {...props} />;
};

const SynchronizedLyricsBody: React.FC<SynchronizedLyricsViewProps> = ({
  document,
  syncState: syncStateProp,
  styleSettings,
  presentation,
  displayMode = 'word',
  isLoading,
  error,
  compact = false,
}) => {
  const storeSyncState = useLyricsStore(s => (syncStateProp ? null : s.syncState));
  const syncState = syncStateProp ?? storeSyncState!;
  const theme = useTheme();
  const isLightTheme = theme.mode === 'light';
  const scrollRef = useRef<ScrollView>(null);
  const lineLayouts = useRef<Record<number, {y: number; height: number}>>({});
  const lastScrolledLineRef = useRef<number>(-999);
  const activeLineIdxRef = useRef<number>(syncState.lineIndex);
  activeLineIdxRef.current = syncState.lineIndex;
  const pendingCenterIdxRef = useRef<number | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);

  const session = useMusicStore(s => s.session);
  const lyricsSyncOffsetMs = useSettingsStore(s => s.lyricsSyncOffsetMs);
  const customFonts = useSettingsStore(s => s.customFonts);
  const visualEffectType = useSettingsStore(s => s.visualEffects.effectType);
  const solidThemeTextColor = visualEffectType === 'solid_color' ? theme.textPrimary : null;
  const usesNativeProgressive =
    useNativeKaraoke && (displayMode === 'syllable' || displayMode === 'word');
  const lastPositionMs = useLyricsStore(s =>
    usesNativeProgressive && session ? 0 : s.lastPositionMs,
  );

  const isFocusMode = presentation === 'active_word';

  const resolved = useMemo(
    () =>
      isFocusMode
        ? {resolvedDoc: document, modeUnavailableReason: null}
        : resolveLyricsHierarchyForDisplay(document, displayMode),
    [document, displayMode, isFocusMode],
  );
  const activeDoc = resolved.resolvedDoc;

  const basePositionMs = session
    ? Math.max(0, session.positionMs + lyricsSyncOffsetMs)
    : lastPositionMs;
  const baseUpdatedAtMs = session?.updatedAt ?? 0;
  const isPlaying = Boolean(session?.isPlaying);
  const playbackSpeed = session?.playbackSpeed || 1;

  const centerLine = useCallback(
    (targetIdx: number, animated: boolean): boolean => {
      if (!scrollRef.current || viewportHeight <= 0) return false;
      if (targetIdx < 0) {
        scrollRef.current.scrollTo({y: 0, animated});
        return true;
      }
      const box = lineLayouts.current[targetIdx];
      if (!box) return false;
      const targetY = Math.max(0, Math.round(box.y + box.height / 2 - viewportHeight / 2));
      scrollRef.current.scrollTo({y: targetY, animated});
      return true;
    },
    [viewportHeight],
  );

  // Reset layout boxes ONLY when a new song document is loaded
  useEffect(() => {
    lineLayouts.current = {};
    lastScrolledLineRef.current = -999;
    pendingCenterIdxRef.current = activeLineIdxRef.current;
  }, [document]);

  // Center active parent line smoothly ONLY when active line changes (never on intra-line word/syllable/phoneme ticks)
  useEffect(() => {
    if (syncState.lineIndex === lastScrolledLineRef.current) return;
    const isInitial = lastScrolledLineRef.current === -999;
    lastScrolledLineRef.current = syncState.lineIndex;
    if (!centerLine(syncState.lineIndex, !isInitial)) {
      pendingCenterIdxRef.current = syncState.lineIndex;
    }
  }, [syncState.lineIndex, centerLine]);

  // Re-center without wiping valid layout boxes when mode changes or viewport resizes
  useEffect(() => {
    const target = activeLineIdxRef.current;
    pendingCenterIdxRef.current = target;
    const raf = requestAnimationFrame(() => {
      if (centerLine(target, false)) {
        pendingCenterIdxRef.current = null;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [displayMode, viewportHeight, centerLine]);

  const handleMeasureLayout = useCallback(
    (idx: number, y: number, height: number) => {
      lineLayouts.current[idx] = {y, height};
      if (pendingCenterIdxRef.current === idx && centerLine(idx, false)) {
        pendingCenterIdxRef.current = null;
      }
    },
    [centerLine],
  );

  if (isFocusMode) {
    return (
      <ActiveWordSpotlightView
        document={document}
        syncState={syncState}
        styleSettings={styleSettings}
        isLoading={isLoading}
        error={error}
        compact={compact}
      />
    );
  }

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
          {error || 'Detecting song… Play music to view synchronized lyrics'}
        </Text>
      </View>
    );
  }

  if (resolved.modeUnavailableReason) {
    return (
      <View style={styles.centerBox}>
        <Text style={[styles.statusText, {color: theme.warning}]}>
          {resolved.modeUnavailableReason}
        </Text>
        <Text style={[styles.subStatusText, {color: theme.textMuted}]}>
          Switch to LINE mode to view unsynchronized lyrics text.
        </Text>
      </View>
    );
  }

  const fontSize = compact ? Math.max(20, styleSettings.fontSize - 4) : styleSettings.fontSize;

  const topPad = viewportHeight > 0 ? Math.max(20, Math.round(viewportHeight * 0.46)) : 32;
  const bottomPad = viewportHeight > 0 ? Math.max(40, Math.round(viewportHeight * 0.52)) : 48;

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      onLayout={e => {
        const nextH = e.nativeEvent.layout.height;
        if (Math.abs(nextH - viewportHeight) > 1) {
          setViewportHeight(nextH);
        }
      }}
      contentContainerStyle={[
        styles.contentContainer,
        {
          paddingHorizontal: compact ? 22 : 28,
          paddingTop: topPad,
          paddingBottom: bottomPad,
        },
      ]}
      fadingEdgeLength={compact ? 84 : 108}
      showsVerticalScrollIndicator={false}>
      {activeDoc.lines.map((line, idx) => (
        <AnimatedLyricLine
          key={`${line.id ?? idx}-${line.startTimeMs}`}
          line={line}
          idx={idx}
          displayMode={displayMode}
          isActive={idx === syncState.lineIndex}
          isPast={syncState.lineIndex >= 0 && idx < syncState.lineIndex}
          lineDistance={
            syncState.lineIndex >= 0 ? Math.min(4, Math.abs(idx - syncState.lineIndex)) : 0
          }
          syncState={syncState}
          styleSettings={styleSettings}
          presentation={presentation}
          fontSize={fontSize}
          docLanguage={activeDoc.language}
          customFonts={customFonts}
          isLightTheme={isLightTheme}
          solidThemeTextColor={solidThemeTextColor}
          mutedColor={theme.textMuted}
          accentColor={theme.accent}
          basePositionMs={basePositionMs}
          baseUpdatedAtMs={baseUpdatedAtMs}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          fallbackPositionMs={lastPositionMs}
          onMeasureLayout={handleMeasureLayout}
        />
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 14,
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
  subStatusText: {
    fontSize: 12,
    textAlign: 'center',
  },
  lineContainer: {
    width: '100%',
  },
  wordsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
  },
  subText: {
    fontSize: 13,
    marginTop: 4,
    fontWeight: '500',
  },
});
