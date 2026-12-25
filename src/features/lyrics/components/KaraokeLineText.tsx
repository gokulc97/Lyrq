import {coloredLyricText, lyricInks} from './LyricColors';
import React, {useMemo} from 'react';
import {
  Platform,
  requireNativeComponent,
  StyleSheet,
  Text,
  UIManager,
  View,
  ViewStyle,
} from 'react-native';
import {useTheme} from '@/core/theme/ThemeContext';
import {LyricLine} from '../models/lyrics';
import {
  buildKaraokeLineSpec,
  computeSyllableHighlightFrame,
  KaraokeGranularity,
  KaraokeRangeSpec,
} from '../synchronization/karaokeLineSpec';
import {isCustomBundledLyricsFont} from '../synchronization/lyricsFontResolver';
import {withColorAlpha} from '../synchronization/lyricsColorResolver';

interface NativeKaraokeLineViewProps {
  style?: ViewStyle;
  text: string;
  syllables: Array<{
    startChar: number;
    endChar: number;
    startMs: number;
    endMs: number;
    phonemeTimes?: number[];
  }>;
  fixedLayout: boolean;
  syntheticBold: boolean;
  fontSize: number;
  fontFamily?: string;
  lineSpacing: number;
  textAlign: 'left' | 'center' | 'right';
  highlightMode?: KaraokeGranularity;
  lineFlags: [boolean, boolean];
  playbackSnapshot: [number, number, number, number];
  palette: [string, string, string, string, string];
}

const COMPONENT_NAME = 'LyrqKaraokeLineView';

export function isNativeKaraokeViewAvailable(): boolean {
  return (
    Platform.OS === 'android' &&
    Boolean(UIManager.getViewManagerConfig?.(COMPONENT_NAME))
  );
}

const NativeKaraokeLineView = isNativeKaraokeViewAvailable()
  ? requireNativeComponent<NativeKaraokeLineViewProps>(COMPONENT_NAME)
  : null;

interface KaraokeLineTextProps {
  line: LyricLine;
  fixedLayout?: boolean;
  syntheticBold?: boolean;
  granularity?: KaraokeGranularity;
  isActive: boolean;
  isPast: boolean;
  fontSize: number;
  fontFamily?: string;
  lineSpacing: number;
  textAlign: 'left' | 'center' | 'right';
  enableGlow: boolean;
  inkBackground?: string;
  activeColorOverride?: string;
  completedColorOverride?: string;
  upcomingColorOverride?: string;
  glowColorOverride?: string;
  basePositionMs: number;
  baseUpdatedAtMs: number;
  isPlaying: boolean;
  playbackSpeed: number;
  fallbackPositionMs: number;
}

function interpolateHexGray(startAlpha: number, endAlpha: number, t: number, lightMode: boolean): string {
  const a = (startAlpha + (endAlpha - startAlpha) * t).toFixed(3);
  return lightMode ? `rgba(15, 23, 42, ${a})` : `rgba(255, 255, 255, ${a})`;
}

/**
 * Shared typography-first renderer for WORD and SYLLABLE modes.
 * Renders natural, unbroken words with zero boxes, pills, borders, or hyphens:
 * - Upcoming segments: dimmed dark grey
 * - Completed segments within the active line: bright white (retained until line ends)
 * - Active segment: brightest white with progressive highlight sweep + subtle luminous glow
 * - Past lines: moderately dimmed once the next line starts
 */
