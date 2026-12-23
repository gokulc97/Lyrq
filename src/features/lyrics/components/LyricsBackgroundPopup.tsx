import React from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useTheme} from '@/core/theme/ThemeContext';
import {MusicVisualEffectsLayer} from '@/features/visuals/components/MusicVisualEffectsLayer';
import {
  normalizeVisualEffectType,
  VISUAL_EFFECT_OPTIONS,
} from '@/features/visuals/utils/lyricsEnergy';

interface LyricsBackgroundPopupProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Compact quick-settings popup opened from the Home Player's Typography/Studio icon.
 * Displays Lyrics Background presets with live mini previews and a bottom Lyrics Text Size control.
 */
export const LyricsBackgroundPopup: React.FC<LyricsBackgroundPopupProps> = ({
  visible,
  onClose,
}) => {
  const theme = useTheme();
  const lyricsStyle = useSettingsStore(s => s.lyricsStyle);
  const visualEffects = useSettingsStore(s => s.visualEffects);
  const updateLyricsStyle = useSettingsStore(s => s.updateLyricsStyle);
  const updateVisualEffects = useSettingsStore(s => s.updateVisualEffects);
  const regenerateRandomBackground = useSettingsStore(s => s.regenerateRandomBackground);

  if (!visible) return null;

  const activeEffect = normalizeVisualEffectType(visualEffects.effectType);

  return (
    <View
      testID="home-bg-studio-popup"
      style={[
        styles.popup,
        {
          backgroundColor: theme.surface,
          borderColor: theme.cardBorder,
        },
      ]}>
      <View style={styles.headerRow}>
        <Text style={[styles.heading, {color: theme.textMuted}]}>
          LYRICS BACKGROUND SETTINGS
        </Text>
        <Pressable
          testID="home-bg-studio-close"
          accessibilityRole="button"
          accessibilityLabel="Close background settings"
          hitSlop={10}
          onPress={onClose}
          style={[styles.closeBtn, {borderColor: theme.cardBorder}]}>
          <Text style={[styles.closeText, {color: theme.textSecondary}]}>✕</Text>
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.gridScroll}
        contentContainerStyle={styles.grid}>
        {VISUAL_EFFECT_OPTIONS.map(ef => {
          const active = activeEffect === ef.id;
          return (
            <Pressable
              key={ef.id}
              testID={`home-bg-effect-${ef.id}`}
              accessibilityRole="button"
              accessibilityState={{selected: active}}
              onPress={() =>
                ef.id === 'random'
                  ? regenerateRandomBackground()
                  : updateVisualEffects({effectType: ef.id})
              }
              style={[
                styles.optionCard,
                {
                  backgroundColor: theme.background,
                  borderColor: active ? theme.accent : theme.cardBorder,
                  borderWidth: active ? 2 : 1,
                },
              ]}>
              <View style={styles.thumb}>
                <MusicVisualEffectsLayer
                  variant="card"
                  previewEffectType={ef.id}
                  forceEnable
                />
                <Text
                  style={[
                    styles.thumbText,
                    ef.id === 'solid_color' ? {color: theme.textPrimary} : null,
                  ]}>
                  Aa
                </Text>
              </View>
              <View style={styles.optionFooter}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.optionLabel,
                    {color: active ? theme.accent : theme.textPrimary},
                  ]}>
                  {ef.label}
                </Text>
                {ef.id === 'random' && active ? (
                  <Text style={[styles.cycleHint, {color: theme.accent}]}>↻</Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={[styles.sizeRow, {borderTopColor: theme.cardBorder}]}>
        <View>
          <Text style={[styles.sizeLabel, {color: theme.textPrimary}]}>
            Lyrics Text Size
          </Text>
          <Text
            testID="home-bg-studio-fontsize-value"
            style={[styles.sizeValue, {color: theme.accent}]}>
            {lyricsStyle.fontSize}px
          </Text>
        </View>
        <View style={styles.stepperRow}>
          <Pressable
            testID="home-bg-studio-fontsize-dec"
            accessibilityRole="button"
            accessibilityLabel="Decrease lyrics text size"
            onPress={() =>
              updateLyricsStyle({fontSize: Math.max(18, lyricsStyle.fontSize - 2)})
            }
            style={[
              styles.stepBtn,
              {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
            ]}>
            <Text style={[styles.stepBtnText, {color: theme.textPrimary}]}>-</Text>
          </Pressable>
          <Pressable
            testID="home-bg-studio-fontsize-inc"
            accessibilityRole="button"
            accessibilityLabel="Increase lyrics text size"
            onPress={() =>
              updateLyricsStyle({fontSize: Math.min(46, lyricsStyle.fontSize + 2)})
            }
            style={[
              styles.stepBtn,
              {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder},
            ]}>
            <Text style={[styles.stepBtnText, {color: theme.textPrimary}]}>+</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  popup: {
    borderWidth: 1,
    padding: 10,
    gap: 10,
    elevation: 12,
    maxHeight: 330,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  closeBtn: {
    width: 24,
    height: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  gridScroll: {
    maxHeight: 206,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  optionCard: {
    width: '31%',
    minWidth: 92,
    flexGrow: 1,
    padding: 6,
    gap: 5,
  },
  thumb: {
    height: 44,
    backgroundColor: '#000000',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  optionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  optionLabel: {
    fontSize: 11,
    fontWeight: '800',
    flexShrink: 1,
  },
  cycleHint: {
    fontSize: 12,
    fontWeight: '900',
  },
  sizeRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sizeLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  sizeValue: {
    fontSize: 11,
    fontWeight: '800',
    marginTop: 1,
  },
  stepperRow: {
    flexDirection: 'row',
    gap: 8,
  },
  stepBtn: {
    borderWidth: 1,
    minWidth: 38,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 16,
    fontWeight: '900',
  },
});
