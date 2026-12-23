import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import Animated, {useAnimatedStyle, withTiming} from 'react-native-reanimated';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {
  BackArrowIcon,
  EyeIcon,
  HamburgerMenuIcon,
  InfoIcon,
  SearchIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {MusicVisualEffectsLayer} from '@/features/visuals/components/MusicVisualEffectsLayer';
import {
  normalizeVisualEffectType,
  VISUAL_EFFECT_OPTIONS,
} from '@/features/visuals/utils/lyricsEnergy';
import {SynchronizedLyricsView} from '../components/SynchronizedLyricsView';
import {
  FULLSCREEN_STYLE_CYCLE,
  FullScreenPresentationStyle,
  getFullScreenStyleLabel,
  normalizeFullScreenStyle,
  switchLyricsDisplayMode,
  SYNC_MODE_CYCLE,
} from '../synchronization/lyricsModeController';

type Props = NativeStackScreenProps<RootStackParamList, 'FullScreenLyrics'>;

const CONTROLS_HIDE_DELAY_MS = 3000;

const STYLE_DISPLAY_NAMES: Record<FullScreenPresentationStyle, string> = {
  poster: 'Poster',
  apple_music: 'Apple',
  orbit: 'Orbit',
  minimal_centered: 'Minimal',
  fullscreen_immersive: 'Immersive',
  active_word: 'Focus',
  chat_messages: 'Chat',
};

export const FullScreenLyricsScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();

  const sessionTitle = useMusicStore(s => s.session?.title);
  const sessionArtist = useMusicStore(s => s.session?.artist);
  const document = useLyricsStore(s => s.document);
  const isLoading = useLyricsStore(s => s.isLoading);
  const error = useLyricsStore(s => s.error);
  const lyricsStyle = useSettingsStore(s => s.lyricsStyle);
  const presentation = useSettingsStore(s => s.lyricsPresentation);
  const displayMode = useSettingsStore(s => s.lyricsDisplayMode);
  const visualEffectTypeRaw = useSettingsStore(s => s.visualEffects.effectType);
  const homeControlsAutoHide = useSettingsStore(s => s.homeControlsAutoHide);
  const homeControlsAutoHideMs = useSettingsStore(s => s.homeControlsAutoHideMs);
  const updateSettings = useSettingsStore(s => s.updateSettings);
  const updateVisualEffects = useSettingsStore(s => s.updateVisualEffects);
  const regenerateRandomBackground = useSettingsStore(s => s.regenerateRandomBackground);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lyricsModeExpanded, setLyricsModeExpanded] = useState(false);
  const [visualModeExpanded, setVisualModeExpanded] = useState(false);

  const controlsVisibleRef = useRef(true);
  const menuOpenRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTouchPokeMsRef = useRef(0);

  controlsVisibleRef.current = controlsVisible;
  menuOpenRef.current = menuOpen;

  const effectivePresentation = normalizeFullScreenStyle(presentation);
  const styleLabel = getFullScreenStyleLabel(effectivePresentation);
  const activeVisualEffect = normalizeVisualEffectType(visualEffectTypeRaw);
  const activeVisualOption =
    VISUAL_EFFECT_OPTIONS.find(o => o.id === activeVisualEffect) ??
    VISUAL_EFFECT_OPTIONS[VISUAL_EFFECT_OPTIONS.length - 1]!;

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hideDelayMs = homeControlsAutoHideMs || CONTROLS_HIDE_DELAY_MS;

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (!homeControlsAutoHide || menuOpenRef.current) return;
    hideTimerRef.current = setTimeout(() => {
      if (!menuOpenRef.current) {
        controlsVisibleRef.current = false;
        setControlsVisible(false);
      }
      hideTimerRef.current = null;
    }, hideDelayMs);
  }, [clearHideTimer, hideDelayMs, homeControlsAutoHide]);

  const handleUserInteraction = useCallback(
    (throttled = false) => {
      const now = Date.now();
      if (throttled && now - lastTouchPokeMsRef.current < 400) {
        return;
      }
      lastTouchPokeMsRef.current = now;
      if (!controlsVisibleRef.current) {
        controlsVisibleRef.current = true;
        setControlsVisible(true);
      }
      scheduleHide();
    },
    [scheduleHide],
  );

  useEffect(() => {
    scheduleHide();
    return clearHideTimer;
  }, [scheduleHide, clearHideTimer]);

  useEffect(() => {
    if (menuOpen) {
      clearHideTimer();
      if (!controlsVisibleRef.current) {
        controlsVisibleRef.current = true;
        setControlsVisible(true);
      }
    } else {
      scheduleHide();
    }
  }, [menuOpen, clearHideTimer, scheduleHide]);

  const controlsAnimatedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(controlsVisible ? 1 : 0, {duration: 220}),
    transform: [{translateY: withTiming(controlsVisible ? 0 : -12, {duration: 220})}],
  }));

  const chromeBackdropColor =
    theme.mode === 'light' ? 'rgba(248, 250, 252, 0.86)' : 'rgba(0, 0, 0, 0.62)';

  const closeMenu = useCallback(() => {
    menuOpenRef.current = false;
    setMenuOpen(false);
  }, []);

  return (
    <View
      style={[styles.container, {backgroundColor: theme.background}]}
      onStartShouldSetResponderCapture={() => {
        handleUserInteraction(false);
        return false;
      }}
      onMoveShouldSetResponderCapture={() => {
        handleUserInteraction(true);
        return false;
      }}>
      <MusicVisualEffectsLayer variant="fullscreen" />

      <View style={styles.lyricsCanvas}>
        <SynchronizedLyricsView
          document={document}
          styleSettings={lyricsStyle}
          presentation={effectivePresentation}
          displayMode={document?.syncLevel === 'plain' ? 'line' : displayMode}
          isLoading={isLoading && !document}
          error={error}
        />
      </View>

      <Animated.View
        testID="fullscreen-lyrics-controls"
        pointerEvents={controlsVisible ? 'auto' : 'none'}
        style={[
          styles.controlsOverlay,
          {
            backgroundColor: chromeBackdropColor,
            paddingTop: Math.max(spacing.md, insets.top + 6),
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
          controlsAnimatedStyle,
        ]}>
        <View style={styles.header}>
          <Pressable
            testID="fullscreen-lyrics-back"
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={12}
            onPress={() => {
              closeMenu();
              navigation.goBack();
            }}
            style={styles.iconButton}>
            <BackArrowIcon size={21} color={theme.textPrimary} />
          </Pressable>

          <View style={styles.trackMeta}>
            <Text style={[styles.title, {color: theme.textPrimary}]} numberOfLines={1}>
              {sessionTitle || document?.title || 'Lyrics'}
            </Text>
            <Text style={[styles.artist, {color: theme.textSecondary}]} numberOfLines={1}>
              {sessionArtist || document?.artist || ''}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              testID="fullscreen-lyrics-details"
              accessibilityRole="button"
              accessibilityLabel="Current Song Lyrics Details"
              hitSlop={10}
              onPress={() => {
                closeMenu();
                handleUserInteraction(false);
                navigation.navigate('LyricsDetails');
              }}
              style={styles.iconButton}>
              <InfoIcon size={19} color={theme.textPrimary} />
            </Pressable>

            <Pressable
              testID="fullscreen-lyrics-search"
              accessibilityRole="button"
              accessibilityLabel="Search lyrics"
              hitSlop={10}
              onPress={() => {
                closeMenu();
                handleUserInteraction(false);
                navigation.navigate('LyricsSearch');
              }}
              style={styles.iconButton}>
              <SearchIcon size={19} color={theme.accent} />
            </Pressable>

            <Pressable
              testID="fullscreen-lyrics-menu"
              accessibilityRole="button"
              accessibilityLabel="Lyrics menu"
              hitSlop={10}
              onPress={() => {
                handleUserInteraction(false);
                setMenuOpen(prev => !prev);
              }}
              style={[
                styles.iconButton,
                menuOpen && {
                  backgroundColor:
                    theme.mode === 'light'
                      ? 'rgba(0,0,0,0.08)'
                      : 'rgba(255,255,255,0.12)',
                },
              ]}>
              <HamburgerMenuIcon size={20} color={theme.textPrimary} />
            </Pressable>
          </View>
        </View>
      </Animated.View>

      {menuOpen ? (
        <View style={styles.menuRoot} pointerEvents="box-none">
          <Pressable
            testID="fullscreen-menu-backdrop"
            style={styles.menuBackdrop}
            onPress={closeMenu}
          />
          <View
            testID="fullscreen-menu-drawer"
            style={[
              styles.menuCard,
              {
                top: Math.max(58, insets.top + 46),
                right: Math.max(14, insets.right + 12),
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
                  closeMenu();
                  navigation.navigate('LyricsAnimationStudio');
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
                  closeMenu();
                  navigation.navigate('LyricsDetails');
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
                  closeMenu();
                  navigation.navigate('SettingsHub');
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
                  <Text style={[styles.expanderBadge, {color: theme.accent}]}>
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
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  lyricsCanvas: {flex: 1},
  controlsOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    paddingBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    gap: 10,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackMeta: {flex: 1, alignItems: 'center'},
  title: {fontSize: 15, fontWeight: '800'},
  artist: {fontSize: 11, fontWeight: '600'},
  headerActions: {flexDirection: 'row', alignItems: 'center', gap: 6},
  menuRoot: {...StyleSheet.absoluteFillObject, zIndex: 20},
  menuBackdrop: {...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.42)'},
  menuCard: {
    position: 'absolute',
    width: 300,
    maxHeight: '78%',
    borderRadius: 18,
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
    borderRadius: 10,
  },
  menuItemLeft: {flexDirection: 'row', alignItems: 'center', gap: 10},
  menuGlyph: {fontSize: 15, fontWeight: '800', width: 18, textAlign: 'center'},
  menuItemText: {fontSize: 14, fontWeight: '700'},
  menuChevron: {fontSize: 16, fontWeight: '700'},
  menuDivider: {height: StyleSheet.hairlineWidth, marginVertical: 4, marginHorizontal: 6},
  expanderRight: {flexDirection: 'row', alignItems: 'center', gap: 6},
  expanderBadge: {fontSize: 11, fontWeight: '800', letterSpacing: 0.4},
  expanderBody: {borderRadius: 12, padding: 10, marginHorizontal: 4, marginBottom: 4},
  subGroupLabel: {fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginBottom: 6},
  chipWrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  menuChip: {paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1},
  menuChipText: {fontSize: 11, fontWeight: '800', letterSpacing: 0.3},
});