export const KaraokeLineText: React.FC<KaraokeLineTextProps> = ({
  line,
  granularity = 'syllable',
  fixedLayout = false,
  syntheticBold = false,
  isActive,
  isPast,
  fontSize,
  fontFamily,
  lineSpacing,
  textAlign,
  enableGlow,
  inkBackground,
  activeColorOverride,
  completedColorOverride,
  upcomingColorOverride,
  glowColorOverride,
  basePositionMs,
  baseUpdatedAtMs,
  isPlaying,
  playbackSpeed,
  fallbackPositionMs,
}) => {
  const theme = useTheme();
  const isLight = theme.mode === 'light';

  const spec = useMemo(() => buildKaraokeLineSpec(line, granularity, fixedLayout),
    [line, granularity, fixedLayout]);

  const nativeRanges = useMemo(
    () =>
      spec.ranges.map(r => ({
        startChar: r.startChar,
        endChar: r.endChar,
        startMs: r.startMs,
        endMs: r.endMs,
        ...(r.phonemeTimes?.length ? {phonemeTimes: r.phonemeTimes} : {}),
      })),
    [spec.ranges],
  );

  const palette = useMemo<[string, string, string, string, string]>(() => {
    const defaultActive = isLight ? '#0F172A' : '#FFFFFF';
    const defaultCompleted = isLight
      ? 'rgba(15, 23, 42, 0.44)'
      : 'rgba(255, 255, 255, 0.44)';
    const defaultUpcoming = isLight
      ? 'rgba(15, 23, 42, 0.28)'
      : 'rgba(255, 255, 255, 0.30)';
    const resolvedActive = activeColorOverride || defaultActive;
    const resolvedCompleted = completedColorOverride || defaultCompleted;
    const resolvedUpcoming = upcomingColorOverride || defaultUpcoming;
    const resolvedGlow =
      glowColorOverride ||
      (enableGlow
        ? withColorAlpha(resolvedActive, isLight ? 0.2 : 0.72)
        : isLight
        ? 'rgba(15, 23, 42, 0.0)'
        : 'rgba(255, 255, 255, 0.0)');
    return [resolvedActive, resolvedCompleted, resolvedUpcoming, resolvedGlow, inkBackground ?? theme.background];
  }, [
    isLight,
    inkBackground,
    theme.background,
    enableGlow,
    activeColorOverride,
    completedColorOverride,
    upcomingColorOverride,
    glowColorOverride,
  ]);

  const lineFlags = useMemo<[boolean, boolean]>(
    () => [isActive, isPast],
    [isActive, isPast],
  );

  const playbackSnapshot = useMemo<[number, number, number, number]>(
    () => [basePositionMs, baseUpdatedAtMs, isPlaying ? 1 : 0, playbackSpeed],
    [basePositionMs, baseUpdatedAtMs, isPlaying, playbackSpeed],
  );

  if (NativeKaraokeLineView) {
    return (
      <View style={styles.nativeContainer}>
        <NativeKaraokeLineView
          key={fontFamily || 'system'}
          style={styles.nativeView}
          text={spec.fullText}
          fixedLayout={fixedLayout}
          syntheticBold={syntheticBold}
          syllables={nativeRanges}
          fontSize={fontSize}
          fontFamily={fontFamily}
          lineSpacing={lineSpacing}
          textAlign={textAlign}
          highlightMode={granularity}
          lineFlags={lineFlags}
          playbackSnapshot={playbackSnapshot}
          palette={palette}
        />
      </View>
    );
  }

  // Inline single-<Text> rich span fallback (used in Jest / non-Android runtimes)
  const activeTextColor = palette[0];
  const pastLineColor = palette[1];
  const upcomingTextColor = palette[2];
  const subtleGlowColor = palette[3];

  const inks = lyricInks(spec.fullText, palette[4]);
  let tokenStart = 0;
  const tokens: Array<{key: string; text: string; range?: KaraokeRangeSpec; prevEndMs?: number; nextStartMs?: number}> = [];
  let cursor = 0;
  spec.ranges.forEach((r, idx) => {
    if (r.startChar > cursor) {
      tokens.push({
        key: `sp_${idx}`,
        text: spec.fullText.slice(cursor, r.startChar),
        prevEndMs: idx > 0 ? spec.ranges[idx - 1]!.endMs : undefined,
        nextStartMs: r.startMs,
      });
    }
    tokens.push({
      key: r.id,
      text: spec.fullText.slice(r.startChar, r.endChar),
      range: r,
    });
    cursor = r.endChar;
  });
  if (cursor < spec.fullText.length) {
    tokens.push({
      key: 'tail',
      text: spec.fullText.slice(cursor),
    });
  }

  if (tokens.length === 0) {
    tokens.push({key: 'raw', text: line.text});
  }

  const lineHeight = Math.round(fontSize * Math.max(1.22, lineSpacing));
  const litFontSize = fixedLayout ? fontSize : Math.max(fontSize + 1, Math.round(fontSize * 1.075));
  const useCustomAssetFont = isCustomBundledLyricsFont(fontFamily);
  const baseWeight = syntheticBold ? '800' : useCustomAssetFont ? 'normal' : '700';

  return (
    <Text
      style={[
        styles.fallbackLine,
        {
          fontSize,
          lineHeight,
          fontFamily,
          fontWeight: baseWeight,
          textAlign,
          color: isActive
            ? activeTextColor
            : isPast
            ? pastLineColor
            : upcomingTextColor,
        },
      ]}>
      {granularity === 'line' ? coloredLyricText(spec.fullText, inks) : tokens.map(tk => {
        const ink = inks.find(hit => hit.start <= tokenStart && hit.end >= tokenStart + tk.text.length)?.ink;
        const content = ink ? tk.text : coloredLyricText(tk.text, inks, tokenStart);
        tokenStart += tk.text.length;
        if (!isActive) {
          return (
            <Text
              key={tk.key}
              style={{
                fontSize,
                fontFamily,
                fontWeight: baseWeight,
                color: isPast ? pastLineColor : upcomingTextColor,
                ...ink,
              }}>
              {content}
            </Text>
          );
        }

        if (!tk.range) {
          const isCompletedSpace =
            tk.nextStartMs !== undefined ? fallbackPositionMs >= tk.nextStartMs : fixedLayout;
          return (
            <Text
              key={tk.key}
              style={{
                fontSize: isCompletedSpace ? litFontSize : fontSize,
                fontFamily,
                fontWeight: baseWeight,
                color: isCompletedSpace ? activeTextColor : upcomingTextColor,
                ...ink,
              }}>
              {content}
            </Text>
          );
        }

        const frame = computeSyllableHighlightFrame(tk.range, fallbackPositionMs);
        let spanColor = upcomingTextColor;
        let spanFontSize = fontSize;
        let shadowRadius = 0;
        let shadowColor = 'transparent';

        if (frame.state === 'completed') {
          // Completed segments inside the active line ALWAYS stay bright white and slightly scaled until line ends
          spanColor = activeTextColor;
          spanFontSize = litFontSize;
        } else if (frame.state === 'active') {
          if (granularity === 'word' && !fixedLayout) {
            // WORD mode highlights & scales the ENTIRE word uniformly as one unit
            spanColor = activeTextColor;
            spanFontSize = litFontSize;
            if (enableGlow) {
              shadowColor = subtleGlowColor;
              shadowRadius = 10;
            }
          } else {
            // SYLLABLE mode sweeps progressively from dim to activeColor + subtle scale up
            const t = Math.max(0.3, frame.progress);
            spanColor =
              activeTextColor === '#FFFFFF' || activeTextColor === '#0F172A'
                ? interpolateHexGray(0.35, 1.0, t, isLight)
                : withColorAlpha(activeTextColor, 0.35 + 0.65 * t);
            spanFontSize = Math.round(fontSize + (litFontSize - fontSize) * Math.min(1, t * 1.4));
            if (enableGlow && frame.progress > 0.02) {
              shadowColor = subtleGlowColor;
              shadowRadius = 6 + 4 * frame.progress;
            }
          }
        }

        return (
          <Text
            key={tk.key}
            style={{
              fontSize: spanFontSize,
              fontFamily,
              fontWeight: fixedLayout || useCustomAssetFont ? baseWeight : '800',
              color: spanColor,
              textShadowColor: shadowColor,
              textShadowOffset: {width: 0, height: 0},
              textShadowRadius: shadowRadius,
              ...ink,
            }}>
            {content}
          </Text>
        );
      })}
    </Text>
  );
};

const styles = StyleSheet.create({
  nativeContainer: {
    width: '100%',
  },
  nativeView: {
    width: '100%',
  },
  fallbackLine: {
    width: '100%',
    fontWeight: '700',
    includeFontPadding: false,
  },
});
