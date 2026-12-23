import React, {useMemo} from 'react';
import {Image, Platform, requireNativeComponent, StyleSheet, UIManager, View, ViewProps} from 'react-native';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useTheme} from '@/core/theme/ThemeContext';
import type {LyricsStyleSettings} from '@/core/types';
import type {OrbitCue} from '../synchronization/orbitCues';
import {resolveLyricsFontFamily} from '../synchronization/lyricsFontResolver';

interface OrbitNativeProps extends ViewProps {
  cues: OrbitCue[];
  lineMode: boolean;
  fontSize: number;
  fontFamily?: string;
  playbackSnapshot: number[];
}

const name = 'LyrqOrbitView';
const NativeOrbit = Platform.OS === 'android' && UIManager.getViewManagerConfig?.(name)
  ? requireNativeComponent<OrbitNativeProps>(name) : null;

export const hasOrbitRenderer = Boolean(NativeOrbit);

interface Props {
  cues: OrbitCue[];
  lineMode: boolean;
  styleSettings: LyricsStyleSettings;
}

export function OrbitLyricsView({cues, lineMode, styleSettings}: Props) {
  const session = useMusicStore(s => s.session);
  const offset = useSettingsStore(s => s.lyricsSyncOffsetMs);
  const fonts = useSettingsStore(s => s.customFonts);
  const albumBackdrop = useSettingsStore(s => s.visualEffects.enabled &&
    s.visualEffects.effectType === 'album_art_generated');
  const light = useTheme().mode === 'light';
  const position = useLyricsStore(s => session ? 0 : s.lastPositionMs);
  // A single clock anchor drives both the text and the stars on Android.
  // Keep a negative offset intact until after elapsed playback is added.
  const snapshot = useMemo(() => session
    ? [session.positionMs + offset, session.updatedAt, session.isPlaying ? 1 : 0, session.playbackSpeed || 1]
    : [position, 0, 0, 1], [session, offset, position]);

  if (!NativeOrbit) return null;
  return (
    <View pointerEvents="none" style={[styles.canvas, light && styles.dim]}>
      {albumBackdrop && session?.artworkUri ? (
        <Image accessible={false} source={{uri: session.artworkUri}} resizeMode="cover"
          style={[StyleSheet.absoluteFill, styles.art]} />
      ) : null}
      <NativeOrbit
        testID="orbit-lyrics"
        style={styles.canvas}
        accessible
        cues={cues}
        lineMode={lineMode}
        fontSize={styleSettings.fontSize}
        fontFamily={resolveLyricsFontFamily(styleSettings.fontFamily, undefined, undefined, fonts)}
        playbackSnapshot={snapshot}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {flex: 1, overflow: 'hidden'},
  dim: {backgroundColor: 'rgba(3,5,12,0.65)'},
  art: {opacity: 0.36},
});
