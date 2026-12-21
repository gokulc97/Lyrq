import React, {useState} from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {BackArrowIcon} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {radii, spacing} from '@/core/theme/tokens';
import {
  getAllFontOptions,
  normalizeLyricsFontFamily,
  resolveAppFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {LyrqNative} from '@/native/android/LyrqNative';

type Props = NativeStackScreenProps<RootStackParamList, 'FontSettings'>;

export const FontSettingsScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();

  const appFont = useSettingsStore(s => s.appFont);
  const customFonts = useSettingsStore(s => s.customFonts);
  const updateAppFont = useSettingsStore(s => s.updateAppFont);
  const addCustomFont = useSettingsStore(s => s.addCustomFont);
  const removeCustomFont = useSettingsStore(s => s.removeCustomFont);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [customFontName, setCustomFontName] = useState('');
  const [uploading, setUploading] = useState(false);

  const allOptions = getAllFontOptions(customFonts);
  const activeId = normalizeLyricsFontFamily(appFont.fontFamily, customFonts);
  const activeOption = allOptions.find(o => o.id === activeId) ?? allOptions[0]!;
  const resolvedPreviewFont = resolveAppFontFamily(activeId, customFonts);

  const handleUploadFont = async () => {
    setUploading(true);
    try {
      const picked = await LyrqNative.importCustomFontWithSaf(customFontName.trim());
      if (picked) {
        addCustomFont(picked);
        updateAppFont({fontFamily: picked.id});
        setCustomFontName('');
        Alert.alert(
          'Font Uploaded',
          `"${picked.name}" (.${picked.extension.toUpperCase()}) added to the font dropdown.`,
        );
      }
    } catch (e) {
      Alert.alert('Font Upload Failed', (e as Error).message);
    } finally {
      setUploading(false);
    }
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
        Font Settings
      </Text>
      <Text style={{color: theme.textSecondary, fontSize: 13}}>
        Choose the app typeface, resize UI text, upload your own .ttf / .otf font files, or set a lyrics-only font in Lyrics Animation Studio.
      </Text>

      {/* Font Selection Dropdown */}
      <Text style={[styles.section, {color: theme.textMuted}]}>FONT SELECTION DROPDOWN</Text>
      <Pressable
        testID="font-dropdown-trigger"
        onPress={() => setDropdownOpen(v => !v)}
        style={[
          styles.dropdownHeader,
          {backgroundColor: theme.surface, borderColor: theme.accent},
        ]}>
        <View style={{flex: 1}}>
          <Text
            style={{
              color: theme.textPrimary,
              fontSize: 16,
              fontFamily: activeOption.nativeFontName,
              fontWeight: activeOption.nativeFontName ? 'normal' : '800',
            }}>
            {activeOption.label}
          </Text>
          <Text style={{color: theme.textSecondary, fontSize: 11}}>
            {activeOption.description}
          </Text>
        </View>
        <Text style={{color: theme.accent, fontSize: 18, fontWeight: '800'}}>
          {dropdownOpen ? '▾' : '▸'}
        </Text>
      </Pressable>

      {dropdownOpen ? (
        <View
          testID="font-dropdown-list"
          style={[styles.dropdownList, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          {allOptions.map(opt => {
            const selected = opt.id === activeId;
            return (
              <View
                key={opt.id}
                style={[
                  styles.dropdownItem,
                  {
                    backgroundColor: selected ? theme.surfaceElevated : 'transparent',
                    borderBottomColor: theme.cardBorder,
                  },
                ]}>
                <Pressable
                  style={{flex: 1, gap: 2}}
                  onPress={() => {
                    updateAppFont({fontFamily: opt.id});
                    setDropdownOpen(false);
                  }}>
                  <Text
                    style={{
                      color: selected ? theme.accent : theme.textPrimary,
                      fontSize: 15,
                      fontFamily: opt.nativeFontName,
                      fontWeight: opt.nativeFontName ? 'normal' : '700',
                    }}>
                    {opt.label}
                  </Text>
                  <Text style={{color: theme.textMuted, fontSize: 11}}>
                    {opt.description}
                  </Text>
                </Pressable>
                {opt.isCustom ? (
                  <Pressable
                    onPress={() => removeCustomFont(opt.id)}
                    style={[styles.delBtn, {borderColor: theme.danger}]}>
                    <Text style={{color: theme.danger, fontSize: 11, fontWeight: '800'}}>
                      Remove
                    </Text>
                  </Pressable>
                ) : selected ? (
                  <Text style={{color: theme.accent, fontWeight: '900'}}>✓</Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Upload Custom Font (.ttf / .otf) */}
      <Text style={[styles.section, {color: theme.textMuted}]}>UPLOAD CUSTOM FONT (.TTF / .OTF)</Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <TextInput
          value={customFontName}
          onChangeText={setCustomFontName}
          placeholder="Name your font (e.g. Spotify Circular, Inter Bold)"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.input,
            {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
          ]}
        />
        <Pressable
          testID="upload-custom-font-btn"
          disabled={uploading}
          onPress={handleUploadFont}
          style={[styles.uploadBtn, {backgroundColor: theme.accent, opacity: uploading ? 0.6 : 1}]}>
          <Text style={{color: theme.onAccent, fontWeight: '800', fontSize: 14}}>
            {uploading ? 'Importing Font…' : 'Upload .ttf / .otf Font File'}
          </Text>
        </Pressable>
      </View>

      {/* Resize & Basic Options */}
      <Text style={[styles.section, {color: theme.textMuted}]}>SIZE & SPACING</Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={styles.rowBetween}>
          <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
            Font Size Scale: {Math.round(appFont.fontSizeScale * 100)}%
          </Text>
          <View style={styles.stepRow}>
            <Pressable
              onPress={() =>
                updateAppFont({
                  fontSizeScale: Math.max(0.85, Number((appFont.fontSizeScale - 0.05).toFixed(2))),
                })
              }
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>-</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                updateAppFont({
                  fontSizeScale: Math.min(1.35, Number((appFont.fontSizeScale + 0.05).toFixed(2))),
                })
              }
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>+</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.rowBetween}>
          <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
            Line Spacing: {appFont.lineSpacingScale.toFixed(2)}x
          </Text>
          <View style={styles.stepRow}>
            <Pressable
              onPress={() =>
                updateAppFont({
                  lineSpacingScale: Math.max(0.9, Number((appFont.lineSpacingScale - 0.05).toFixed(2))),
                })
              }
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>-</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                updateAppFont({
                  lineSpacingScale: Math.min(1.4, Number((appFont.lineSpacingScale + 0.05).toFixed(2))),
                })
              }
              style={[styles.stepBtn, {backgroundColor: theme.surfaceElevated}]}>
              <Text style={{color: theme.textPrimary, fontWeight: '800'}}>+</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.rowBetween}>
          <View style={{flex: 1, paddingRight: 10}}>
            <Text style={{color: theme.textPrimary, fontWeight: '700'}}>
              Show Font Preview Bar in Lyrics Page
            </Text>
            <Text style={{color: theme.textMuted, fontSize: 11}}>
              Displays a quick font preview banner on the Home Lyrics view
            </Text>
          </View>
          <Switch
            value={appFont.previewOnLyricsPage}
            onValueChange={v => updateAppFont({previewOnLyricsPage: v})}
          />
        </View>
      </View>

      {/* Live Preview */}
      <Text style={[styles.section, {color: theme.textMuted}]}>LIVE FONT PREVIEW</Text>
      <View style={[styles.previewCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <Text
          style={{
            color: theme.accent,
            fontSize: Math.round(12 * appFont.fontSizeScale),
            fontFamily: resolvedPreviewFont,
          }}>
          {activeOption.label.toUpperCase()}
        </Text>
        <Text
          style={{
            color: theme.textPrimary,
            fontSize: Math.round(22 * appFont.fontSizeScale),
            lineHeight: Math.round(28 * appFont.fontSizeScale * appFont.lineSpacingScale),
            fontFamily: resolvedPreviewFont,
          }}>
          Under the neon lights, every lyric flows in perfect time.
        </Text>
        <Text
          style={{
            color: theme.textSecondary,
            fontSize: Math.round(14 * appFont.fontSizeScale),
            fontFamily: resolvedPreviewFont,
          }}>
          01:24 · Synchronized Lyrics Preview
        </Text>
      </View>

      <Pressable
        onPress={() => navigation.navigate('LyricsAnimationStudio')}
        style={[styles.studioLink, {backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder}]}>
        <Text style={{color: theme.accent, fontWeight: '800', fontSize: 13}}>
          Set Lyrics-Only Font in Lyrics Animation Studio →
        </Text>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  backBtn: {flexDirection: 'row', alignItems: 'center', gap: 4},
  heading: {fontSize: 26, fontWeight: '900'},
  section: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 6},
  dropdownHeader: {
    borderWidth: 1.5,
    borderRadius: radii.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dropdownList: {
    borderWidth: 1,
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  dropdownItem: {
    padding: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  delBtn: {borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4},
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 12},
  input: {borderWidth: 1, borderRadius: radii.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14},
  uploadBtn: {borderRadius: radii.pill, paddingVertical: 12, alignItems: 'center'},
  rowBetween: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  stepRow: {flexDirection: 'row', gap: 8},
  stepBtn: {paddingHorizontal: 13, paddingVertical: 7, borderRadius: 8},
  previewCard: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 8},
  studioLink: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, alignItems: 'center'},
});
