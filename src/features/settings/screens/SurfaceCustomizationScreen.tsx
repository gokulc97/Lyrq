import React from 'react';
import {Pressable, ScrollView, StyleSheet, Switch, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {LyricsSurfaceType, RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {BackArrowIcon} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {
  BaseSurfaceConfig,
  LyricsPresentationStyle,
  SurfaceBackgroundMode,
  SyncPreferenceMode,
} from '@/core/types';
import {
  getAllFontOptions,
  normalizeLyricsFontFamily,
  resolveLyricsFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {LyrqNative} from '@/native/android/LyrqNative';
import {permissionService} from '@/services/permissions/permissionService';

type Props = NativeStackScreenProps<RootStackParamList, 'SurfaceCustomization'>;

const SURFACE_TITLES: Record<LyricsSurfaceType, string> = {
  lockscreen: 'Lockscreen Lyrics',
  widget: 'Home Screen Widget',
  notification: 'Notification Panel Lyrics',
  floatingOverlay: 'Floating Lyrics Pill',
};

const BG_MODES: Array<{id: SurfaceBackgroundMode; label: string; desc: string}> = [
  {id: 'transparent', label: 'Transparent', desc: 'Translucent glass over wallpaper or screen'},
  {id: 'with_bg', label: 'With Background', desc: 'Rich gradient using song artwork & dark glow'},
  {id: 'solid_color', label: 'Solid Color', desc: 'Uses your Primary & Secondary Color Pair'},
];

const LOCKSCREEN_STYLES: Array<{id: LyricsPresentationStyle; label: string}> = [
  {id: 'poster', label: 'Poster'},
  {id: 'apple_music', label: 'Apple Scroll'},
  {id: 'orbit', label: 'Orbit'},
  {id: 'minimal_centered', label: 'Minimal'},
  {id: 'active_word', label: 'Focus Line'},
  {id: 'fullscreen_immersive', label: 'Immersive'},
  {id: 'chat_messages', label: 'Chat Style'},
];

const SYNC_LEVELS: Array<{id: SyncPreferenceMode; label: string}> = [
  {id: 'auto_best', label: 'Auto'},
  {id: 'line', label: 'Line'},
  {id: 'word', label: 'Word'},
  {id: 'syllable', label: 'Syllable'},
  {id: 'phoneme', label: 'Phoneme'},
];

export const SurfaceCustomizationScreen: React.FC<Props> = ({navigation, route}) => {
  const {surface} = route.params;
  const theme = useTheme();
  const insets = useSafeInsets();

  const surfaces = useSettingsStore(s => s.surfaces);
  const lyricsStyle = useSettingsStore(s => s.lyricsStyle);
  const customFonts = useSettingsStore(s => s.customFonts);
  const permissions = useSystemStore(s => s.permissions);

  const updateWidgetSurface = useSettingsStore(s => s.updateWidgetSurface);
  const updateLockscreenSurface = useSettingsStore(s => s.updateLockscreenSurface);
  const updateNotificationSurface = useSettingsStore(s => s.updateNotificationSurface);
  const updateFloatingOverlaySurface = useSettingsStore(s => s.updateFloatingOverlaySurface);

  const current = surfaces[surface];
  const updateCurrent = (patch: Partial<BaseSurfaceConfig>) => {
    switch (surface) {
      case 'widget':
        updateWidgetSurface(patch);
        break;
      case 'lockscreen':
        updateLockscreenSurface(patch);
        break;
      case 'notification':
        updateNotificationSurface(patch);
        break;
      case 'floatingOverlay':
        updateFloatingOverlaySurface(patch);
        break;
    }
  };

  const fontOptions = getAllFontOptions(customFonts);
  const activeLyricsFontId = normalizeLyricsFontFamily(lyricsStyle.fontFamily, customFonts);
  const activeLyricsFontLabel =
    fontOptions.find(f => f.id === activeLyricsFontId)?.shortLabel ?? 'Poppins';
  const resolvedLyricsFont = resolveLyricsFontFamily(
    activeLyricsFontId,
    'Under the moonlight',
    'en',
    customFonts,
  );

  const previewBg =
    current.backgroundMode === 'transparent'
      ? 'rgba(15, 18, 28, 0.52)'
      : current.backgroundMode === 'solid_color'
      ? theme.primaryColor
      : '#091224';
  const previewText =
    current.backgroundMode === 'solid_color' ? theme.secondaryColor : '#FFFFFF';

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
        <Text style={{color: theme.textSecondary, fontWeight: '700'}}>Lyrics Settings</Text>
      </Pressable>

      <Text style={[styles.heading, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
        {SURFACE_TITLES[surface]}
      </Text>

      {/* Live Preview */}
      <View style={[styles.previewBox, {backgroundColor: previewBg, borderColor: theme.cardBorder}]}>
        <Text style={{color: previewText, opacity: 0.65, fontSize: 10, fontWeight: '800'}}>
          LIVE PREVIEW · {current.backgroundMode.replace('_', ' ').toUpperCase()} · {activeLyricsFontLabel}
        </Text>
        <Text
          style={{
            color: previewText,
            fontSize: Math.min(26, Math.max(14, current.fontSize)),
            fontFamily: resolvedLyricsFont,
            textAlign: 'center',
          }}>
          Under the moonlight
        </Text>
        <Text
          style={{
            color: previewText,
            opacity: 0.65,
            fontSize: Math.max(11, current.fontSize * 0.72),
            fontFamily: resolvedLyricsFont,
            textAlign: 'center',
          }}>
          Every lyric glows in sync
        </Text>
      </View>

      {/* Enable & Audio Playback Rule */}
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={styles.rowBetween}>
          <Text style={{color: theme.textPrimary, fontWeight: '800'}}>Enable {SURFACE_TITLES[surface]}</Text>
          <Switch value={current.enabled} onValueChange={enabled => updateCurrent({enabled})} />
        </View>
        <View style={styles.rowBetween}>
          <View style={{flex: 1, paddingRight: 10}}>
            <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Only When Audio Is Playing</Text>
            <Text style={{color: theme.textSecondary, fontSize: 11}}>
              Automatically hides lyrics when music pauses or stops
            </Text>
          </View>
          <Switch
            value={current.onlyWhilePlaying}
            onValueChange={onlyWhilePlaying => updateCurrent({onlyWhilePlaying})}
          />
        </View>
      </View>

      {/* Background Style */}
      <Text style={[styles.section, {color: theme.textMuted}]}>BACKGROUND STYLE</Text>
      <View style={styles.bgList}>
        {BG_MODES.map(mode => {
          const active = current.backgroundMode === mode.id;
          return (
            <Pressable
              key={mode.id}
              testID={`surface-bg-${mode.id}`}
              onPress={() => updateCurrent({backgroundMode: mode.id})}
              style={[
                styles.bgOption,
                {
                  backgroundColor: active ? theme.surfaceElevated : theme.surface,
                  borderColor: active ? theme.accent : theme.cardBorder,
                },
              ]}>
              <Text style={{color: active ? theme.accent : theme.textPrimary, fontWeight: '800', fontSize: 14}}>
                {mode.label}
              </Text>
              <Text style={{color: theme.textSecondary, fontSize: 11}}>{mode.desc}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Typography & Opacity */}
      <Text style={[styles.section, {color: theme.textMuted}]}>TEXT SIZE & OPACITY</Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={styles.rowBetween}>
          <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
            Font Size: {current.fontSize}px
          </Text>
          <View style={styles.stepRow}>
            <Pressable
              onPress={() => updateCurrent({fontSize: Math.max(12, current.fontSize - 1)})}
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>-</Text>
            </Pressable>
            <Pressable
              onPress={() => updateCurrent({fontSize: Math.min(36, current.fontSize + 1)})}
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>+</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.rowBetween}>
          <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
            Background Opacity: {Math.round(current.backgroundOpacity * 100)}%
          </Text>
          <View style={styles.stepRow}>
            <Pressable
              onPress={() =>
                updateCurrent({
                  backgroundOpacity: Math.max(0.2, Number((current.backgroundOpacity - 0.1).toFixed(2))),
                })
              }
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>-</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                updateCurrent({
                  backgroundOpacity: Math.min(1, Number((current.backgroundOpacity + 0.1).toFixed(2))),
                })
              }
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>+</Text>
            </Pressable>
          </View>
        </View>

        <Pressable onPress={() => navigation.navigate('LyricsAnimationStudio')}>
          <Text style={{color: theme.accent, fontSize: 12, fontWeight: '800'}}>
            Lyrics Font: {activeLyricsFontLabel} (Change in Animation Studio →)
          </Text>
        </Pressable>
      </View>

      {/* Surface-Specific Controls */}
      {surface === 'lockscreen' ? (
        <>
          <Text style={[styles.section, {color: theme.textMuted}]}>LOCKSCREEN STYLE & BEHAVIOR</Text>
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '800'}}>
              LOCK SCREEN STYLE
            </Text>
            <Text style={{color: theme.textSecondary, fontSize: 12}}>
              Set a separate look here. Choosing a style in the player will update all displays again.
            </Text>
            <View style={styles.chipWrap}>
              {LOCKSCREEN_STYLES.map(st => {
                const active = surfaces.lockscreen.presentation === st.id;
                return (
                  <Pressable
                    key={st.id}
                    onPress={() => updateLockscreenSurface({presentation: st.id})}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceElevated,
                        borderColor: active ? theme.accent : theme.cardBorder,
                      },
                    ]}>
                    <Text style={{color: active ? theme.onAccent : theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
                      {st.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '800'}}>
              LOCKSCREEN SYNC MODE
            </Text>
            <View style={styles.chipWrap}>
              {SYNC_LEVELS.map(lvl => {
                const active = surfaces.lockscreen.displayMode === lvl.id;
                return (
                  <Pressable
                    key={lvl.id}
                    onPress={() => updateLockscreenSurface({displayMode: lvl.id})}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceElevated,
                        borderColor: active ? theme.accent : theme.cardBorder,
                      },
                    ]}>
                    <Text style={{color: active ? theme.onAccent : theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
                      {lvl.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.rowBetween}>
              <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Auto-Show When Locked</Text>
              <Switch
                value={surfaces.lockscreen.autoShowOnLock}
                onValueChange={autoShowOnLock => updateLockscreenSurface({autoShowOnLock})}
              />
            </View>

            <View style={styles.rowBetween}>
              <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Show Song Title Header</Text>
              <Switch
                value={surfaces.lockscreen.showTrackHeader}
                onValueChange={showTrackHeader => updateLockscreenSurface({showTrackHeader})}
              />
            </View>

            <Pressable
              onPress={() => LyrqNative.openLockscreenLyricsPreview()}
              style={[styles.actionBtn, {backgroundColor: theme.accent}]}>
              <Text style={{color: theme.onAccent, fontWeight: '800'}}>
                Preview Lockscreen Lyrics Now
              </Text>
            </Pressable>
          </View>
        </>
      ) : null}

      {surface === 'widget' ? (
        <>
          <Text style={[styles.section, {color: theme.textMuted}]}>WIDGET OPTIONS</Text>
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.rowBetween}>
              <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Show Track Header</Text>
              <Switch
                value={surfaces.widget.showTrackHeader}
                onValueChange={showTrackHeader => updateWidgetSurface({showTrackHeader})}
              />
            </View>
            <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '800'}}>LINES SHOWN</Text>
            <View style={styles.chipWrap}>
              {([1, 2, 3] as const).map(cnt => {
                const active = surfaces.widget.linesCount === cnt;
                return (
                  <Pressable
                    key={cnt}
                    onPress={() => updateWidgetSurface({linesCount: cnt})}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceElevated,
                        borderColor: active ? theme.accent : theme.cardBorder,
                      },
                    ]}>
                    <Text style={{color: active ? theme.onAccent : theme.textPrimary, fontWeight: '800'}}>
                      {cnt} {cnt === 1 ? 'Line' : 'Lines'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              onPress={() => LyrqNative.refreshWidgets()}
              style={[styles.actionBtn, {backgroundColor: theme.accent}]}>
              <Text style={{color: theme.onAccent, fontWeight: '800'}}>Refresh Home Widgets</Text>
            </Pressable>
          </View>
        </>
      ) : null}

      {surface === 'notification' ? (
        <>
          <Text style={[styles.section, {color: theme.textMuted}]}>NOTIFICATION OPTIONS</Text>
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            <View style={styles.rowBetween}>
              <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Show Next Lyric Line</Text>
              <Switch
                value={surfaces.notification.showNextLine}
                onValueChange={showNextLine => updateNotificationSurface({showNextLine})}
              />
            </View>
            <View style={styles.rowBetween}>
              <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Show Play/Pause Controls</Text>
              <Switch
                value={surfaces.notification.showPlaybackControls}
                onValueChange={showPlaybackControls => updateNotificationSurface({showPlaybackControls})}
              />
            </View>
          </View>
        </>
      ) : null}

      {surface === 'floatingOverlay' ? (
        <>
          <Text style={[styles.section, {color: theme.textMuted}]}>FLOATING PILL OPTIONS</Text>
          <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
            {!permissions.overlayPermission ? (
              <Pressable
                onPress={() => permissionService.openOverlaySettings()}
                style={[styles.actionBtn, {backgroundColor: theme.warning}]}>
                <Text style={{color: '#000000', fontWeight: '800'}}>
                  Grant Display Over Other Apps Permission
                </Text>
              </Pressable>
            ) : null}
            <View style={styles.rowBetween}>
              <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Compact Pill Layout</Text>
              <Switch
                value={surfaces.floatingOverlay.compactPill}
                onValueChange={compactPill => updateFloatingOverlaySurface({compactPill})}
              />
            </View>
            <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '800'}}>LINES SHOWN</Text>
            <View style={styles.chipWrap}>
              {([1, 2] as const).map(cnt => {
                const active = surfaces.floatingOverlay.linesCount === cnt;
                return (
                  <Pressable
                    key={cnt}
                    onPress={() => updateFloatingOverlaySurface({linesCount: cnt})}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceElevated,
                        borderColor: active ? theme.accent : theme.cardBorder,
                      },
                    ]}>
                    <Text style={{color: active ? theme.onAccent : theme.textPrimary, fontWeight: '800'}}>
                      {cnt} {cnt === 1 ? 'Line' : 'Lines'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  backBtn: {flexDirection: 'row', alignItems: 'center', gap: 4},
  heading: {fontSize: 26, fontWeight: '900'},
  section: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 6},
  previewBox: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 6,
  },
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 12},
  rowBetween: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  bgList: {gap: 8},
  bgOption: {borderWidth: 1, borderRadius: radii.md, padding: 12, gap: 2},
  stepRow: {flexDirection: 'row', gap: 8},
  stepBtn: {paddingHorizontal: 13, paddingVertical: 6, borderRadius: 8},
  chipWrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 7},
  actionBtn: {borderRadius: radii.pill, paddingVertical: 12, alignItems: 'center'},
});
