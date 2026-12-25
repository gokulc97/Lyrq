import {isPlaybackAdvancing} from '../synchronization/lyricsPlaybackSynchronizer';
import React, {useMemo} from 'react';
import {Platform, requireNativeComponent, StyleSheet, UIManager, View, ViewProps} from 'react-native';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useTheme} from '@/core/theme/ThemeContext';
import type {CanvasPresentation, LyricsStyleSettings} from '@/core/types';
import type {OrbitCue} from '../synchronization/orbitCues';

interface OrbitNativeProps extends ViewProps {
  presentation: CanvasPresentation;
  syllableMode: boolean;
  cues: OrbitCue[];
  lineMode: boolean;
  fontSize: number;
  fontFamily?: string;
  darkText: boolean;
  playbackSnapshot: number[];
}

const name = 'LyrqOrbitView';
const NativeOrbit = Platform.OS === 'android' && UIManager.getViewManagerConfig?.(name)
  ? requireNativeComponent<OrbitNativeProps>(name) : null;

export const hasOrbitRenderer = Boolean(NativeOrbit);

interface Props {
  presentation?: CanvasPresentation;
  syllableMode?: boolean;
  cues: OrbitCue[];
  lineMode: boolean;
  styleSettings: LyricsStyleSettings;
}

export function OrbitLyricsView({cues, lineMode, styleSettings, presentation = 'orbit', syllableMode = false}: Props) {
  const session = useMusicStore(s => s.session);
  const offset = useSettingsStore(s => s.lyricsSyncOffsetMs);
  const theme = useTheme();
  const solid = useSettingsStore(s => s.visualEffects.enabled && s.visualEffects.effectType === 'solid_color');
  const position = useLyricsStore(s => session ? 0 : s.lastPositionMs);
  // A single clock anchor drives the native animation on Android.
  // Keep a negative offset intact until after elapsed playback is added.
  const snapshot = useMemo(() => session
    ? [session.positionMs + offset, session.updatedAt, isPlaybackAdvancing(session) ? 1 : 0, session.playbackSpeed || 1]
    : [position, 0, 0, 1], [session, offset, position]);

  if (!NativeOrbit) return null;
  return (
    <View pointerEvents="none" style={styles.canvas}>
      <NativeOrbit
        testID={`${presentation}-lyrics`}
        presentation={presentation}
        syllableMode={syllableMode}
        style={styles.canvas}
        accessible
        cues={cues}
        lineMode={lineMode}
        fontSize={styleSettings.fontSize}
        fontFamily={theme.appFontFamily}
        darkText={solid && theme.isLight}
        playbackSnapshot={snapshot}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {flex: 1, overflow: 'hidden'},
});
