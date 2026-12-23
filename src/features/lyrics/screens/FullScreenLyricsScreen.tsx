import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import Animated, {useAnimatedStyle, withTiming} from 'react-native-reanimated';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {
  BackArrowIcon,
  HamburgerMenuIcon,
  InfoIcon,
  SearchIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {MusicVisualEffectsLayer} from '@/features/visuals/components/MusicVisualEffectsLayer';
import {LyricsMenuDrawer} from '../components/LyricsMenuDrawer';
import {SynchronizedLyricsView} from '../components/SynchronizedLyricsView';
import {
  normalizeFullScreenStyle,
  normalizePresentationDisplayMode,
} from '../synchronization/lyricsModeController';

type Props = NativeStackScreenProps<RootStackParamList, 'FullScreenLyrics'>;

const CONTROLS_HIDE_DELAY_MS = 3000;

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
  const rawDisplayMode = useSettingsStore(s => s.lyricsDisplayMode);
  const homeControlsAutoHide = useSettingsStore(s => s.homeControlsAutoHide);
  const homeControlsAutoHideMs = useSettingsStore(s => s.homeControlsAutoHideMs);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  const controlsVisibleRef = useRef(true);
  const menuOpenRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTouchPokeMsRef = useRef(0);

  controlsVisibleRef.current = controlsVisible;
  menuOpenRef.current = menuOpen;

  const effectivePresentation = normalizeFullScreenStyle(presentation);
  const displayMode = normalizePresentationDisplayMode(rawDisplayMode);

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

      <LyricsMenuDrawer
        visible={menuOpen}
        onClose={closeMenu}
        topOffset={Math.max(58, insets.top + 46)}
        rightOffset={Math.max(14, insets.right + 12)}
        onNavigateStudio={() => navigation.navigate('LyricsAnimationStudio')}
        onNavigateDetails={() => navigation.navigate('LyricsDetails')}
        onNavigateSettings={() => navigation.navigate('SettingsHub')}
      />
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
});
