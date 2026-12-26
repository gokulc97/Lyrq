import React from 'react';
import {Pressable, ScrollView, StyleSheet, Switch, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {LyricsSurfaceType, RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {hexWithAlpha} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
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
import {
  BOXY_MONO_FONT,
  BoxyCard,
  BoxyScreenHeader,
  BoxySectionHeader,
  BoxyStepperButtons,
  boxySwitchProps,
} from '../components/BoxySettingsPrimitives';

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
  {id: 'fisheye', label: 'Fisheye'},
  {id: 'fisheye_visual', label: 'Fisheye Visual'},
  {id: 'minimal_centered', label: 'Minimal'},
  {id: 'active_word', label: 'Focus Line'},
  {id: 'fullscreen_immersive', label: 'Immersive'},
  {id: 'chat_messages', label: 'Chat Style'},
  {id: 'chat_motion', label: 'Chat Motion'},
];

const SYNC_LEVELS: Array<{id: SyncPreferenceMode; label: string}> = [
  {id: 'auto_best', label: 'Auto'},
  {id: 'line', label: 'Line'},
  {id: 'word', label: 'Word'},
  {id: 'syllable', label: 'Syllable'},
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
      <BoxyScreenHeader
        theme={theme}
        title={SURFACE_TITLES[surface]}
        backLabel="Lyrics"
        onBack={() => navigation.goBack()}
      />

      <View
        style={[
          styles.previewBox,
          {backgroundColor: previewBg, borderColor: theme.accent},
        ]}>
        <Text
          style={{
            color: previewText,
            opacity: 0.72,
            fontFamily: BOXY_MONO_FONT,
            fontSize: 10,
            fontWeight: '800',
            letterSpacing: 1.2,
          }}>
          LIVE PREVIEW · {current.backgroundMode.replace('_', ' ').toUpperCase()} · {activeLyricsFontLabel.toUpperCase()}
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

      <BoxyCard theme={theme}>
        <View style={styles.rowBetween}>
          <Text style={[styles.rowTitleBold, {color: theme.textPrimary}]}>
            Enable {SURFACE_TITLES[surface]}
          </Text>
          <Switch
            value={current.enabled}
            onValueChange={enabled => updateCurrent({enabled})}
            {...boxySwitchProps(theme, current.enabled)}
          />
        </View>
        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />
        <View style={styles.rowBetween}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Only When Audio Is Playing
            </Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              Automatically hides lyrics when music pauses or stops
            </Text>
          </View>
          <Switch
            value={current.onlyWhilePlaying}
            onValueChange={onlyWhilePlaying => updateCurrent({onlyWhilePlaying})}
            {...boxySwitchProps(theme, current.onlyWhilePlaying)}
          />
        </View>
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Background Style" withDivider />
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
                  backgroundColor: active
                    ? hexWithAlpha(theme.accent, 0.08)
                    : theme.surface,
                  borderColor: active ? theme.accent : theme.cardBorder,
                  borderWidth: active ? 1.5 : 1,
                },
              ]}>
              <Text
                style={{
                  color: active ? theme.accent : theme.textPrimary,
                  fontWeight: '800',
                  fontSize: 14,
                }}>
                {mode.label}
              </Text>
              <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
                {mode.desc}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <BoxySectionHeader theme={theme} label="Text Size & Opacity" withDivider />
      <BoxyCard theme={theme}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>Font Size</Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              {current.fontSize}px
            </Text>
          </View>
          <BoxyStepperButtons
            theme={theme}
            onDecrement={() =>
              updateCurrent({fontSize: Math.max(12, current.fontSize - 1)})
            }
            onIncrement={() =>
              updateCurrent({fontSize: Math.min(36, current.fontSize + 1)})
            }
          />
        </View>

        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

        <View style={styles.rowBetween}>
          <View>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Background Opacity
            </Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              {Math.round(current.backgroundOpacity * 100)}%
            </Text>
          </View>
          <BoxyStepperButtons
            theme={theme}
            onDecrement={() =>
              updateCurrent({
                backgroundOpacity: Math.max(
                  0.2,
                  Number((current.backgroundOpacity - 0.1).toFixed(2)),
                ),
              })
            }
            onIncrement={() =>
              updateCurrent({
                backgroundOpacity: Math.min(
                  1,
                  Number((current.backgroundOpacity + 0.1).toFixed(2)),
                ),
              })
            }
          />
        </View>

        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

        <Pressable onPress={() => navigation.navigate('LyricsAnimationStudio')}>
          <Text
            style={{
              color: theme.accent,
              fontFamily: BOXY_MONO_FONT,
              fontSize: 11.5,
              fontWeight: '800',
            }}>
            LYRICS FONT: {activeLyricsFontLabel.toUpperCase()} (EDIT IN ANIMATION STUDIO →)
          </Text>
        </Pressable>
      </BoxyCard>

      {surface === 'lockscreen' ? (
        <>
          <BoxySectionHeader theme={theme} label="Lockscreen Style & Behavior" withDivider />
          <BoxyCard theme={theme}>
            <Text style={[styles.fieldTag, {color: theme.textSecondary}]}>
              LYRICS SHOW STYLE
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
                    <Text
                      style={{
                        color: active ? theme.onAccent : theme.textPrimary,
                        fontFamily: BOXY_MONO_FONT,
                        fontSize: 11.5,
                        fontWeight: '800',
                      }}>
                      {st.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

            <Text style={[styles.fieldTag, {color: theme.textSecondary}]}>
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
                    <Text
                      style={{
                        color: active ? theme.onAccent : theme.textPrimary,
                        fontFamily: BOXY_MONO_FONT,
                        fontSize: 11.5,
                        fontWeight: '800',
                      }}>
                      {lvl.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

            <View style={styles.rowBetween}>
              <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
                Auto-Show When Locked
              </Text>
              <Switch
                value={surfaces.lockscreen.autoShowOnLock}
                onValueChange={autoShowOnLock => updateLockscreenSurface({autoShowOnLock})}
                {...boxySwitchProps(theme, surfaces.lockscreen.autoShowOnLock)}
              />
            </View>

            <View style={styles.rowBetween}>
              <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
                Show Song Title Header
              </Text>
              <Switch
                value={surfaces.lockscreen.showTrackHeader}
                onValueChange={showTrackHeader => updateLockscreenSurface({showTrackHeader})}
                {...boxySwitchProps(theme, surfaces.lockscreen.showTrackHeader)}
              />
            </View>

            <Pressable
              onPress={() => LyrqNative.openLockscreenLyricsPreview()}
              style={[styles.actionBtn, {backgroundColor: theme.accent}]}>
              <Text style={[styles.actionBtnText, {color: theme.onAccent}]}>
                PREVIEW LOCKSCREEN LYRICS NOW
              </Text>
            </Pressable>
          </BoxyCard>
        </>
      ) : null}

      {surface === 'widget' ? (
        <>
          <BoxySectionHeader theme={theme} label="Widget Options" withDivider />
          <BoxyCard theme={theme}>
            <View style={styles.rowBetween}>
              <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
                Show Track Header
              </Text>
              <Switch
                value={surfaces.widget.showTrackHeader}
                onValueChange={showTrackHeader => updateWidgetSurface({showTrackHeader})}
                {...boxySwitchProps(theme, surfaces.widget.showTrackHeader)}
              />
            </View>
            <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />
            <Text style={[styles.fieldTag, {color: theme.textSecondary}]}>
              LINES SHOWN
            </Text>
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
                    <Text
                      style={{
                        color: active ? theme.onAccent : theme.textPrimary,
                        fontFamily: BOXY_MONO_FONT,
                        fontWeight: '800',
                        fontSize: 12,
                      }}>
                      {cnt} {cnt === 1 ? 'Line' : 'Lines'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              onPress={() => LyrqNative.refreshWidgets()}
              style={[styles.actionBtn, {backgroundColor: theme.accent}]}>
              <Text style={[styles.actionBtnText, {color: theme.onAccent}]}>
                REFRESH HOME WIDGETS
              </Text>
            </Pressable>
          </BoxyCard>
        </>
      ) : null}

      {surface === 'notification' ? (
        <>
          <BoxySectionHeader theme={theme} label="Notification Options" withDivider />
          <BoxyCard theme={theme}>
            <View style={styles.rowBetween}>
              <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
                Show Next Lyric Line
              </Text>
              <Switch
                value={surfaces.notification.showNextLine}
                onValueChange={showNextLine => updateNotificationSurface({showNextLine})}
                {...boxySwitchProps(theme, surfaces.notification.showNextLine)}
              />
            </View>
            <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />
            <View style={styles.rowBetween}>
              <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
                Show Play/Pause Controls
              </Text>
              <Switch
                value={surfaces.notification.showPlaybackControls}
                onValueChange={showPlaybackControls =>
                  updateNotificationSurface({showPlaybackControls})
                }
                {...boxySwitchProps(theme, surfaces.notification.showPlaybackControls)}
              />
            </View>
          </BoxyCard>
        </>
      ) : null}

      {surface === 'floatingOverlay' ? (
        <>
          <BoxySectionHeader theme={theme} label="Floating Pill Options" withDivider />
          <BoxyCard theme={theme}>
            {!permissions.overlayPermission ? (
              <Pressable
                onPress={() => permissionService.openOverlaySettings()}
                style={[styles.actionBtn, {backgroundColor: theme.warning}]}>
                <Text style={[styles.actionBtnText, {color: '#000000'}]}>
                  GRANT DISPLAY OVER OTHER APPS PERMISSION
                </Text>
              </Pressable>
            ) : null}
            <View style={styles.rowBetween}>
              <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
                Compact Pill Layout
              </Text>
              <Switch
                value={surfaces.floatingOverlay.compactPill}
                onValueChange={compactPill => updateFloatingOverlaySurface({compactPill})}
                {...boxySwitchProps(theme, surfaces.floatingOverlay.compactPill)}
              />
            </View>
            <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />
            <Text style={[styles.fieldTag, {color: theme.textSecondary}]}>
              LINES SHOWN
            </Text>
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
                    <Text
                      style={{
                        color: active ? theme.onAccent : theme.textPrimary,
                        fontFamily: BOXY_MONO_FONT,
                        fontWeight: '800',
                        fontSize: 12,
                      }}>
                      {cnt} {cnt === 1 ? 'Line' : 'Lines'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </BoxyCard>
        </>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  previewBox: {
    borderRadius: 0,
    borderWidth: 1,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  toggleTextCol: {flex: 1, gap: 2},
  rowTitleBold: {fontWeight: '800', fontSize: 15},
  rowTitle: {fontWeight: '700', fontSize: 14},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 11, lineHeight: 16},
  hairline: {height: 1, width: '100%'},
  bgList: {gap: 8},
  bgOption: {borderRadius: 0, padding: 13, gap: 3},
  fieldTag: {
    fontFamily: BOXY_MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  chipWrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  actionBtn: {borderRadius: 0, paddingVertical: 13, alignItems: 'center'},
  actionBtnText: {
    fontFamily: BOXY_MONO_FONT,
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 1,
  },
});
