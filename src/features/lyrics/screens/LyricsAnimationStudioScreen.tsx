import React from 'react';
import {Pressable, ScrollView, StyleSheet, Switch, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {isCanvasPresentation, LyricsDisplayMode, LyricsPresentationStyle} from '@/core/types';
import {
  BOXY_MONO_FONT,
  BoxyCard,
  BoxyScreenHeader,
  BoxySectionHeader,
  BoxyStepperButtons,
  boxySwitchProps,
} from '@/features/settings/components/BoxySettingsPrimitives';
import {MusicVisualEffectsLayer} from '@/features/visuals/components/MusicVisualEffectsLayer';
import {
  normalizeVisualEffectType,
  VISUAL_EFFECT_OPTIONS,
} from '@/features/visuals/utils/lyricsEnergy';
import {SyncLevelSelector} from '../components/SyncLevelSelector';
import {
  DEFAULT_COMPLETED_COLOR_TOKEN,
  MODE_COLOR_LABELS,
  resolveLyricsColorsForMode,
} from '../synchronization/lyricsColorResolver';
import {
  getAllFontOptions,
  normalizeLyricsFontFamily,
  resolveLyricsFontFamily,
} from '../synchronization/lyricsFontResolver';

const PRESENTATION_MODES: Array<{
  id: LyricsPresentationStyle;
  label: string;
  desc: string;
}> = [
  {
    id: 'poster',
    label: 'Poster',
    desc: 'Follow each line in a bold band of color. Tap a verse to jump to it.',
  },
  {
    id: 'apple_music',
    label: 'Apple Music Inspired',
    desc: 'Follow each voice on its own side as the highlight flows through the words.',
  },
  {
    id: 'orbit',
    label: 'Orbit',
    desc: 'Lyrics fly through a field of stars. Choose Line for full lines or any finer timing for whole words.',
  },
  {
    id: 'fisheye',
    label: 'Fisheye',
    desc: 'Watch words or lines roll upward and magnify through the center. Text only.',
  },
  {
    id: 'fisheye_visual',
    label: 'Fisheye Visual',
    desc: 'The same lens motion with small icons beside matching words. Works offline.',
  },
  {
    id: 'minimal_centered',
    label: 'Minimal Lyrics',
    desc: 'A quiet, centered view without glow.',
  },
  {
    id: 'fullscreen_immersive',
    label: 'Immersive Visual',
    desc: 'Bright highlights over your chosen background.',
  },
  {
    id: 'active_word',
    label: 'Word Focus',
    desc: 'One word at a time with a syllable sweep.',
  },
  {
    id: 'chat_messages',
    label: 'Chat',
    desc: 'Lyrics arrive as messages. Chat bubbles also appear on your lock screen, widget and notification.',
  },
  {
    id: 'chat_motion',
    label: 'Chat Motion',
    desc: 'Lyrics arrive as animated replies, voice notes, maps, payment, cash and gradient cards. Choose Line, Word or Syllable.',
  },
];

const ACTIVE_COLOR_SWATCHES = ['#FFFFFF', '#FF5E7E', '#5EEAD4', '#38BDF8', '#F59E0B', '#A78BFA'];
const COMPLETED_COLOR_SWATCHES: Array<{id: string; label: string; previewColor: string}> = [
  {id: DEFAULT_COMPLETED_COLOR_TOKEN, label: 'Auto', previewColor: '#64748B'},
  {id: '#E2E8F0', label: 'Soft Silver', previewColor: '#E2E8F0'},
  {id: '#94A3B8', label: 'Slate', previewColor: '#94A3B8'},
  {id: '#5EEAD4', label: 'Mint', previewColor: '#5EEAD4'},
  {id: '#FDE68A', label: 'Amber', previewColor: '#FDE68A'},
  {id: '#FF5E7E', label: 'Rose', previewColor: '#FF5E7E'},
];

export const LyricsAnimationStudioScreen: React.FC<
  Partial<NativeStackScreenProps<RootStackParamList, 'LyricsAnimationStudio'>>
> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const presentation = useSettingsStore(s => s.lyricsPresentation);
  const displayMode = useSettingsStore(s => s.lyricsDisplayMode);
  const lyricsStyle = useSettingsStore(s => s.lyricsStyle);
  const appFamily = useSettingsStore(s => s.appFont.fontFamily);
  const customFonts = useSettingsStore(s => s.customFonts);
  const visualEffects = useSettingsStore(s => s.visualEffects);
  const syncOffsetMs = useSettingsStore(s => s.lyricsSyncOffsetMs);
  const artworkPrimary = useMusicStore(s => s.session?.artworkPrimaryColor);
  const artworkSecondary = useMusicStore(s => s.session?.artworkSecondaryColor);
  const updateSettings = useSettingsStore(s => s.updateSettings);
  const updateLyricsStyle = useSettingsStore(s => s.updateLyricsStyle);
  const updateVisualEffects = useSettingsStore(s => s.updateVisualEffects);
  const regenerateRandomBackground = useSettingsStore(s => s.regenerateRandomBackground);

  const activeEffectType = normalizeVisualEffectType(visualEffects.effectType);
  const activeEffectOption =
    VISUAL_EFFECT_OPTIONS.find(o => o.id === activeEffectType) ?? VISUAL_EFFECT_OPTIONS[0]!;
  const allFontOptions = getAllFontOptions(customFonts);
  const usesAppFont = isCanvasPresentation(presentation);
  const activeFontId = normalizeLyricsFontFamily(usesAppFont ? appFamily : lyricsStyle.fontFamily, customFonts);
  const activeFontOption =
    allFontOptions.find(o => o.id === activeFontId) ?? allFontOptions[0]!;
  const previewFont = resolveLyricsFontFamily(
    activeFontId,
    'Under the moonlight',
    'en',
    customFonts,
  );
  const labels = MODE_COLOR_LABELS[displayMode];
  const resolvedColors = resolveLyricsColorsForMode(
    lyricsStyle,
    displayMode,
    theme.mode === 'light',
    true,
    activeEffectType === 'solid_color' && !lyricsStyle.modeColors?.[displayMode]?.activeColor
      ? {enabled: true, textColor: theme.textPrimary}
      : undefined,
  );

  const updateCurrentModeColor = (patch: {activeColor?: string; completedColor?: string}) => {
    const prevAll = lyricsStyle.modeColors ?? {};
    const prevMode = prevAll[displayMode] ?? {};
    updateLyricsStyle({
      modeColors: {
        ...prevAll,
        [displayMode]: {
          ...prevMode,
          ...patch,
        },
      },
    });
  };

  const resetCurrentModeColors = () => {
    const prevAll = {...(lyricsStyle.modeColors ?? {})};
    delete prevAll[displayMode];
    updateLyricsStyle({modeColors: prevAll});
  };

  return (
    <ScrollView
      style={[styles.container, {backgroundColor: theme.background}]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(42, insets.top + 12),
          paddingBottom: Math.max(spacing.lg, insets.bottom + 20),
          paddingLeft: Math.max(spacing.lg, insets.left + spacing.md),
          paddingRight: Math.max(spacing.lg, insets.right + spacing.md),
        },
      ]}>
      <BoxyScreenHeader
        theme={theme}
        title="Lyrics Studio"
        backLabel="Back"
        subtitle="Presentation modes · timing colors · visuals"
        onBack={navigation ? () => navigation.goBack() : undefined}
      />

      <BoxySectionHeader theme={theme} label="PRESENTATION" />
      <View style={styles.list}>
        {PRESENTATION_MODES.map(m => {
          const active = presentation === m.id;
          return (
            <Pressable
              key={m.id}
              testID={`studio-mode-${m.id}`}
              onPress={() => updateSettings({lyricsPresentation: m.id})}
              style={[
                styles.modeCard,
                {
                  backgroundColor: active ? theme.surfaceElevated : theme.surface,
                  borderColor: active ? theme.accent : theme.cardBorder,
                  borderWidth: active ? 2 : 1,
                },
              ]}>
              <View style={styles.modeTitleRow}>
                <Text
                  style={{
                    color: active ? theme.accent : theme.textPrimary,
                    fontFamily: theme.appFontFamily,
                    fontWeight: '800',
                    fontSize: 15,
                  }}>
                  {m.label}
                </Text>
                {active ? (
                  <View style={[styles.activeTag, {borderColor: theme.accent}]}>
                    <Text style={[styles.activeTagText, {color: theme.accent}]}>ACTIVE</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.monoSub, {color: theme.textSecondary}]}>{m.desc}</Text>
            </Pressable>
          );
        })}
      </View>

      <BoxyCard theme={theme}>
        <View style={styles.modeColorHeader}>
          <View style={styles.modePickerLeft}>
            <Text style={[styles.sectionInline, {color: theme.textMuted}]}>TIMING COLORS</Text>
            <SyncLevelSelector mode={displayMode as LyricsDisplayMode} />
          </View>
          <Pressable
            onPress={resetCurrentModeColors}
            style={[styles.resetBtn, {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated}]}>
            <Text style={[styles.resetBtnText, {color: theme.accent}]}>RESET</Text>
          </Pressable>
        </View>

        <View style={styles.swatchSection}>
          <Text style={[styles.swatchLabel, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
            {labels.activeHeading}
          </Text>
          <Text style={[styles.monoHint, {color: theme.textSecondary}]}>{labels.activeHint}</Text>
          <View style={styles.row}>
            {ACTIVE_COLOR_SWATCHES.map(c => {
              const selected =
                resolvedColors.selectedActiveSwatch.toUpperCase() === c.toUpperCase();
              return (
                <Pressable
                  key={c}
                  accessibilityRole="button"
                  accessibilityLabel={`${labels.activeHeading} ${c}`}
                  onPress={() => updateCurrentModeColor({activeColor: c})}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: c,
                      borderWidth: selected ? 3 : 1,
                      borderColor: selected ? theme.accent : theme.cardBorder,
                    },
                  ]}
                />
              );
            })}
          </View>
        </View>

        <View style={styles.swatchSection}>
          <Text style={[styles.swatchLabel, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
            {labels.completedHeading}
          </Text>
          <Text style={[styles.monoHint, {color: theme.textSecondary}]}>{labels.completedHint}</Text>
          <View style={styles.row}>
            {COMPLETED_COLOR_SWATCHES.map(item => {
              const selected =
                resolvedColors.selectedCompletedSwatch.toLowerCase() === item.id.toLowerCase();
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${labels.completedHeading} ${item.label}`}
                  onPress={() => updateCurrentModeColor({completedColor: item.id})}
                  style={[
                    styles.swatch,
                    styles.completedSwatch,
                    {
                      backgroundColor: item.previewColor,
                      borderWidth: selected ? 3 : 1,
                      borderColor: selected ? theme.accent : theme.cardBorder,
                    },
                  ]}>
                  {item.id === DEFAULT_COMPLETED_COLOR_TOKEN ? (
                    <Text style={{color: '#FFFFFF', fontSize: 9, fontWeight: '800'}}>Auto</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </BoxyCard>

      <BoxySectionHeader
        theme={theme}
        label={usesAppFont ? 'PLAYER TYPOGRAPHY' : 'LYRICS FONT (LYRICS ONLY)'}
        withDivider
      />
      <BoxyCard theme={theme}>
        <View style={styles.modeColorHeader}>
          <Text style={[styles.swatchLabel, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
            {usesAppFont ? 'APP FONT' : 'LYRICS FONT SELECTOR'}
          </Text>
          <View style={[styles.activeTag, {borderColor: theme.accent}]}>
            <Text style={[styles.activeTagText, {color: theme.accent}]}>
              {activeFontOption.shortLabel}
            </Text>
          </View>
        </View>
        <Text style={[styles.monoHint, {color: theme.textSecondary}]}>
          {usesAppFont ? 'This style uses the typeface selected in Font Settings.' :
            'Applies to lyrics in the app, lock screen, widget, notification and floating overlay.'}
        </Text>
        {!usesAppFont && <View style={styles.row}>
          {allFontOptions.map(opt => {
            const selected = activeFontId === opt.id;
            return (
              <Pressable
                key={opt.id}
                testID={`studio-font-${opt.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Lyrics Font ${opt.label}`}
                onPress={() => updateLyricsStyle({fontFamily: opt.id})}
                style={[
                  styles.fontChip,
                  {
                    backgroundColor: selected ? theme.accent : theme.surfaceElevated,
                    borderColor: selected ? theme.accent : theme.cardBorder,
                  },
                ]}>
                <Text
                  style={{
                    color: selected ? theme.onAccent : theme.textPrimary,
                    fontSize: 12,
                    fontWeight: opt.nativeFontName ? 'normal' : '700',
                    fontFamily: opt.nativeFontName,
                  }}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>}

        <View style={styles.switchRow}>
          <Text style={{color: theme.textPrimary, fontFamily: BOXY_MONO_FONT, fontSize: 12, fontWeight: '700'}}>
            Lyrics Size: {lyricsStyle.fontSize}px
          </Text>
          <BoxyStepperButtons
            theme={theme}
            onDecrement={() => updateLyricsStyle({fontSize: Math.max(18, lyricsStyle.fontSize - 2)})}
            onIncrement={() => updateLyricsStyle({fontSize: Math.min(46, lyricsStyle.fontSize + 2)})}
          />
        </View>

        <View style={[styles.fontSampleBox, {backgroundColor: '#000000', borderColor: theme.cardBorder}]}>
          <Text
            testID="studio-font-sample-text"
            style={{
              color: '#FFFFFF',
              fontSize: Math.min(26, Math.max(16, lyricsStyle.fontSize * 0.72)),
              fontFamily: previewFont,
              fontWeight:
                previewFont === 'Poppins-Bold' ||
                previewFont === 'Raybees-Regular' ||
                previewFont?.startsWith('custom_')
                  ? 'normal'
                  : '800',
              textAlign: 'center',
            }}>
            Under the moonlight
          </Text>
        </View>
      </BoxyCard>

      {/* Lyrics Background Settings (from Appearance & Visual Effects) */}
      <BoxySectionHeader theme={theme} label="LYRICS BACKGROUND SETTINGS" withDivider />
      <View
        style={[
          styles.effectPreviewCard,
          {backgroundColor: '#000000', borderColor: theme.cardBorder},
        ]}>
        <MusicVisualEffectsLayer
          variant="card"
          previewEffectType={activeEffectType}
          forceEnable
        />
        <View style={styles.effectPreviewOverlay}>
          <Text
            style={{
              color: activeEffectType === 'solid_color' ? theme.textPrimary : theme.accent,
              fontSize: 10,
              fontWeight: '900',
              letterSpacing: 1.1,
            }}>
            LIVE PREVIEW · {activeEffectOption.badge}
          </Text>
          <Text
            style={{
              color: activeEffectType === 'solid_color' ? theme.textPrimary : '#FFFFFF',
              fontSize: 18,
              fontFamily: previewFont,
              textAlign: 'center',
            }}>
            Under the moonlight
          </Text>
          <Text
            style={{
              color:
                activeEffectType === 'solid_color'
                  ? theme.textSecondary
                  : 'rgba(255,255,255,0.65)',
              fontSize: 11,
              textAlign: 'center',
            }}>
            {activeEffectOption.desc}
          </Text>
        </View>
      </View>

      <View style={styles.backgroundOptionGrid}>
        {VISUAL_EFFECT_OPTIONS.map(ef => {
          const active = activeEffectType === ef.id;
          return (
            <Pressable
              key={ef.id}
              testID={`studio-effect-${ef.id}`}
              accessibilityRole="button"
              onPress={() =>
                ef.id === 'random'
                  ? regenerateRandomBackground()
                  : updateVisualEffects({effectType: ef.id})
              }
              style={[
                styles.backgroundOption,
                {
                  backgroundColor: theme.surface,
                  borderColor: active ? theme.accent : theme.cardBorder,
                  borderWidth: active ? 2 : 1,
                },
              ]}>
              <View style={styles.backgroundThumbnail}>
                <MusicVisualEffectsLayer
                  variant="card"
                  previewEffectType={ef.id}
                  forceEnable
                />
                <Text
                  style={[
                    styles.thumbnailSample,
                    ef.id === 'solid_color' ? {color: theme.textPrimary} : null,
                  ]}>
                  Aa
                </Text>
              </View>
              <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
                {ef.label}
              </Text>
              <Text style={{color: theme.textSecondary, fontSize: 10, lineHeight: 14}}>
                {ef.desc}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {activeEffectType === 'album_art_generated' ? (
        <View style={[styles.paletteInfo, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
            Album artwork palette
          </Text>
          {artworkPrimary && artworkSecondary ? (
            <View style={styles.paletteRow}>
              <View style={[styles.paletteDot, {backgroundColor: artworkPrimary}]} />
              <View style={[styles.paletteDot, {backgroundColor: artworkSecondary}]} />
              <Text style={{color: theme.textSecondary, fontSize: 11}}>
                Two dominant colours · black foundation
              </Text>
            </View>
          ) : (
            <Text style={{color: theme.textSecondary, fontSize: 11}}>
              Waiting for artwork — Reference Gradient is used until available.
            </Text>
          )}
        </View>
      ) : null}

      {activeEffectType === 'random' ? (
        <Pressable
          testID="studio-regenerate-random-background"
          accessibilityRole="button"
          onPress={regenerateRandomBackground}
          style={[styles.regenerateButton, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <View style={styles.paletteRow}>
            <View style={[styles.paletteDot, {backgroundColor: visualEffects.randomPalette.primary}]} />
            <View style={[styles.paletteDot, {backgroundColor: visualEffects.randomPalette.secondary}]} />
            <Text style={{color: theme.textPrimary, fontSize: 12, fontWeight: '800'}}>
              Generate another palette
            </Text>
          </View>
          <Text style={{color: theme.accent, fontSize: 16, fontWeight: '800'}}>↻</Text>
        </Pressable>
      ) : null}

      <BoxySectionHeader theme={theme} label="TIMING & DISPLAY" withDivider />
      <BoxyCard theme={theme}>
        <View style={styles.switchRow}>
          <Text style={{color: theme.textPrimary, fontFamily: BOXY_MONO_FONT, fontSize: 12, fontWeight: '700'}}>
            Transition Speed: {lyricsStyle.scrollSpeedMs}ms
          </Text>
          <BoxyStepperButtons
            theme={theme}
            onDecrement={() => updateLyricsStyle({scrollSpeedMs: Math.max(120, lyricsStyle.scrollSpeedMs - 60)})}
            onIncrement={() => updateLyricsStyle({scrollSpeedMs: Math.min(800, lyricsStyle.scrollSpeedMs + 60)})}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={{color: theme.textPrimary, fontFamily: BOXY_MONO_FONT, fontSize: 12, fontWeight: '700'}}>
            Sync Offset: {syncOffsetMs >= 0 ? `+${syncOffsetMs}` : syncOffsetMs}ms
          </Text>
          <BoxyStepperButtons
            theme={theme}
            decLabel="-150"
            incLabel="+150"
            onDecrement={() => updateSettings({lyricsSyncOffsetMs: syncOffsetMs - 150})}
            onIncrement={() => updateSettings({lyricsSyncOffsetMs: syncOffsetMs + 150})}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Show Translation</Text>
          <Switch
            value={lyricsStyle.showTranslation}
            onValueChange={v => updateLyricsStyle({showTranslation: v})}
            {...boxySwitchProps(theme, lyricsStyle.showTranslation)}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={{color: theme.textPrimary, fontWeight: '700'}}>Show Romanized</Text>
          <Switch
            value={lyricsStyle.showRomanized}
            onValueChange={v => updateLyricsStyle({showRomanized: v})}
            {...boxySwitchProps(theme, lyricsStyle.showRomanized)}
          />
        </View>
      </BoxyCard>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  sectionInline: {fontSize: 11, fontFamily: BOXY_MONO_FONT, fontWeight: '800', letterSpacing: 1.5},
  list: {gap: 10},
  modeCard: {borderWidth: 1, borderRadius: 0, padding: spacing.md, gap: 6},
  modeTitleRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  activeTag: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 7, paddingVertical: 2},
  activeTagText: {fontFamily: BOXY_MONO_FONT, fontSize: 9, fontWeight: '800', letterSpacing: 1.1},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 11, lineHeight: 16},
  monoHint: {fontFamily: BOXY_MONO_FONT, fontSize: 11, lineHeight: 15},
  modeColorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modePickerLeft: {flexDirection: 'row', alignItems: 'center', gap: 8},
  resetBtn: {borderWidth: 1, borderRadius: 0, paddingHorizontal: 10, paddingVertical: 5},
  resetBtnText: {fontFamily: BOXY_MONO_FONT, fontSize: 10, fontWeight: '800', letterSpacing: 1},
  swatchSection: {gap: 6},
  swatchLabel: {fontSize: 13, fontWeight: '800', letterSpacing: 0.4},
  row: {flexDirection: 'row', gap: 10, flexWrap: 'wrap'},
  swatch: {width: 36, height: 36, borderRadius: 0},
  completedSwatch: {alignItems: 'center', justifyContent: 'center'},
  fontChip: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  fontSampleBox: {
    borderWidth: 1,
    borderRadius: 0,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  effectPreviewCard: {
    height: 116,
    borderWidth: 1,
    borderRadius: 0,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  effectPreviewOverlay: {paddingHorizontal: spacing.md, alignItems: 'center', gap: 4},
  backgroundOptionGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 10},
  backgroundOption: {width: '48%', minHeight: 140, borderRadius: 0, padding: 8, gap: 6},
  backgroundThumbnail: {
    height: 60,
    borderRadius: 0,
    overflow: 'hidden',
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailSample: {color: '#FFFFFF', fontSize: 18, fontWeight: '900'},
  paletteInfo: {borderWidth: 1, borderRadius: 0, padding: spacing.md, gap: 8},
  paletteRow: {flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1},
  paletteDot: {
    width: 20,
    height: 20,
    borderRadius: 0,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
  },
  regenerateButton: {
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
});
