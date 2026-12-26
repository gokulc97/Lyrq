import React from 'react';
import {Platform, requireNativeComponent, StyleSheet, UIManager, ViewProps} from 'react-native';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useTheme} from '@/core/theme/ThemeContext';
import type {LyricsDisplayMode, LyricsStyleSettings} from '@/core/types';
import type {LyricsDocument} from '../models/lyrics';
import {timedLyricsLines} from '../synchronization/nativeLyricsLines';
import {normalizePresentationDisplayMode} from '../synchronization/lyricsModeController';
import {useCanvasPlayback} from './OrbitLyricsView';

interface NativeProps extends ViewProps {
  lines: ReturnType<typeof timedLyricsLines>;
  artist: string;
  subtitle: string;
  durationMs: number;
  mode: string;
  fontFamily?: string;
  fontSize: number;
  darkText: boolean;
  playbackSnapshot: number[];
}

const name = 'LyrqChatMotionView';
const NativeMotion = Platform.OS === 'android' && UIManager.getViewManagerConfig?.(name)
  ? requireNativeComponent<NativeProps>(name) : null;

export const hasChatMotionRenderer = Boolean(NativeMotion);

interface Props {
  document: LyricsDocument;
  displayMode: LyricsDisplayMode;
  styleSettings: LyricsStyleSettings;
}

export function ChatMotionView({document, displayMode, styleSettings}: Props) {
  const snapshot = useCanvasPlayback();
  const duration = useMusicStore(s => s.session?.durationMs || document.durationMs || 0);
  const theme = useTheme();
  const solid = useSettingsStore(s => s.visualEffects.enabled && s.visualEffects.effectType === 'solid_color');
  if (!NativeMotion) return null;
  return (
    <NativeMotion testID="chat-motion-lyrics" accessible pointerEvents="none" style={styles.stage}
      lines={timedLyricsLines(document)}
      artist={document.artist} subtitle={document.album?.trim() || document.title}
      durationMs={duration}
      mode={normalizePresentationDisplayMode(displayMode)}
      fontFamily={theme.appFontFamily} fontSize={styleSettings.fontSize}
      darkText={solid && theme.isLight} playbackSnapshot={snapshot} />
  );
}

const styles = StyleSheet.create({stage: {flex: 1, overflow: 'hidden'}});
