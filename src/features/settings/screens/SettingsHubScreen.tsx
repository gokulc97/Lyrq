import React from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {
  BackArrowIcon,
  FontIcon,
  PaletteIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {getAllFontOptions, normalizeLyricsFontFamily} from '@/features/lyrics/synchronization/lyricsFontResolver';

type Props = NativeStackScreenProps<RootStackParamList, 'SettingsHub'>;

export const SettingsHubScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();
  const appFont = useSettingsStore(s => s.appFont);
  const customFonts = useSettingsStore(s => s.customFonts);
  const surfaces = useSettingsStore(s => s.surfaces);
  const preferredSyncMode = useSettingsStore(s => s.preferredSyncMode);

  const fontOpts = getAllFontOptions(customFonts);
  const activeFontLabel =
    fontOpts.find(f => f.id === normalizeLyricsFontFamily(appFont.fontFamily, customFonts))?.shortLabel ??
    'Poppins';

  const activeSurfacesCount = [
    surfaces.widget.enabled,
    surfaces.lockscreen.enabled,
    surfaces.notification.enabled,
    surfaces.floatingOverlay.enabled,
  ].filter(Boolean).length;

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
      <View style={styles.topBar}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
          <BackArrowIcon size={20} color={theme.textPrimary} />
          <Text style={{color: theme.textSecondary, fontWeight: '700'}}>Back</Text>
        </Pressable>
      </View>

      <Text
        style={[
          styles.heading,
          {color: theme.textPrimary, fontFamily: theme.appFontFamily},
        ]}>
        Settings
      </Text>

      <Text style={[styles.sectionLabel, {color: theme.textMuted}]}>PERSONALIZATION</Text>

      {/* 1. Font */}
      <Pressable
        testID="settings-cat-font"
        onPress={() => navigation.navigate('FontSettings')}
        style={[styles.catCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={[styles.iconBox, {backgroundColor: theme.surfaceElevated}]}>
          <FontIcon size={20} color={theme.accent} />
        </View>
        <View style={styles.catText}>
          <Text style={[styles.catTitle, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
            Font
          </Text>
          <Text style={[styles.catSub, {color: theme.textSecondary}]}>
            {activeFontLabel} · {Math.round(appFont.fontSizeScale * 100)}% · Upload .ttf / .otf & Preview
          </Text>
        </View>
        <Text style={{color: theme.textMuted, fontSize: 18, fontWeight: '700'}}>›</Text>
      </Pressable>

      {/* 2. Color */}
      <Pressable
        testID="settings-cat-color"
        onPress={() => navigation.navigate('ColorSettings')}
        style={[styles.catCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={[styles.iconBox, {backgroundColor: theme.surfaceElevated}]}>
          <PaletteIcon size={20} color={theme.accent} />
        </View>
        <View style={styles.catText}>
          <Text style={[styles.catTitle, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
            Color
          </Text>
          <Text style={[styles.catSub, {color: theme.textSecondary}]}>
            {theme.pairName} {theme.swapped ? '(Swapped)' : ''} · Add Pairs · Swap Primary & Secondary
          </Text>
        </View>
        <View style={styles.pairDots}>
          <View style={[styles.dot, {backgroundColor: theme.primaryColor, borderColor: theme.cardBorder}]} />
          <View style={[styles.dot, {backgroundColor: theme.secondaryColor, borderColor: theme.cardBorder}]} />
        </View>
      </Pressable>

      {/* 3. Lyrics */}
      <Text style={[styles.sectionLabel, {color: theme.textMuted}]}>LYRICS & PLAYBACK</Text>

      <Pressable
        testID="settings-cat-lyrics"
        onPress={() => navigation.navigate('LyricsSettings')}
        style={[styles.catCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={[styles.iconBox, {backgroundColor: theme.surfaceElevated}]}>
          <Text style={{color: theme.accent, fontSize: 18, fontWeight: '900'}}>♪</Text>
        </View>
        <View style={styles.catText}>
          <Text style={[styles.catTitle, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
            Lyrics
          </Text>
          <Text style={[styles.catSub, {color: theme.textSecondary}]}>
            {activeSurfacesCount} external surfaces active · Sync ({preferredSyncMode.toUpperCase()}) · Studio · Search & Sources
          </Text>
        </View>
        <Text style={{color: theme.textMuted, fontSize: 18, fontWeight: '700'}}>›</Text>
      </Pressable>

      {/* 4. System */}
      <Text style={[styles.sectionLabel, {color: theme.textMuted}]}>SYSTEM</Text>

      <Pressable
        onPress={() => navigation.navigate('PermissionSetup')}
        style={[styles.catCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={styles.catText}>
          <Text style={[styles.catTitle, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
            Permissions & Music Detection
          </Text>
          <Text style={[styles.catSub, {color: theme.textSecondary}]}>
            Notification Listener, Overlay & Battery Optimization
          </Text>
        </View>
        <Text style={{color: theme.textMuted, fontSize: 18, fontWeight: '700'}}>›</Text>
      </Pressable>

      <Pressable
        onPress={() => navigation.navigate('AboutDiagnostics')}
        style={[styles.catCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={styles.catText}>
          <Text style={[styles.catTitle, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
            Diagnostics & Cache
          </Text>
          <Text style={[styles.catSub, {color: theme.textSecondary}]}>
            Active MediaSession, Widgets, Overlay, Audio Output & Cache
          </Text>
        </View>
        <Text style={{color: theme.textMuted, fontSize: 18, fontWeight: '700'}}>›</Text>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  topBar: {flexDirection: 'row', alignItems: 'center'},
  backBtn: {flexDirection: 'row', alignItems: 'center', gap: 4},
  heading: {fontSize: 28, fontWeight: '900', marginBottom: 4},
  sectionLabel: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 6},
  catCard: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catText: {flex: 1, gap: 2},
  catTitle: {fontSize: 16, fontWeight: '800'},
  catSub: {fontSize: 12},
  pairDots: {flexDirection: 'row', gap: 4},
  dot: {width: 16, height: 16, borderRadius: 8, borderWidth: 1},
});
