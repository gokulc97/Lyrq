import React from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {
  DiagnosticsIcon,
  FontIcon,
  MusicNoteIcon,
  PaletteIcon,
  WaveformIcon,
} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {
  getAllFontOptions,
  normalizeLyricsFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {
  BoxyNavRow,
  BoxyScreenHeader,
  BoxySectionHeader,
} from '../components/BoxySettingsPrimitives';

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
    fontOpts.find(
      f => f.id === normalizeLyricsFontFamily(appFont.fontFamily, customFonts),
    )?.shortLabel ?? 'Poppins';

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
      <BoxyScreenHeader
        theme={theme}
        title="Settings"
        backLabel="Back"
        onBack={() => navigation.goBack()}
      />

      <BoxySectionHeader theme={theme} label="Personalization" />

      <BoxyNavRow
        testID="settings-cat-font"
        theme={theme}
        icon={<FontIcon size={20} color={theme.accent} />}
        title="Font"
        subtitle={`${activeFontLabel} · ${Math.round(appFont.fontSizeScale * 100)}% · Import a font`}
        onPress={() => navigation.navigate('FontSettings')}
      />

      <BoxyNavRow
        testID="settings-cat-color"
        theme={theme}
        icon={<PaletteIcon size={20} color={theme.accent} />}
        title="Color"
        subtitle={`${theme.pairName}${theme.swapped ? ' (Swapped)' : ''} · Edit palette`}
        rightSlot={
          <View
            style={[
              styles.colorSwatchSquare,
              {
                backgroundColor: theme.accent,
                borderColor: theme.cardBorder,
              },
            ]}
          />
        }
        onPress={() => navigation.navigate('ColorSettings')}
      />

      <BoxySectionHeader theme={theme} label="Lyrics & Playback" withDivider />

      <BoxyNavRow
        testID="settings-cat-lyrics"
        theme={theme}
        icon={<MusicNoteIcon size={20} color={theme.accent} />}
        title="Lyrics"
        subtitle={`${activeSurfacesCount} displays on · ${
          preferredSyncMode === 'auto_best'
            ? 'best available timing'
            : `${preferredSyncMode} sync`
        }`}
        onPress={() => navigation.navigate('LyricsSettings')}
      />

      <BoxySectionHeader theme={theme} label="System" withDivider />

      <BoxyNavRow
        theme={theme}
        icon={<WaveformIcon size={20} color={theme.accent} />}
        title="Music access"
        subtitle="Playback detection and background access"
        onPress={() => navigation.navigate('PermissionSetup')}
      />

      <BoxyNavRow
        theme={theme}
        icon={<DiagnosticsIcon size={20} color={theme.accent} />}
        title="Diagnostics & Cache"
        subtitle="Player, output device and storage"
        onPress={() => navigation.navigate('AboutDiagnostics')}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  colorSwatchSquare: {
    width: 24,
    height: 24,
    borderRadius: 0,
    borderWidth: 1,
  },
});
