import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {LayoutChangeEvent, StyleSheet, View} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, {Defs, LinearGradient, Path, RadialGradient, Rect, Stop} from 'react-native-svg';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useTheme} from '@/core/theme/ThemeContext';
import {VisualEffectType} from '@/core/types';
import {CinematicRenderPalette, resolveCinematicPalette} from '../utils/backgroundPalette';
import {normalizeVisualEffectType} from '../utils/lyricsEnergy';

export type VisualEffectsVariant = 'fullscreen' | 'card' | 'ambient';

interface MusicVisualEffectsLayerProps {
  variant?: VisualEffectsVariant;
  previewEffectType?: VisualEffectType;
  /** Theme Studio can preview a selected treatment independently of legacy enabled state. */
  forceEnable?: boolean;
}

interface LayerSnapshot {
  key: string;
  effectType: VisualEffectType;
  palette: CinematicRenderPalette;
  solidBackgroundColor: string;
  grainIntensity: number;
  transitionDurationMs: number;
}

const DEFAULT_WIDTH = 420;
const DEFAULT_HEIGHT = 280;

/**
 * The app's only lyrics-background renderer. It intentionally does not subscribe to lyric
 * timing: palette work happens only when a mode, artwork identity, or random palette changes.
 */
export const MusicVisualEffectsLayer: React.FC<MusicVisualEffectsLayerProps> = ({
  variant = 'fullscreen',
  previewEffectType,
  forceEnable = false,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_]/g, '_');
  const theme = useTheme();
  const effects = useSettingsStore(s => s.visualEffects);
  const artworkUri = useMusicStore(s => s.session?.artworkUri);
  const artworkPrimary = useMusicStore(s => s.session?.artworkPrimaryColor);
  const artworkSecondary = useMusicStore(s => s.session?.artworkSecondaryColor);
  const artworkTrackIdentity = useMusicStore(s =>
    [
      s.session?.packageName ?? '',
      s.session?.artist ?? '',
      s.session?.album ?? '',
      s.session?.title ?? '',
    ].join(':'),
  );

  const [size, setSize] = useState({width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT});
  const configuredType = normalizeVisualEffectType(previewEffectType ?? effects.effectType);
  const effectType: VisualEffectType =
    !forceEnable && effects.enabled === false ? 'none' : configuredType;
  const artworkIdentity = artworkUri || artworkTrackIdentity || 'missing-artwork';

  const target = useMemo<LayerSnapshot>(() => {
    const palette = resolveCinematicPalette(
      effectType,
      effects.randomPalette,
      artworkPrimary,
      artworkSecondary,
      artworkIdentity,
    );
    const grainIntensity =
      effectType === 'none' || effectType === 'solid_color'
        ? 0
        : Math.min(0.12, Math.max(0, effects.grainIntensity));
    return {
      key: [
        effectType,
        effectType === 'solid_color' ? theme.background : palette.key,
        palette.primary,
        palette.secondary,
        String(grainIntensity),
      ].join(':'),
      effectType,
      palette,
      solidBackgroundColor: theme.background,
      grainIntensity,
      transitionDurationMs: Math.min(1400, Math.max(240, effects.transitionDurationMs)),
    };
  }, [
    artworkIdentity,
    artworkPrimary,
    artworkSecondary,
    effectType,
    effects.grainIntensity,
    effects.randomPalette,
    effects.transitionDurationMs,
    theme.background,
  ]);

  const [renderedTarget, setRenderedTarget] = useState<LayerSnapshot>(target);
  const [previousTarget, setPreviousTarget] = useState<LayerSnapshot | null>(null);
  const transition = useSharedValue(1);
  const clearPreviousTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (target.key === renderedTarget.key) return;

    if (clearPreviousTimer.current) clearTimeout(clearPreviousTimer.current);
    setPreviousTarget(renderedTarget);
    setRenderedTarget(target);
    transition.value = 0;
    transition.value = withTiming(1, {
      duration: target.transitionDurationMs,
      easing: Easing.inOut(Easing.cubic),
    });
    clearPreviousTimer.current = setTimeout(() => {
      setPreviousTarget(null);
      clearPreviousTimer.current = null;
    }, target.transitionDurationMs + 48);
  }, [renderedTarget, target, transition]);

  useEffect(
    () => () => {
      if (clearPreviousTimer.current) clearTimeout(clearPreviousTimer.current);
    },
    [],
  );

  const incomingStyle = useAnimatedStyle(() => ({opacity: transition.value}));
  const outgoingStyle = useAnimatedStyle(() => ({opacity: 1 - transition.value}));

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = Math.round(event.nativeEvent.layout.width);
    const height = Math.round(event.nativeEvent.layout.height);
    if (
      width > 20 &&
      height > 20 &&
      (Math.abs(width - size.width) > 3 || Math.abs(height - size.height) > 3)
    ) {
      setSize({width, height});
    }
  };

  return (
    <View
      testID={'music-effects-' + variant + '-' + effectType}
      pointerEvents="none"
      onLayout={handleLayout}
      style={[StyleSheet.absoluteFill, styles.blackCanvas]}>
      {previousTarget ? (
        <Animated.View style={[StyleSheet.absoluteFill, outgoingStyle]}>
          <AtmosphericGradient
            id={uid + '_previous'}
            width={size.width}
            height={size.height}
            variant={variant}
            snapshot={previousTarget}
          />
        </Animated.View>
      ) : null}
      <Animated.View
        style={[StyleSheet.absoluteFill, previousTarget ? incomingStyle : styles.opaque]}>
        <AtmosphericGradient
          id={uid + '_current'}
          width={size.width}
          height={size.height}
          variant={variant}
          snapshot={renderedTarget}
        />
      </Animated.View>
    </View>
  );
};

