import React from 'react';
import {Pressable, ScrollView, StyleSheet, Switch, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {LyricsSurfaceType, RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {
  BackArrowIcon,
  LockIcon,
  NotificationIcon,
  OverlayIcon,
  WidgetIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';

type Props = NativeStackScreenProps<RootStackParamList, 'LyricsSettings'>;

const BG_LABELS: Record<string, string> = {
  transparent: 'Transparent',
  with_bg: 'With Background',
  solid_color: 'Solid Color',
};

export const LyricsSettingsScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();

  const surfaces = useSettingsStore(s => s.surfaces);
  const autoLyricsSearch = useSettingsStore(s => s.autoLyricsSearch);
  const foregroundServiceEnabled = useSettingsStore(s => s.foregroundServiceEnabled);
  const preferredSyncMode = useSettingsStore(s => s.preferredSyncMode);
  const homeControlsAutoHide = useSettingsStore(s => s.homeControlsAutoHide);
  const homeControlsAutoHideMs = useSettingsStore(s => s.homeControlsAutoHideMs);
  const updateSettings = useSettingsStore(s => s.updateSettings);
  const updateSurfaces = useSettingsStore(s => s.updateSurfaces);
  const updateWidgetSurface = useSettingsStore(s => s.updateWidgetSurface);
  const updateLockscreenSurface = useSettingsStore(s => s.updateLockscreenSurface);
  const updateNotificationSurface = useSettingsStore(s => s.updateNotificationSurface);
  const updateFloatingOverlaySurface = useSettingsStore(s => s.updateFloatingOverlaySurface);

  const openSurface = (surface: LyricsSurfaceType) => {
    navigation.navigate('SurfaceCustomization', {surface});
  };

  return (
    <ScrollView
      style={[styles.container, {backgroundColor: theme.background}]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(42, insets.top + 12),
          paddingBottom: Math.max(40, insets.bottom + 20),
          paddingLeft: Math.max(spacing.lg, insets.left + spacing.md),
          paddingRight: Math.max(spacing.lg, insets.right + spacing.md),
        },
      ]}>
      <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
        <BackArrowIcon size={20} color={theme.textPrimary} />
        <Text style={{color: theme.textSecondary, fontWeight: '700'}}>Settings</Text>
      </Pressable>

      <Text style={[styles.heading, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
        Lyrics Settings
      </Text>

      <Text style={[styles.section, {color: theme.textMuted}]}>
        ANDROID LYRICS SURFACES (ONLY WHILE AUDIO PLAYS)
      </Text>

      {/* Lockscreen Lyrics */}
      <SurfaceRowCard
        icon={<LockIcon size={19} color={theme.accent} />}
        title="Lockscreen Lyrics"
        subtitle={`${BG_LABELS[surfaces.lockscreen.backgroundMode]} · ${surfaces.lockscreen.presentation.replace('_', ' ')} · Tap to customize`}
        enabled={surfaces.lockscreen.enabled}
        onToggle={enabled => updateLockscreenSurface({enabled})}
        onPress={() => openSurface('lockscreen')}
      />

      {/* Notification Panel Lyrics */}
      <SurfaceRowCard
        icon={<NotificationIcon size={19} color={theme.accent} />}
        title="Notification Panel Lyrics"
        subtitle={`${BG_LABELS[surfaces.notification.backgroundMode]} · Live line updates · Tap to customize`}
        enabled={surfaces.notification.enabled}
        onToggle={enabled => updateNotificationSurface({enabled})}
        onPress={() => openSurface('notification')}
      />

      {/* Home Screen Widget */}
      <SurfaceRowCard
        icon={<WidgetIcon size={19} color={theme.accent} />}
        title="Home Screen Widget"
        subtitle={`${BG_LABELS[surfaces.widget.backgroundMode]} · ${surfaces.widget.linesCount} lines · Tap to customize`}
        enabled={surfaces.widget.enabled}
        onToggle={enabled => updateWidgetSurface({enabled})}
        onPress={() => openSurface('widget')}
      />

      {/* Floating Lyrics Pill Overlay */}
      <SurfaceRowCard
        icon={<OverlayIcon size={19} color={theme.accent} />}
        title="Floating Lyrics Pill (Overlay)"
        subtitle={`${BG_LABELS[surfaces.floatingOverlay.backgroundMode]} · Draggable over apps · Tap to customize`}
        enabled={surfaces.floatingOverlay.enabled}
        onToggle={enabled => updateFloatingOverlaySurface({enabled})}
        onPress={() => openSurface('floatingOverlay')}
      />

      {/* In-App Behavior */}
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={styles.toggleRow}>
          <View style={{flex: 1, paddingRight: 10}}>
            <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
              In-App Auto-Rotate (Portrait & Landscape)
            </Text>
            <Text style={{color: theme.textSecondary, fontSize: 11}}>
              Allows seamless portrait and landscape lyrics display inside the app
            </Text>
          </View>
          <Switch
            value={surfaces.inAppAutoRotate}
            onValueChange={v => updateSurfaces({inAppAutoRotate: v})}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={{flex: 1, paddingRight: 10}}>
            <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
              Keep Screen Awake in App
            </Text>
          </View>
          <Switch
            value={surfaces.inAppKeepScreenAwake}
            onValueChange={v => updateSurfaces({inAppKeepScreenAwake: v})}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={{flex: 1, paddingRight: 10}}>
            <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
              Auto Search Lyrics When Song Plays
            </Text>
          </View>
          <Switch
            value={autoLyricsSearch}
            onValueChange={v => updateSettings({autoLyricsSearch: v})}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={{flex: 1, paddingRight: 10}}>
            <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
              Background Lyrics Service
            </Text>
            <Text style={{color: theme.textSecondary, fontSize: 11}}>
              Keeps Widget, Lockscreen, Notification & Overlay live when minimized
            </Text>
          </View>
          <Switch
            value={foregroundServiceEnabled}
            onValueChange={v => updateSettings({foregroundServiceEnabled: v})}
          />
        </View>
      </View>

      <Text style={[styles.section, {color: theme.textMuted}]}>
        HOME PAGE CONTROLS AUTO-HIDE
      </Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={styles.toggleRow}>
          <View style={{flex: 1, paddingRight: 10}}>
            <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
              Auto-hide lyrics controls
            </Text>
            <Text style={{color: theme.textSecondary, fontSize: 11}}>
              Tap the screen to show the style selector, lyrics details and expand button. Playback controls stay visible.
            </Text>
          </View>
          <Switch
            testID="home-controls-autohide-toggle"
            value={homeControlsAutoHide}
            onValueChange={v => updateSettings({homeControlsAutoHide: v})}
          />
        </View>

        {homeControlsAutoHide ? (
          <View style={styles.delayBlock}>
            <Text style={{color: theme.textPrimary, fontWeight: '700', fontSize: 13}}>
              Hide controls after {Math.round(homeControlsAutoHideMs / 1000)}s
            </Text>
            <View style={styles.delayRow}>
              {[2000, 3000, 5000, 8000, 10000].map(ms => {
                const selected = homeControlsAutoHideMs === ms;
                const sec = ms / 1000;
                return (
                  <Pressable
                    key={ms}
                    testID={`home-controls-delay-${sec}s`}
                    onPress={() => updateSettings({homeControlsAutoHideMs: ms})}
                    style={[
                      styles.delayChip,
                      {
                        backgroundColor: selected ? theme.accent : theme.surfaceElevated,
                        borderColor: selected ? theme.accent : theme.cardBorder,
                      },
                    ]}>
                    <Text
                      style={{
                        color: selected ? theme.onAccent : theme.textPrimary,
                        fontSize: 12,
                        fontWeight: '800',
                      }}>
                      {sec}s
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
      </View>

      <Text style={[styles.section, {color: theme.textMuted}]}>SEARCH, SYNC & STUDIO</Text>

      <NavRow
        title="Lyrics Search & History"
        subtitle="Multi-provider search, search history, downloads, source files & Master JSON export"
        onPress={() => navigation.navigate('LyricsSearch')}
      />

      <NavRow
        title="Lyrics Sync Settings"
        subtitle={`Preferred: ${preferredSyncMode.toUpperCase()} · Auto-select richest sync & Phoneme JSON conversion`}
        onPress={() => navigation.navigate('LyricsSyncSettings')}
      />

      <NavRow
        title="Music & Lyrics Sources"
        subtitle="Apple Music, Spotify, YouTube, YouTube Music, LRCLIB, LiriQo, NetEase & Custom APIs"
        onPress={() => navigation.navigate('MusicSources')}
      />

      <NavRow
        title="Lyrics Animation Studio"
        subtitle="Presentation styles, lyrics-only font selector, lyrics backgrounds & colors"
        onPress={() => navigation.navigate('LyricsAnimationStudio')}
      />
    </ScrollView>
  );
};

const SurfaceRowCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  onPress: () => void;
}> = ({icon, title, subtitle, enabled, onToggle, onPress}) => {
  const theme = useTheme();
  return (
    <View style={[styles.surfaceRow, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
      <Pressable onPress={onPress} style={styles.surfaceMain}>
        <View style={[styles.iconBox, {backgroundColor: theme.surfaceElevated}]}>{icon}</View>
        <View style={{flex: 1, gap: 2}}>
          <Text style={{color: theme.textPrimary, fontWeight: '800', fontSize: 15}}>{title}</Text>
          <Text style={{color: theme.textSecondary, fontSize: 11}} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
      </Pressable>
      <Switch value={enabled} onValueChange={onToggle} />
    </View>
  );
};

const NavRow: React.FC<{title: string; subtitle: string; onPress: () => void}> = ({
  title,
  subtitle,
  onPress,
}) => {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.navRow, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
      <View style={{flex: 1, gap: 2}}>
        <Text style={{color: theme.textPrimary, fontWeight: '800', fontSize: 15}}>{title}</Text>
        <Text style={{color: theme.textSecondary, fontSize: 12}}>{subtitle}</Text>
      </View>
      <Text style={{color: theme.textMuted, fontSize: 18, fontWeight: '700'}}>›</Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 11},
  backBtn: {flexDirection: 'row', alignItems: 'center', gap: 4},
  heading: {fontSize: 26, fontWeight: '900'},
  section: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 8},
  surfaceRow: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  surfaceMain: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12},
  iconBox: {width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center'},
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 14, marginTop: 4},
  toggleRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  delayBlock: {gap: 8},
  delayRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  delayChip: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  navRow: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
