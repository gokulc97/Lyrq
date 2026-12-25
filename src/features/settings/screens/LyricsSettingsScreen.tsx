import React from 'react';
import {Pressable, ScrollView, StyleSheet, Switch, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {LyricsSurfaceType, RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {
  FontIcon,
  LockIcon,
  NotificationIcon,
  OverlayIcon,
  SearchIcon,
  SourcesIcon,
  SyncIcon,
  WidgetIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {hexWithAlpha} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {
  formatLyricsLanguageLabel,
  SUPPORTED_LYRICS_LANGUAGES,
} from '@/core/utils/syllabifier';
import {
  BOXY_MONO_FONT,
  BoxyCard,
  BoxyIconFrame,
  BoxyNavRow,
  BoxyScreenHeader,
  BoxySectionHeader,
  boxySwitchProps,
} from '../components/BoxySettingsPrimitives';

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
  const defaultLyricsLanguage = useSettingsStore(s => s.defaultLyricsLanguage);
  const preferredSyncMode = useSettingsStore(s => s.preferredSyncMode);
  const homeControlsAutoHide = useSettingsStore(s => s.homeControlsAutoHide);
  const homeControlsAutoHideMs = useSettingsStore(s => s.homeControlsAutoHideMs);
  const updateSettings = useSettingsStore(s => s.updateSettings);
  const musicGapMinimumMs = useSettingsStore(s => s.musicGapMinimumMs);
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
      <BoxyScreenHeader
        theme={theme}
        title="Lyrics"
        backLabel="Settings"
        onBack={() => navigation.goBack()}
        subtitle="Surfaces, display rules, sync engine & studio"
      />

      <BoxySectionHeader
        theme={theme}
        label="Android Lyrics Surfaces (While Audio Plays)"
      />

      <SurfaceRowCard
        theme={theme}
        icon={<LockIcon size={19} color={theme.accent} />}
        title="Lockscreen Lyrics"
        subtitle={`${BG_LABELS[surfaces.lockscreen.backgroundMode]} · ${surfaces.lockscreen.presentation.replace('_', ' ')} · Tap to edit`}
        enabled={surfaces.lockscreen.enabled}
        onToggle={enabled => updateLockscreenSurface({enabled})}
        onPress={() => openSurface('lockscreen')}
      />

      <SurfaceRowCard
        theme={theme}
        icon={<NotificationIcon size={19} color={theme.accent} />}
        title="Notification Panel Lyrics"
        subtitle={`${BG_LABELS[surfaces.notification.backgroundMode]} · Live line updates · Tap to edit`}
        enabled={surfaces.notification.enabled}
        onToggle={enabled => updateNotificationSurface({enabled})}
        onPress={() => openSurface('notification')}
      />

      <SurfaceRowCard
        theme={theme}
        icon={<WidgetIcon size={19} color={theme.accent} />}
        title="Home Screen Widget"
        subtitle={`${BG_LABELS[surfaces.widget.backgroundMode]} · ${surfaces.widget.linesCount} lines · Tap to edit`}
        enabled={surfaces.widget.enabled}
        onToggle={enabled => updateWidgetSurface({enabled})}
        onPress={() => openSurface('widget')}
      />

      <SurfaceRowCard
        theme={theme}
        icon={<OverlayIcon size={19} color={theme.accent} />}
        title="Floating Lyrics Pill"
        subtitle={`${BG_LABELS[surfaces.floatingOverlay.backgroundMode]} · Draggable overlay · Tap to edit`}
        enabled={surfaces.floatingOverlay.enabled}
        onToggle={enabled => updateFloatingOverlaySurface({enabled})}
        onPress={() => openSurface('floatingOverlay')}
      />

      <BoxySectionHeader theme={theme} label="In-App Behavior" withDivider />
      <BoxyCard theme={theme}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              In-App Auto-Rotate (Portrait & Landscape)
            </Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              Seamless orientation transitions inside Lyrq
            </Text>
          </View>
          <Switch
            value={surfaces.inAppAutoRotate}
            onValueChange={v => updateSurfaces({inAppAutoRotate: v})}
            {...boxySwitchProps(theme, surfaces.inAppAutoRotate)}
          />
        </View>

        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

        <View style={styles.toggleRow}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Keep Screen Awake in App
            </Text>
          </View>
          <Switch
            value={surfaces.inAppKeepScreenAwake}
            onValueChange={v => updateSurfaces({inAppKeepScreenAwake: v})}
            {...boxySwitchProps(theme, surfaces.inAppKeepScreenAwake)}
          />
        </View>

        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

        <View style={styles.toggleRow}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Auto Search Lyrics When Song Plays
            </Text>
          </View>
          <Switch
            value={autoLyricsSearch}
            onValueChange={v => updateSettings({autoLyricsSearch: v})}
            {...boxySwitchProps(theme, autoLyricsSearch)}
          />
        </View>

        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

        <View style={styles.toggleRow}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Background Lyrics Service
            </Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              Keeps Widget, Lockscreen, Notification & Overlay live
            </Text>
          </View>
          <Switch
            value={foregroundServiceEnabled}
            onValueChange={v => updateSettings({foregroundServiceEnabled: v})}
            {...boxySwitchProps(theme, foregroundServiceEnabled)}
          />
        </View>
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Home Controls Auto-Hide" withDivider />
      <BoxyCard theme={theme}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Auto-Hide Clickable Icons
            </Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              Hides Info, Studio, Settings & Expand after inactivity
            </Text>
          </View>
          <Switch
            testID="home-controls-autohide-toggle"
            value={homeControlsAutoHide}
            onValueChange={v => updateSettings({homeControlsAutoHide: v})}
            {...boxySwitchProps(theme, homeControlsAutoHide)}
          />
        </View>

        {homeControlsAutoHide ? (
          <View style={styles.delayBlock}>
            <Text style={[styles.monoSub, {color: theme.textPrimary, fontWeight: '800'}]}>
              HIDE AFTER: {Math.round(homeControlsAutoHideMs / 1000)}S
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
                        backgroundColor: selected
                          ? theme.accent
                          : hexWithAlpha(theme.textPrimary, 0.03),
                        borderColor: selected ? theme.accent : theme.cardBorder,
                      },
                    ]}>
                    <Text
                      style={{
                        color: selected ? theme.onAccent : theme.textPrimary,
                        fontFamily: BOXY_MONO_FONT,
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
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Instrumental Breaks" withDivider />
      <BoxyCard theme={theme}>
        <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
          Show the music wave for gaps longer than {musicGapMinimumMs / 1000}{' '}
          {musicGapMinimumMs === 1000 ? 'second' : 'seconds'}. Chat shows a typing bubble during every break.
        </Text>
        <View style={styles.delayRow}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(seconds => {
            const selected = musicGapMinimumMs === seconds * 1000;
            return (
              <Pressable
                key={seconds}
                testID={`music-gap-${seconds}s`}
                accessibilityRole="radio"
                accessibilityState={{selected}}
                accessibilityLabel={`${seconds} ${seconds === 1 ? 'second' : 'seconds'}`}
                onPress={() => updateSettings({musicGapMinimumMs: seconds * 1000})}
                style={[styles.delayChip, {
                  backgroundColor: selected ? theme.accent : hexWithAlpha(theme.textPrimary, 0.03),
                  borderColor: selected ? theme.accent : theme.cardBorder,
                }]}>
                <Text style={[styles.monoSub, {color: selected ? theme.onAccent : theme.textPrimary}]}>
                  {seconds}s
                </Text>
              </Pressable>
            );
          })}
        </View>
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Default Lyrics Language" withDivider />
      <BoxyCard theme={theme}>
        <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
          Active default:{' '}
          <Text style={{color: theme.accent, fontWeight: '800'}}>
            {formatLyricsLanguageLabel(defaultLyricsLanguage)}
          </Text>
          . Preferred when multiple languages exist for the same track.
        </Text>
        <View style={styles.delayRow}>
          {SUPPORTED_LYRICS_LANGUAGES.map(lang => {
            const active = defaultLyricsLanguage === lang.code;
            return (
              <Pressable
                key={lang.code}
                testID={`settings-default-lang-${lang.code}`}
                onPress={() => updateSettings({defaultLyricsLanguage: lang.code})}
                style={[
                  styles.delayChip,
                  {
                    backgroundColor: active
                      ? theme.accent
                      : hexWithAlpha(theme.textPrimary, 0.03),
                    borderColor: active ? theme.accent : theme.cardBorder,
                  },
                ]}>
                <Text
                  style={{
                    color: active ? theme.onAccent : theme.textPrimary,
                    fontFamily: BOXY_MONO_FONT,
                    fontSize: 11,
                    fontWeight: '800',
                  }}>
                  {lang.code.toUpperCase()} · {lang.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Search, Sync & Studio" withDivider />

      <BoxyNavRow
        theme={theme}
        icon={<SearchIcon size={18} color={theme.accent} />}
        title="Lyrics Search & History"
        subtitle="Multi-provider search, downloads, source files & Master JSON"
        onPress={() => navigation.navigate('LyricsSearch')}
      />

      <BoxyNavRow
        theme={theme}
        icon={<SyncIcon size={18} color={theme.accent} />}
        title="Lyrics Sync Settings"
        subtitle={`Preferred: ${preferredSyncMode.toUpperCase()} · Auto-best & Phoneme JSON`}
        onPress={() => navigation.navigate('LyricsSyncSettings')}
      />

      <BoxyNavRow
        theme={theme}
        icon={<SourcesIcon size={18} color={theme.accent} />}
        title="Music & Lyrics Sources"
        subtitle="Players, LRCLIB, LiriQo, NetEase & Custom APIs"
        onPress={() => navigation.navigate('MusicSources')}
      />

      <BoxyNavRow
        theme={theme}
        icon={<FontIcon size={18} color={theme.accent} />}
        title="Lyrics Animation Studio"
        subtitle="Presentation styles, lyrics font, backgrounds & colors"
        onPress={() => navigation.navigate('LyricsAnimationStudio')}
      />
    </ScrollView>
  );
};

const SurfaceRowCard: React.FC<{
  theme: ReturnType<typeof useTheme>;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  onPress: () => void;
}> = ({theme, icon, title, subtitle, enabled, onToggle, onPress}) => (
  <View
    style={[
      styles.surfaceRow,
      {backgroundColor: theme.surface, borderColor: theme.cardBorder},
    ]}>
    <Pressable onPress={onPress} style={styles.surfaceMain}>
      <BoxyIconFrame theme={theme} icon={icon} />
      <View style={styles.surfaceTextCol}>
        <Text
          style={{
            color: theme.textPrimary,
            fontWeight: '800',
            fontSize: 15,
            fontFamily: theme.appFontFamily,
          }}>
          {title}
        </Text>
        <Text style={[styles.monoSub, {color: theme.textSecondary}]} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
    <Switch
      value={enabled}
      onValueChange={onToggle}
      {...boxySwitchProps(theme, enabled)}
    />
  </View>
);

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 11},
  surfaceRow: {
    borderRadius: 0,
    borderWidth: 1,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  surfaceMain: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12},
  surfaceTextCol: {flex: 1, gap: 3},
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  toggleTextCol: {flex: 1, gap: 2},
  rowTitle: {fontWeight: '700', fontSize: 14},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 11, lineHeight: 16},
  hairline: {height: 1, width: '100%'},
  delayBlock: {gap: 8, marginTop: 4},
  delayRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  delayChip: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
});
