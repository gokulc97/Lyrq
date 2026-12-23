import React from 'react';
import {Pressable, StyleSheet, Text} from 'react-native';
import {useTheme} from '@/core/theme/ThemeContext';
import {LyricsDisplayMode} from '@/core/types';
import {
  cycleNextSyncMode,
  normalizePresentationDisplayMode,
  switchLyricsDisplayMode,
} from '../synchronization/lyricsModeController';

interface SyncLevelSelectorProps {
  mode: LyricsDisplayMode;
  compact?: boolean;
  onChange?: (nextMode: LyricsDisplayMode) => void;
}

/**
 * Shared single text-style synchronization mode toggle for display views.
 * Shows only the currently selected mode and cycles cleanly:
 * LINE -> WORD -> SYLLABLE -> LINE
 */
export const SyncLevelSelector: React.FC<SyncLevelSelectorProps> = ({
  mode,
  compact = false,
  onChange,
}) => {
  const theme = useTheme();
  const displayLabel = normalizePresentationDisplayMode(mode).toUpperCase();

  const handlePress = () => {
    const next = cycleNextSyncMode(mode);
    if (onChange) {
      onChange(next);
    } else {
      switchLyricsDisplayMode(next);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Lyrics synchronization mode"
      accessibilityValue={{text: displayLabel}}
      hitSlop={10}
      onPress={handlePress}
      style={styles.toggle}>
      <Text
        style={[
          compact ? styles.textCompact : styles.textRegular,
          {color: theme.accent},
        ]}>
        {displayLabel}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  toggle: {
    paddingVertical: 3,
    paddingHorizontal: 2,
  },
  textCompact: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  textRegular: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
});
