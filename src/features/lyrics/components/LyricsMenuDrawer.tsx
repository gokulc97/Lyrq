import React, {useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {EyeIcon} from '@/core/components/LyricsIcons';
import {useTheme} from '@/core/theme/ThemeContext';
import {
  normalizeVisualEffectType,
  VISUAL_EFFECT_OPTIONS,
} from '@/features/visuals/utils/lyricsEnergy';
import {
  FULLSCREEN_STYLE_CYCLE,
  FullScreenPresentationStyle,
  getFullScreenStyleLabel,
  normalizeFullScreenStyle,
  normalizePresentationDisplayMode,
  switchLyricsDisplayMode,
  SYNC_MODE_CYCLE,
} from '../synchronization/lyricsModeController';

const STYLE_DISPLAY_NAMES: Record<FullScreenPresentationStyle, string> = {
  poster: 'Poster',
  apple_music: 'Apple',
  orbit: 'Orbit',
  fisheye: 'Fisheye',
  fisheye_visual: 'Fisheye Visual',
  minimal_centered: 'Minimal',
  fullscreen_immersive: 'Immersive',
  active_word: 'Focus',
  chat_messages: 'Chat',
};

interface LyricsMenuDrawerProps {
  visible: boolean;
  onClose: () => void;
  topOffset: number;
  rightOffset: number;
  onNavigateStudio: () => void;
  onNavigateDetails: () => void;
  onNavigateSettings: () => void;
}

/**
 * Shared full-screen lyrics options menu (Studio, Lyrics Info, Settings, Lyrics Mode
 * LINE/WORD/SYLLABLE + Style, Background Visuals) used by expanded lyrics on Home and FullScreenLyrics.
 */
export const LyricsMenuDrawer: React.FC<LyricsMenuDrawerProps> = ({
  visible,
  onClose,
  topOffset,
  rightOffset,
  onNavigateStudio,
  onNavigateDetails,
  onNavigateSettings,
}) => {
  const theme = useTheme();
  const presentation = useSettingsStore(s => s.lyricsPresentation);
  const rawDisplayMode = useSettingsStore(s => s.lyricsDisplayMode);
  const visualEffectTypeRaw = useSettingsStore(s => s.visualEffects.effectType);
  const updateSettings = useSettingsStore(s => s.updateSettings);
  const updateVisualEffects = useSettingsStore(s => s.updateVisualEffects);
  const regenerateRandomBackground = useSettingsStore(s => s.regenerateRandomBackground);

  const [lyricsModeExpanded, setLyricsModeExpanded] = useState(false);
  const [visualModeExpanded, setVisualModeExpanded] = useState(false);

  if (!visible) return null;

  const displayMode = normalizePresentationDisplayMode(rawDisplayMode);
  const effectivePresentation = normalizeFullScreenStyle(presentation);
  const styleLabel = getFullScreenStyleLabel(effectivePresentation);
  const activeVisualEffect = normalizeVisualEffectType(visualEffectTypeRaw);
  const activeVisualOption =
    VISUAL_EFFECT_OPTIONS.find(o => o.id === activeVisualEffect) ??
    VISUAL_EFFECT_OPTIONS[VISUAL_EFFECT_OPTIONS.length - 1]!;

  return (
    <View style={styles.menuRoot} pointerEvents="box-none">
      <Pressable
        testID="fullscreen-menu-backdrop"
        style={styles.menuBackdrop}
        onPress={onClose}
      />
      <View
        testID="fullscreen-menu-drawer"
        style={[
          styles.menuCard,
          {
            top: topOffset,
            right: rightOffset,
            backgroundColor: theme.surface,
            borderColor: theme.cardBorder,
          },
        ]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.menuScrollContent}>
          <Pressable
            testID="fullscreen-menu-studio"
            accessibilityRole="button"
            accessibilityLabel="Lyrics Animation Studio"
            onPress={() => {
              onClose();
              onNavigateStudio();
            }}
            style={styles.menuItemRow}>
            <View style={styles.menuItemLeft}>
              <Text style={[styles.menuGlyph, {color: theme.accent}]}>✦</Text>
              <Text style={[styles.menuItemText, {color: theme.textPrimary}]}>
                Studio
              </Text>
            </View>
            <Text style={[styles.menuChevron, {color: theme.textMuted}]}>›</Text>
          </Pressable>

          <Pressable
            testID="fullscreen-lyrics-info-eye"
            accessibilityRole="button"
            accessibilityLabel="Lyrics Information"
            onPress={() => {
              onClose();
              onNavigateDetails();
            }}
            style={styles.menuItemRow}>
            <View style={styles.menuItemLeft}>
              <EyeIcon size={17} color={theme.textPrimary} />
              <Text style={[styles.menuItemText, {color: theme.textPrimary}]}>
                Lyrics Info
              </Text>
            </View>
            <Text style={[styles.menuChevron, {color: theme.textMuted}]}>›</Text>
          </Pressable>

          <Pressable
            testID="fullscreen-menu-settings"
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={() => {
              onClose();
              onNavigateSettings();
            }}
            style={styles.menuItemRow}>
            <View style={styles.menuItemLeft}>
              <Text style={[styles.menuGlyph, {color: theme.textSecondary}]}>⚙</Text>
              <Text style={[styles.menuItemText, {color: theme.textPrimary}]}>
                Settings
              </Text>
            </View>
            <Text style={[styles.menuChevron, {color: theme.textMuted}]}>›</Text>
          </Pressable>

          <View style={[styles.menuDivider, {backgroundColor: theme.cardBorder}]} />

          <Pressable
            testID="fullscreen-menu-lyrics-mode-expander"
            accessibilityRole="button"
            accessibilityLabel="Lyrics Mode Selection"
            onPress={() => setLyricsModeExpanded(prev => !prev)}
            style={styles.menuItemRow}>
            <View style={styles.menuItemLeft}>
              <Text style={[styles.menuGlyph, {color: theme.accent}]}>♪</Text>
              <Text style={[styles.menuItemText, {color: theme.textPrimary}]}>
                Lyrics Mode
              </Text>
            </View>
            <View style={styles.expanderRight}>
              <Text numberOfLines={2} style={[styles.expanderBadge, {color: theme.accent}]}>
                {displayMode.toUpperCase()} · {styleLabel}
              </Text>
              <Text style={[styles.menuChevron, {color: theme.textSecondary}]}>
                {lyricsModeExpanded ? '▾' : '▸'}
              </Text>
            </View>
          </Pressable>

          {lyricsModeExpanded ? (
            <View
              testID="fullscreen-menu-lyrics-mode-content"
              style={[styles.expanderBody, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={[styles.subGroupLabel, {color: theme.textMuted}]}>
                SYNC LEVEL
              </Text>
              <View style={styles.chipWrap}>
                {SYNC_MODE_CYCLE.map(modeId => {
                  const active = displayMode === modeId;
                  return (
                    <Pressable
                      key={modeId}
                      testID={`menu-sync-mode-${modeId}`}
                      accessibilityRole="button"
                      onPress={() => switchLyricsDisplayMode(modeId)}
                      style={[
                        styles.menuChip,
                        {
                          backgroundColor: active ? theme.accent : theme.surface,
                          borderColor: active ? theme.accent : theme.cardBorder,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.menuChipText,
                          {color: active ? theme.onAccent : theme.textPrimary},
                        ]}>
                        {modeId.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.subGroupLabel, {color: theme.textMuted, marginTop: 8}]}>
                LYRICS STYLE
              </Text>
              <View style={styles.chipWrap}>
                {FULLSCREEN_STYLE_CYCLE.map(styleId => {
                  const active = effectivePresentation === styleId;
                  return (
                    <Pressable
                      key={styleId}
                      testID={`menu-style-${styleId}`}
                      accessibilityRole="button"
                      onPress={() => updateSettings({lyricsPresentation: styleId})}
                      style={[
                        styles.menuChip,
                        {
                          backgroundColor: active ? theme.accent : theme.surface,
                          borderColor: active ? theme.accent : theme.cardBorder,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.menuChipText,
                          {color: active ? theme.onAccent : theme.textPrimary},
                        ]}>
                        {STYLE_DISPLAY_NAMES[styleId]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <Pressable
            testID="fullscreen-menu-visual-mode-expander"
            accessibilityRole="button"
            accessibilityLabel="Visual Mode Selection"
            onPress={() => setVisualModeExpanded(prev => !prev)}
            style={styles.menuItemRow}>
            <View style={styles.menuItemLeft}>
              <Text style={[styles.menuGlyph, {color: theme.accent}]}>◈</Text>
              <Text style={[styles.menuItemText, {color: theme.textPrimary}]}>
                Background Visuals
              </Text>
            </View>
            <View style={styles.expanderRight}>
              <Text style={[styles.expanderBadge, {color: theme.textSecondary}]}>
                {activeVisualOption.label}
              </Text>
              <Text style={[styles.menuChevron, {color: theme.textSecondary}]}>
                {visualModeExpanded ? '▾' : '▸'}
              </Text>
            </View>
          </Pressable>

          {visualModeExpanded ? (
            <View
              testID="fullscreen-menu-visual-mode-content"
              style={[styles.expanderBody, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={[styles.subGroupLabel, {color: theme.textMuted}]}>
                BACKGROUND VISUAL
              </Text>
              <View style={styles.chipWrap}>
                {VISUAL_EFFECT_OPTIONS.map(opt => {
                  const active = activeVisualEffect === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      testID={`menu-visual-${opt.id}`}
                      accessibilityRole="button"
                      onPress={() =>
                        opt.id === 'random'
                          ? regenerateRandomBackground()
                          : updateVisualEffects({effectType: opt.id})
                      }
                      style={[
                        styles.menuChip,
                        {
                          backgroundColor: active ? theme.accent : theme.surface,
                          borderColor: active ? theme.accent : theme.cardBorder,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.menuChipText,
                          {color: active ? theme.onAccent : theme.textPrimary},
                        ]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  menuRoot: {...StyleSheet.absoluteFillObject, zIndex: 25},
  menuBackdrop: {...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.42)'},
  menuCard: {
    position: 'absolute',
    width: 300,
    maxHeight: '78%',
    borderRadius: 0,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuScrollContent: {paddingVertical: 8, paddingHorizontal: 10, gap: 4},
  menuItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 0,
  },
  menuItemLeft: {flexDirection: 'row', alignItems: 'center', gap: 10},
  menuGlyph: {fontSize: 15, fontWeight: '800', width: 18, textAlign: 'center'},
  menuItemText: {fontSize: 14, fontWeight: '700'},
  menuChevron: {fontSize: 16, fontWeight: '700'},
  menuDivider: {height: StyleSheet.hairlineWidth, marginVertical: 4, marginHorizontal: 6},
  expanderRight: {flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, marginLeft: 6},
  expanderBadge: {fontSize: 11, fontWeight: '800', letterSpacing: 0.4, textAlign: 'right', flexShrink: 1},
  expanderBody: {borderRadius: 0, padding: 10, marginHorizontal: 4, marginBottom: 4},
  subGroupLabel: {fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginBottom: 6},
  chipWrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  menuChip: {paddingHorizontal: 10, paddingVertical: 6, borderRadius: 0, borderWidth: 1},
  menuChipText: {fontSize: 11, fontWeight: '800', letterSpacing: 0.3},
});
