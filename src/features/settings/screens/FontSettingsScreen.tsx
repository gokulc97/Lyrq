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
import {FontIcon} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {hexWithAlpha} from '@/core/theme/themes';
import {useTheme} from '@/core/theme/ThemeContext';
import {spacing} from '@/core/theme/tokens';
import {
  getAllFontOptions,
  normalizeLyricsFontFamily,
  resolveAppFontFamily,
} from '@/features/lyrics/synchronization/lyricsFontResolver';
import {LyrqNative} from '@/native/android/LyrqNative';
import {
  BOXY_MONO_FONT,
  BoxyCard,
  BoxyIconFrame,
  BoxyNavRow,
  BoxyScreenHeader,
  BoxySectionHeader,
  BoxyStepperButtons,
  boxySwitchProps,
} from '../components/BoxySettingsPrimitives';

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
      <BoxyScreenHeader
        theme={theme}
        title="Font"
        backLabel="Settings"
        onBack={() => navigation.goBack()}
        subtitle="App UI typeface, scale & .ttf/.otf font import"
      />

      <BoxySectionHeader theme={theme} label="Font Selection Dropdown" />
      <Pressable
        testID="font-dropdown-trigger"
        onPress={() => setDropdownOpen(v => !v)}
        style={[
          styles.dropdownHeader,
          {backgroundColor: theme.surface, borderColor: theme.accent},
        ]}>
        <BoxyIconFrame theme={theme} icon={<FontIcon size={19} color={theme.accent} />} />
        <View style={styles.flexOne}>
          <Text
            style={{
              color: theme.textPrimary,
              fontSize: 16,
              fontFamily: activeOption.nativeFontName,
              fontWeight: activeOption.nativeFontName ? 'normal' : '800',
            }}>
            {activeOption.label}
          </Text>
          <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
            {activeOption.description}
          </Text>
        </View>
        <View
          style={[
            styles.squareToggleBox,
            {borderColor: theme.cardBorder, backgroundColor: theme.surfaceElevated},
          ]}>
          <Text style={{color: theme.accent, fontFamily: BOXY_MONO_FONT, fontWeight: '900'}}>
            {dropdownOpen ? '▾' : '▸'}
          </Text>
        </View>
      </Pressable>

      {dropdownOpen ? (
        <View
          testID="font-dropdown-list"
          style={[
            styles.dropdownList,
            {backgroundColor: theme.surface, borderColor: theme.cardBorder},
          ]}>
          {allOptions.map(opt => {
            const selected = opt.id === activeId;
            return (
              <View
                key={opt.id}
                style={[
                  styles.dropdownItem,
                  {
                    backgroundColor: selected
                      ? hexWithAlpha(theme.accent, 0.08)
                      : 'transparent',
                    borderBottomColor: theme.cardBorder,
                  },
                ]}>
                <Pressable
                  style={styles.flexOne}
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
                  <Text style={[styles.monoSub, {color: theme.textMuted}]}>
                    {opt.description}
                  </Text>
                </Pressable>
                {opt.isCustom ? (
                  <Pressable
                    onPress={() => removeCustomFont(opt.id)}
                    style={[styles.delBtn, {borderColor: theme.danger}]}>
                    <Text
                      style={{
                        color: theme.danger,
                        fontFamily: BOXY_MONO_FONT,
                        fontSize: 11,
                        fontWeight: '800',
                      }}>
                      REMOVE
                    </Text>
                  </Pressable>
                ) : selected ? (
                  <View style={[styles.checkBox, {borderColor: theme.accent}]}>
                    <Text style={{color: theme.accent, fontWeight: '900', fontSize: 12}}>
                      ✓
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      <BoxySectionHeader theme={theme} label="Upload Custom Font (.TTF / .OTF)" withDivider />
      <BoxyCard theme={theme}>
        <TextInput
          value={customFontName}
          onChangeText={setCustomFontName}
          placeholder="Font label (e.g. Inter Bold)"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              borderColor: theme.cardBorder,
            },
          ]}
        />
        <Pressable
          testID="upload-custom-font-btn"
          disabled={uploading}
          onPress={handleUploadFont}
          style={[
            styles.uploadBtn,
            {backgroundColor: theme.accent, opacity: uploading ? 0.6 : 1},
          ]}>
          <Text style={[styles.ctaLabel, {color: theme.onAccent}]}>
            {uploading ? 'IMPORTING FONT…' : 'UPLOAD .TTF / .OTF FONT FILE'}
          </Text>
        </Pressable>
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Size & Spacing" withDivider />
      <BoxyCard theme={theme}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Font Size Scale
            </Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              {Math.round(appFont.fontSizeScale * 100)}%
            </Text>
          </View>
          <BoxyStepperButtons
            theme={theme}
            onDecrement={() =>
              updateAppFont({
                fontSizeScale: Math.max(
                  0.85,
                  Number((appFont.fontSizeScale - 0.05).toFixed(2)),
                ),
              })
            }
            onIncrement={() =>
              updateAppFont({
                fontSizeScale: Math.min(
                  1.35,
                  Number((appFont.fontSizeScale + 0.05).toFixed(2)),
                ),
              })
            }
          />
        </View>

        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

        <View style={styles.rowBetween}>
          <View>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>Line Spacing</Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              {appFont.lineSpacingScale.toFixed(2)}x
            </Text>
          </View>
          <BoxyStepperButtons
            theme={theme}
            onDecrement={() =>
              updateAppFont({
                lineSpacingScale: Math.max(
                  0.9,
                  Number((appFont.lineSpacingScale - 0.05).toFixed(2)),
                ),
              })
            }
            onIncrement={() =>
              updateAppFont({
                lineSpacingScale: Math.min(
                  1.4,
                  Number((appFont.lineSpacingScale + 0.05).toFixed(2)),
                ),
              })
            }
          />
        </View>

        <View style={[styles.hairline, {backgroundColor: theme.cardBorder}]} />

        <View style={styles.rowBetween}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Show Font Preview Bar in Lyrics Page
            </Text>
            <Text style={[styles.monoSub, {color: theme.textMuted}]}>
              Displays a quick font preview banner on Home Lyrics
            </Text>
          </View>
          <Switch
            value={appFont.previewOnLyricsPage}
            onValueChange={v => updateAppFont({previewOnLyricsPage: v})}
            {...boxySwitchProps(theme, appFont.previewOnLyricsPage)}
          />
        </View>
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Live Font Preview" withDivider />
      <BoxyCard theme={theme} style={styles.previewCard}>
        <Text
          style={{
            color: theme.accent,
            fontSize: Math.round(11 * appFont.fontSizeScale),
            fontFamily: resolvedPreviewFont ?? BOXY_MONO_FONT,
            letterSpacing: 1.5,
          }}>
          {activeOption.label.toUpperCase()}
        </Text>
        <Text
          style={{
            color: theme.textPrimary,
            fontSize: Math.round(22 * appFont.fontSizeScale),
            lineHeight: Math.round(
              28 * appFont.fontSizeScale * appFont.lineSpacingScale,
            ),
            fontFamily: resolvedPreviewFont,
          }}>
          Under the neon lights, every lyric flows in perfect time.
        </Text>
        <Text
          style={{
            color: theme.textSecondary,
            fontSize: Math.round(13 * appFont.fontSizeScale),
            fontFamily: resolvedPreviewFont ?? BOXY_MONO_FONT,
          }}>
          01:24 · Synchronized Lyrics Preview
        </Text>
      </BoxyCard>

      <BoxyNavRow
        theme={theme}
        icon={<FontIcon size={18} color={theme.accent} />}
        title="Lyrics-Only Font"
        subtitle="Configure dedicated lyrics typeface in Animation Studio"
        onPress={() => navigation.navigate('LyricsAnimationStudio')}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  flexOne: {flex: 1, gap: 3},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 11, lineHeight: 16},
  dropdownHeader: {
    borderRadius: 0,
    borderWidth: 1.5,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  squareToggleBox: {
    width: 30,
    height: 30,
    borderRadius: 0,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownList: {
    borderRadius: 0,
    borderWidth: 1,
  },
  dropdownItem: {
    padding: 14,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  delBtn: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 0,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontFamily: BOXY_MONO_FONT,
    fontSize: 13,
  },
  uploadBtn: {
    borderRadius: 0,
    paddingVertical: 13,
    alignItems: 'center',
  },
  ctaLabel: {
    fontFamily: BOXY_MONO_FONT,
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 1.1,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  rowTitle: {fontWeight: '700', fontSize: 14},
  toggleTextCol: {flex: 1, gap: 2},
  hairline: {height: 1, width: '100%'},
  previewCard: {gap: 10},
});
