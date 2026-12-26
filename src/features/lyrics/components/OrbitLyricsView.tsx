import type {LyricsDocument} from '../models/lyrics';
import {buildMusicGaps, findMusicGap, MusicGap} from '../synchronization/interlude';
import {WavingDots} from './WavingDots';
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
  presentation?: CanvasPresentation;
  syllableMode?: boolean;
  cues?: OrbitCue[];
  lineMode?: boolean;
  fontSize?: number;
  gapTiming?: number[];
  breakWindow?: [number, number, boolean];
  breakColor?: string;
  fontFamily?: string;
  darkText?: boolean;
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
  durationMs?: number;
  styleSettings: LyricsStyleSettings;
}

export function useMusicGap(doc: LyricsDocument | null, mode: 'line' | 'word' | 'chat' = 'line') {
  const minimum = useSettingsStore(s => mode === 'chat' ? 0 : s.musicGapMinimumMs);
  const duration = useMusicStore(s => s.session?.durationMs || doc?.durationMs || 0);
  const gaps = useMemo(() => buildMusicGaps(doc, minimum, mode === 'word', duration),
    [doc, minimum, mode, duration]);
  // Select the stable window, so playback ticks within a gap don't rerender the list.
  return useLyricsStore(s => findMusicGap(gaps, s.lastPositionMs));
}

export function useCanvasPlayback() {
  const session = useMusicStore(s => s.session);
  const offset = useSettingsStore(s => s.lyricsSyncOffsetMs);
  const position = useLyricsStore(s => session ? 0 : s.lastPositionMs);
  // A single clock anchor drives the native animation on Android.
  // Keep a negative offset intact until after elapsed playback is added.
  return useMemo(() => session
    ? [session.positionMs + offset, session.updatedAt, isPlaybackAdvancing(session) ? 1 : 0, session.playbackSpeed || 1]
    : [position, 0, 0, 1], [session, offset, position]);
}

export function MusicBreak({gap, chat = false, color}: {gap: MusicGap; chat?: boolean; color: string}) {
  const snapshot = useCanvasPlayback();
  const window = useMemo<[number, number, boolean]>(
    () => [gap.startMs, gap.endMs ?? Number.MAX_SAFE_INTEGER, chat], [gap, chat],
  );
  return (
    <View accessible pointerEvents="none"
      accessibilityLabel={chat ? 'Typing' : 'Instrumental'}
      testID={chat ? 'chat-typing-indicator' : 'music-pulse'}
      style={chat ? styles.typing : styles.wave}>
      {NativeOrbit ? (
        <NativeOrbit style={StyleSheet.absoluteFillObject} breakWindow={window}
          breakColor={color} playbackSnapshot={snapshot} />
      ) : chat ? (
        <WavingDots playing={snapshot[2] === 1} color={color} />
      ) : (
        [12, 22, 16, 36, 24, 28, 12].map((height, i) => (
          <View key={i} style={[styles.bar, {height, backgroundColor: color}]} />
        ))
      )}
    </View>
  );
}

export function OrbitLyricsView({cues, lineMode, durationMs, styleSettings, presentation = 'orbit', syllableMode = false}: Props) {
  const snapshot = useCanvasPlayback();
  const theme = useTheme();
  const solid = useSettingsStore(s => s.visualEffects.enabled && s.visualEffects.effectType === 'solid_color');
  const minimum = useSettingsStore(s => s.musicGapMinimumMs);
  const duration = useMusicStore(s => s.session?.durationMs || durationMs || 0);
  const gapTiming = useMemo(() => [minimum, duration], [minimum, duration]);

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
        gapTiming={gapTiming}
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
  typing: {width: 90, height: 54, alignSelf: 'flex-start', marginLeft: 12, justifyContent: 'center'},
  wave: {height: 64, width: '100%', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4},
  bar: {width: 6, borderRadius: 3},
});
