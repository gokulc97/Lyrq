import {isInterlude} from '../synchronization/interlude';
import {lyricTextOn} from './LyricColors';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import Animated, {useAnimatedStyle, withTiming} from 'react-native-reanimated';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {blendHexColors, computeRelativeLuminance, hexWithAlpha} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {
  CustomFontEntry,
  isCanvasPresentation,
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
import {isPlaybackAdvancing} from '../synchronization/lyricsPlaybackSynchronizer';
import {resolveLyricsHierarchyForDisplay} from '../synchronization/lyricsHierarchyResolver';
import {ActiveWordSpotlightView} from './ActiveWordSpotlightView';
import {ChatLyricsView} from './ChatLyricsView';
import {ChatMotionView, hasChatMotionRenderer} from './ChatMotionView';
import {isNativeKaraokeViewAvailable, KaraokeLineText} from './KaraokeLineText';
import {SyllableText} from './SyllableText';
import {appleLyricAnchor, appleLyricSides} from './appleLyricsLayout';
import {hasOrbitRenderer, MusicBreak, OrbitLyricsView, useMusicGap} from './OrbitLyricsView';
import {fisheyeCues, orbitCues} from '../synchronization/orbitCues';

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
  side?: 'left' | 'right';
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
  backdrop: string;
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
  side,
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
  backdrop,
  mutedColor,
  accentColor,
  basePositionMs,
  baseUpdatedAtMs,
  isPlaying,
  playbackSpeed,
  fallbackPositionMs,
  onMeasureLayout,
}) => {
  const poster = presentation === 'poster';
  const apple = presentation === 'apple_music';
  const ink = computeRelativeLuminance(accentColor) > 0.18 ? '#0B100D' : '#FFFFFF';
  const isMinimal = presentation === 'minimal_centered';
  const enableGlow = false;
  const animDuration = isMinimal ? 140 : Math.min(260, styleSettings.scrollSpeedMs);

  const isTypographyProgressiveMode = apple || displayMode === 'word' || displayMode === 'syllable';

  const dimOpacity = apple
    ? Math.max(0.32, (isPast ? 0.58 : 1) - Math.max(0, lineDistance - 1) * 0.16)
    : lineDistance <= 1 ? 0.86 : lineDistance === 2 ? 0.64 : lineDistance === 3 ? 0.44 : 0.28;
  const lineTargetOpacity = isActive ? 1 : dimOpacity;

  // The native sweep lifts individual words without changing their advances.
  // Only line timing and the fallback renderer scale the complete phrase.
  let targetScale = 1;
  if (apple) {
    if (isActive && (displayMode === 'line' || !useNativeKaraoke)) targetScale = 1.048;
  } else if (poster) {
    targetScale = isActive ? 1 : 0.93;
  } else if (isActive && displayMode === 'line') {
    targetScale = 1.075;
  }

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(lineTargetOpacity, {duration: animDuration}),
    transform: [{scale: withTiming(targetScale, {duration: animDuration})}],
  }));

  const defaults = resolveLyricsColorsForMode(
    styleSettings,
    displayMode,
    isLightTheme,
    enableGlow,
    solidThemeTextColor && !styleSettings.modeColors?.[displayMode]?.activeColor
      ? {enabled: true, textColor: solidThemeTextColor}
      : undefined,
  );
  const inkBackground = poster && isActive ? accentColor : backdrop;
  const paper = solidThemeTextColor ?? '#FFFFFF';
  const resolvedColors = poster
    ? {
        activeColor: ink,
        completedColor: hexWithAlpha(paper, 0.67),
        upcomingColor: isActive
          ? blendHexColors(accentColor, ink, 0.52)
          : hexWithAlpha(paper, 0.78),
        glowColor: 'rgba(0,0,0,0)',
      }
    : defaults;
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
  const align = side ?? (poster ? 'left' : styleSettings.textAlign);
  const useCustomAssetFont = isCustomBundledLyricsFont(lineFontFamily);
  const boldTamil = (apple || poster) && /[\u0B80-\u0BFF]/u.test(line.text);

  return (
    <Animated.View
      onLayout={(e) => onMeasureLayout(idx, e.nativeEvent.layout.y, e.nativeEvent.layout.height)}
      style={[
        styles.lineContainer,
        animatedStyle,
        {
          ...(apple && {transformOrigin: `${align} top`}),
          marginBottom: poster ? 0 : apple ? fontSize * 0.34 : fontSize * (styleSettings.lineSpacing - 0.78),
          paddingVertical: poster ? 19 : 0,
          paddingHorizontal: poster ? 30 : 0,
          backgroundColor: poster && isActive ? accentColor : 'transparent',
          alignItems: align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start',
        },
      ]}
    >
      {poster && isActive && (
        <>
          <Text style={[styles.ordinal, {color: ink}]}>{String(idx + 1).padStart(2, '0')}</Text>
          <View style={styles.meter}>
            {[6, 14, 9].map((height) => (
              <View key={height} style={{height, width: 2, backgroundColor: ink}} />
            ))}
          </View>
        </>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Jump to ${line.text}`}
        disabled={line.endTimeMs <= line.startTimeMs}
        onPress={() => {
          const music = useMusicStore.getState();
          if (music.session?.canSeek) {
            const target = line.startTimeMs - useSettingsStore.getState().lyricsSyncOffsetMs;
            music.sendAction('seekTo', Math.max(0, target));
          }
        }}
        style={{width: apple ? '91%' : '100%'}}
      >
        {isTypographyProgressiveMode ? (
          <KaraokeLineText
            inkBackground={inkBackground}
            line={line}
            granularity={displayMode}
            fixedLayout={apple}
            syntheticBold={boldTamil}
            isActive={isActive}
            isPast={isPast}
            fontSize={fontSize}
            fontFamily={lineFontFamily}
            lineSpacing={apple ? Math.max(0.94, styleSettings.lineSpacing * 0.78) : styleSettings.lineSpacing}
            textAlign={align}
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
                  align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start',
              },
            ]}
          >
            {line.words.map((word, wIdx) => {
              const isCompletedWordInLine =
                isActive && syncState.wordIndex >= 0 && wIdx < syncState.wordIndex;
              const isActiveWord = isActive && wIdx === syncState.wordIndex;
              return (
                <SyllableText
                  inkBackground={inkBackground}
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
              color: isActive ? brightLineColor : isPast ? pastLineColor : upcomingLineColor,
              textAlign: align,
              textShadowColor: enableGlow && isActive ? lineGlowColor : 'transparent',
              textShadowOffset: {width: 0, height: 0},
              textShadowRadius: enableGlow && isActive ? 9 : 0,
            }}
          >
            {lyricTextOn(line.text, inkBackground)}
          </Text>
        )}
      </Pressable>
      {styleSettings.showRomanized && line.romanized ? (
        <Text style={[styles.subText, {color: poster && isActive ? ink : mutedColor}, apple && {textAlign: align, maxWidth: '91%'}]}>
          {lyricTextOn(line.romanized, inkBackground)}
        </Text>
      ) : null}

      {styleSettings.showTranslation && line.translation ? (
        <Text style={[styles.subText, {color: poster && isActive ? ink : accentColor}, apple && {textAlign: align, maxWidth: '91%'}]}>
          {lyricTextOn(line.translation, inkBackground)}
        </Text>
      ) : null}
    </Animated.View>
  );
};

const AnimatedLyricLine = React.memo(AnimatedLyricLineInner, (prev, next) => {
  if (
    prev.line !== next.line ||
    prev.side !== next.side ||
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
    prev.backdrop !== next.backdrop ||
    prev.solidThemeTextColor !== next.solidThemeTextColor ||
    prev.accentColor !== next.accentColor
  ) {
    return false;
  }

  if (next.displayMode === 'line') return true;
  if (next.presentation === 'apple_music' || next.displayMode === 'syllable' || next.displayMode === 'word') {
    if (!next.isActive) return true;
    if (useNativeKaraoke) {
      return (
        prev.basePositionMs === next.basePositionMs &&
        prev.baseUpdatedAtMs === next.baseUpdatedAtMs &&
        prev.isPlaying === next.isPlaying &&
        prev.playbackSpeed === next.playbackSpeed
      );
    }
    return prev.fallbackPositionMs === next.fallbackPositionMs;
  }

  return !next.isActive || prev.syncState === next.syncState;
});

function InstrumentalTrack({document, chat}: {document: LyricsDocument; chat: boolean}) {
  const gap = useMusicGap(document, chat ? 'chat' : 'line');
  const theme = useTheme();
  return (
    <View style={styles.centerBox}>
      {gap ? <MusicBreak gap={gap} chat={chat} color={theme.textPrimary} /> : null}
    </View>
  );
}

export const SynchronizedLyricsView: React.FC<SynchronizedLyricsViewProps> = (props) => {
  if (!props.isLoading && props.document?.isInstrumental && !props.document.lines.length) {
    return <InstrumentalTrack document={props.document} chat={props.presentation === 'chat_messages' || props.presentation === 'chat_motion'} />;
  }
  if (props.presentation === 'chat_motion' && hasChatMotionRenderer && !props.isLoading &&
      props.document?.lines.length && props.document.syncLevel !== 'plain') {
    return <ChatMotionView document={props.document} displayMode={props.displayMode ?? 'word'}
      styleSettings={props.styleSettings} />;
  }
  if (props.presentation !== 'chat_motion' && isCanvasPresentation(props.presentation) && props.document && !props.isLoading) {
    const mode = props.displayMode ?? 'word';
    const track = props.presentation === 'orbit' ? orbitCues : fisheyeCues;
    const cues = track(props.document, mode);
    if (hasOrbitRenderer && cues.length) {
      return <OrbitLyricsView cues={cues} durationMs={props.document.durationMs} presentation={props.presentation}
        lineMode={mode === 'line'} syllableMode={mode === 'syllable'} styleSettings={props.styleSettings} />;
    }
    // Untimed lyrics remain readable and manually scrollable.
    return <OrbitFallback {...props} />;
  }
  // Keep the scrollable Chat reader for plain lyrics and builds without the native canvas.
  if (props.presentation === 'chat_messages' || props.presentation === 'chat_motion') {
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

function OrbitFallback(props: SynchronizedLyricsViewProps) {
  const family = useSettingsStore(s => s.appFont.fontFamily);
  const styleSettings = useMemo(() => ({...props.styleSettings, fontFamily: family}), [props.styleSettings, family]);
  return <SynchronizedLyricsBody {...props} presentation="minimal_centered" displayMode="line" styleSettings={styleSettings} />;
}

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
  const apple = presentation === 'apple_music';
  const lineIndex = useLyricsStore((s) => syncStateProp?.lineIndex ?? s.syncState.lineIndex);
  const preciseSync = useLyricsStore((s) =>
    !apple && !syncStateProp && displayMode === 'phoneme' ? s.syncState : null,
  );
  const syncState = syncStateProp ?? preciseSync ?? useLyricsStore.getState().syncState;
  const poster = presentation === 'poster';
  const theme = useTheme();
  const isLightTheme = theme.mode === 'light';
  const scrollRef = useRef<ScrollView>(null);
  const lineLayouts = useRef<Record<number, {y: number; height: number}>>({});
  const lastScrolledLineRef = useRef<number>(-999);
  const activeLineIdxRef = useRef<number>(lineIndex);
  activeLineIdxRef.current = lineIndex;
  const [viewportHeight, setViewportHeight] = useState(0);

  const session = useMusicStore((s) => s.session);
  const lyricsSyncOffsetMs = useSettingsStore((s) => s.lyricsSyncOffsetMs);
  const customFonts = useSettingsStore((s) => s.customFonts);
  const visualEffectType = useSettingsStore((s) => s.visualEffects.effectType);
  const solidThemeTextColor = visualEffectType === 'solid_color' ? theme.textPrimary : null;
  const usesNativeProgressive =
    useNativeKaraoke && (apple || displayMode === 'syllable' || displayMode === 'word');
  const lastPositionMs = useLyricsStore((s) =>
    displayMode === 'line' || (usesNativeProgressive && session) ? 0 : s.lastPositionMs,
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
  const musicGap = useMusicGap(isFocusMode ? null : activeDoc);
  const gapIndex = musicGap ? Math.max(0, lineIndex) : -1;
  const sides = useMemo(() => apple && activeDoc
    ? appleLyricSides(activeDoc.lines, styleSettings.textAlign === 'right' ? 'right' : 'left')
    : undefined, [apple, activeDoc, styleSettings.textAlign]);

  const basePositionMs = session
    ? session.positionMs + lyricsSyncOffsetMs
    : lastPositionMs;
  const baseUpdatedAtMs = session?.updatedAt ?? 0;
  const isPlaying = isPlaybackAdvancing(session);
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
      const anchor = apple
        ? appleLyricAnchor(viewportHeight, box.height)
        : (viewportHeight - box.height) / 2;
      const targetY = Math.max(0, Math.round(box.y - anchor));
      scrollRef.current.scrollTo({y: targetY, animated});
      return true;
    },
    [viewportHeight, apple],
  );

  // Clear old measurements before Android dispatches layout for a different song.
  React.useLayoutEffect(() => {
    lineLayouts.current = {};
    lastScrolledLineRef.current = -999;
  }, [document]);

  // Move once per phrase. A seek across several verses should land immediately.
  useEffect(() => {
    if (lineIndex === lastScrolledLineRef.current) return;
    const distance = Math.abs(lineIndex - lastScrolledLineRef.current);
    const animate = apple ? distance === 1 : lastScrolledLineRef.current !== -999;
    lastScrolledLineRef.current = lineIndex;
    centerLine(lineIndex, animate);
  }, [lineIndex, centerLine, document, apple]);

  // Start bringing the next phrase into view just before its first sound.
  // Highlight timing stays on the playback clock, independent of this scroll.
  useEffect(() => {
    if (!apple || syncStateProp || lineIndex < 0 || !activeDoc) return;
    const next = activeDoc.lines[lineIndex + 1];
    const current = activeDoc.lines[lineIndex];
    if (!next || !current || playbackSpeed <= 0) return;
    const elapsed = Math.max(0, Date.now() - baseUpdatedAtMs);
    const remaining = (next.startTimeMs - basePositionMs) / playbackSpeed - elapsed;
    const lead = Math.min(240, (next.startTimeMs - current.startTimeMs) * 0.22 / playbackSpeed);
    if (lastScrolledLineRef.current === lineIndex + 1 && (!isPlaying || remaining > lead + 50)) {
      centerLine(lineIndex, false);
      lastScrolledLineRef.current = lineIndex;
    }
    if (!isPlaying || remaining <= 0 || lead < 80) return;
    const timer = setTimeout(() => {
      if (activeLineIdxRef.current === lineIndex && lastScrolledLineRef.current === lineIndex &&
          centerLine(lineIndex + 1, true)) {
        lastScrolledLineRef.current = lineIndex + 1;
      }
    }, Math.max(0, remaining - lead));
    return () => clearTimeout(timer);
  }, [apple, activeDoc, lineIndex, centerLine, syncStateProp, baseUpdatedAtMs, basePositionMs,
    playbackSpeed, isPlaying]);

  // Re-center without wiping valid layout boxes when mode changes or viewport resizes
  useEffect(() => {
    const target = activeLineIdxRef.current;
    const raf = requestAnimationFrame(() => {
      centerLine(target, false);
    });
    return () => cancelAnimationFrame(raf);
  }, [displayMode, viewportHeight, centerLine, presentation, styleSettings]);

  // Memoized inactive rows retain the first callback, so read the current viewport via a ref.
  const centerRef = useRef(centerLine);
  centerRef.current = centerLine;
  const handleMeasureLayout = useCallback(
    (idx: number, y: number, height: number) => {
      lineLayouts.current[idx] = {y, height};
      if (idx === activeLineIdxRef.current) centerRef.current(idx, false);
    },
    [],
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
        <Text style={[styles.statusText, {color: theme.accent}]}>Searching lyrics providers…</Text>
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

  const fontSize = apple
    ? styleSettings.fontSize
    : poster
      ? styleSettings.fontSize + (compact ? 0 : 5)
      : compact
        ? Math.max(20, styleSettings.fontSize - 4)
        : styleSettings.fontSize;

  const topPad = apple ? appleLyricAnchor(viewportHeight) :
    viewportHeight > 0 ? Math.max(20, Math.round(viewportHeight * 0.46)) : 32;
  const bottomPad = apple ? viewportHeight - topPad :
    viewportHeight > 0 ? Math.max(40, Math.round(viewportHeight * 0.52)) : 48;

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      onContentSizeChange={() => centerLine(activeLineIdxRef.current, false)}
      onLayout={(e) => {
        const nextH = e.nativeEvent.layout.height;
        if (Math.abs(nextH - viewportHeight) > 1) {
          setViewportHeight(nextH);
        }
      }}
      contentContainerStyle={[
        styles.contentContainer,
        {
          paddingHorizontal: poster ? 0 : apple ? '7.5%' : compact ? 22 : 28,
          paddingTop: topPad,
          paddingBottom: bottomPad,
        },
      ]}
      fadingEdgeLength={apple ? Math.round(topPad * 0.95) : poster ? 52 : compact ? 84 : 108}
      showsVerticalScrollIndicator={false}
    >
      {activeDoc.lines.map((line, idx) => (
        musicGap && idx === gapIndex ? (
          <View
            key={`break-${musicGap.startMs}`}
            onLayout={event => {
              const {y, height} = event.nativeEvent.layout;
              handleMeasureLayout(idx, y, height);
            }}>
            <MusicBreak gap={musicGap} color={solidThemeTextColor ?? theme.textPrimary} />
          </View>
        ) : isInterlude(line) ? null : <AnimatedLyricLine
          key={`${line.id ?? idx}-${line.startTimeMs}`}
          line={line}
          side={sides?.[idx]}
          idx={idx}
          displayMode={displayMode}
          isActive={idx === lineIndex}
          isPast={lineIndex >= 0 && idx < lineIndex}
          lineDistance={lineIndex >= 0 ? Math.min(4, Math.abs(idx - lineIndex)) : 0}
          syncState={syncState}
          styleSettings={styleSettings}
          presentation={presentation}
          fontSize={fontSize}
          docLanguage={activeDoc.language}
          customFonts={customFonts}
          isLightTheme={isLightTheme}
          solidThemeTextColor={solidThemeTextColor}
          backdrop={visualEffectType === 'solid_color' ? theme.background : '#101114'}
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
  ordinal: {
    position: 'absolute',
    top: 7,
    right: 10,
    fontFamily: 'monospace',
    fontSize: 10,
    opacity: 0.8,
  },
  meter: {
    position: 'absolute',
    bottom: 16,
    left: 11,
    flexDirection: 'row',
    gap: 2,
    alignItems: 'flex-end',
  },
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