interface AtmosphericGradientProps {
  id: string;
  width: number;
  height: number;
  variant: VisualEffectsVariant;
  snapshot: LayerSnapshot;
}

const AtmosphericGradient = React.memo<AtmosphericGradientProps>(
  ({id, width, height, variant, snapshot}) => {
    const safeId = id.replace(/[^a-zA-Z0-9_]/g, '_');
    const grainPath = useMemo(
      () => createGrainPath(width, height, variant, safeId),
      [height, safeId, variant, width],
    );

    // None deliberately produces no SVG child. Its parent View is exactly #000000.
    if (snapshot.effectType === 'none') return null;

    if (snapshot.effectType === 'solid_color') {
      return (
        <View
          style={[StyleSheet.absoluteFill, {backgroundColor: snapshot.solidBackgroundColor}]}
        />
      );
    }

    const intensity = variant === 'ambient' ? 0.72 : variant === 'card' ? 0.82 : 1;
    const {palette} = snapshot;
    const area = {x: 0, y: 0, width, height};

    return (
      <Svg width={width} height={height} viewBox={'0 0 ' + width + ' ' + height}>
        <Defs>
          <RadialGradient id={safeId + '_navy'} cx="13%" cy="10%" rx="94%" ry="96%">
            <Stop offset="0%" stopColor={palette.deep} stopOpacity={0.98 * intensity} />
            <Stop offset="45%" stopColor={palette.primary} stopOpacity={0.56 * intensity} />
            <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={safeId + '_center'} cx="54%" cy="25%" rx="83%" ry="78%">
            <Stop offset="0%" stopColor={palette.primary} stopOpacity={0.74 * intensity} />
            <Stop offset="40%" stopColor={palette.deep} stopOpacity={0.54 * intensity} />
            <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={safeId + '_right'} cx="96%" cy="24%" rx="82%" ry="88%">
            <Stop offset="0%" stopColor={palette.secondary} stopOpacity={0.76 * intensity} />
            <Stop offset="43%" stopColor={palette.primary} stopOpacity={0.44 * intensity} />
            <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={safeId + '_highlight'} cx="91%" cy="9%" rx="56%" ry="60%">
            <Stop offset="0%" stopColor={palette.highlight} stopOpacity={0.32 * intensity} />
            <Stop offset="32%" stopColor={palette.secondary} stopOpacity={0.16 * intensity} />
            <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id={safeId + '_bottom'} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#000000" stopOpacity="0" />
            <Stop offset="44%" stopColor="#000000" stopOpacity="0.04" />
            <Stop offset="67%" stopColor="#000000" stopOpacity="0.38" />
            <Stop offset="84%" stopColor="#000000" stopOpacity="0.82" />
            <Stop offset="100%" stopColor="#000000" stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id={safeId + '_vignette'} cx="52%" cy="27%" r="86%">
            <Stop offset="0%" stopColor="#000000" stopOpacity="0" />
            <Stop offset="61%" stopColor="#000000" stopOpacity="0.05" />
            <Stop offset="100%" stopColor="#000000" stopOpacity="0.62" />
          </RadialGradient>
        </Defs>
        <Rect {...area} fill="#000000" />
        <Rect {...area} fill={'url(#' + safeId + '_navy)'} />
        <Rect {...area} fill={'url(#' + safeId + '_center)'} />
        <Rect {...area} fill={'url(#' + safeId + '_right)'} />
        <Rect {...area} fill={'url(#' + safeId + '_highlight)'} />
        <Rect {...area} fill={'url(#' + safeId + '_bottom)'} />
        <Rect {...area} fill={'url(#' + safeId + '_vignette)'} />
        <Path
          d={grainPath}
          fill="#FFFFFF"
          fillOpacity={snapshot.grainIntensity * (variant === 'ambient' ? 0.68 : 1)}
        />
      </Svg>
    );
  },
);

/**
 * A deterministic, single-path film-grain field. It is generated only when the measured layout
 * changes, never on a lyric tick or animation frame, and never uses a visibly repeating tile.
 */
function createGrainPath(
  width: number,
  height: number,
  variant: VisualEffectsVariant,
  salt: string,
): string {
  const area = width * height;
  const density = variant === 'card' ? 0.42 : variant === 'ambient' ? 0.52 : 0.66;
  const count = Math.min(1050, Math.max(90, Math.round((area / 1250) * density)));
  let state = hashString(salt) || 0x6d2b79f5;
  let path = '';

  for (let index = 0; index < count; index++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const x = ((state >>> 0) / 0x100000000) * width;
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const y = ((state >>> 0) / 0x100000000) * height;
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const size = (state >>> 0) / 0x100000000 > 0.9 ? 1.05 : 0.62;
    path +=
      'M' +
      x.toFixed(1) +
      ' ' +
      y.toFixed(1) +
      'h' +
      size +
      'v' +
      size +
      'h-' +
      size +
      'Z';
  }

  return path;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const styles = StyleSheet.create({
  blackCanvas: {
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  opaque: {opacity: 1},
});
