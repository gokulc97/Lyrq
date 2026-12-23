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
import {SwapIcon} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {computeContrastRatio, isValidHexColor} from '@/core/theme/themes';
import {spacing} from '@/core/theme/tokens';
import {
  BOXY_MONO_FONT,
  BoxyCard,
  BoxyIconFrame,
  BoxyScreenHeader,
  BoxySectionHeader,
  boxySwitchProps,
} from '../components/BoxySettingsPrimitives';

type Props = NativeStackScreenProps<RootStackParamList, 'ColorSettings'>;

const QUICK_PRIMARY_SWATCHES = [
  '#09090E',
  '#081426',
  '#121212',
  '#071F18',
  '#1E0F29',
  '#F8FAFC',
];
const QUICK_SECONDARY_SWATCHES = [
  '#FF5E7E',
  '#67E8F9',
  '#F5EFE6',
  '#5EEAD4',
  '#FBBF24',
  '#0F172A',
];

export const ColorSettingsScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const insets = useSafeInsets();

  const colorPairs = useSettingsStore(s => s.colorPairs);
  const selectedColorPairId = useSettingsStore(s => s.selectedColorPairId);
  const swapColors = useSettingsStore(s => s.swapColors);
  const selectColorPair = useSettingsStore(s => s.selectColorPair);
  const addColorPair = useSettingsStore(s => s.addColorPair);
  const deleteColorPair = useSettingsStore(s => s.deleteColorPair);
  const toggleSwapColors = useSettingsStore(s => s.toggleSwapColors);

  const [newName, setNewName] = useState('');
  const [newPrimary, setNewPrimary] = useState('#0B132B');
  const [newSecondary, setNewSecondary] = useState('#6FFFE9');

  const handleAddPair = () => {
    if (!isValidHexColor(newPrimary) || !isValidHexColor(newSecondary)) {
      Alert.alert(
        'Invalid Hex Color',
        'Enter valid 6-digit hex codes like #0B132B and #6FFFE9.',
      );
      return;
    }
    addColorPair({
      name: newName.trim() || 'Custom Pair',
      primary: newPrimary,
      secondary: newSecondary,
    });
    setNewName('');
  };

  const contrast =
    isValidHexColor(newPrimary) && isValidHexColor(newSecondary)
      ? computeContrastRatio(newPrimary, newSecondary)
      : null;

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
        title="Color Pairs"
        backLabel="Settings"
        onBack={() => navigation.goBack()}
        subtitle="Primary = Background · Secondary = Text & Accent"
      />

      <BoxyCard theme={theme}>
        <View style={styles.swapRow}>
          <BoxyIconFrame theme={theme} icon={<SwapIcon size={18} color={theme.accent} />} />
          <View style={styles.flexOne}>
            <Text style={[styles.rowTitle, {color: theme.textPrimary}]}>
              Swap Primary & Secondary
            </Text>
            <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
              {swapColors
                ? `BG: ${theme.secondaryColor} · FG: ${theme.primaryColor}`
                : `BG: ${theme.primaryColor} · FG: ${theme.secondaryColor}`}
            </Text>
          </View>
          <Switch
            testID="swap-colors-toggle"
            value={swapColors}
            onValueChange={toggleSwapColors}
            {...boxySwitchProps(theme, swapColors)}
          />
        </View>
      </BoxyCard>

      <BoxySectionHeader theme={theme} label="Selected Color Preview" withDivider />
      <View
        style={[
          styles.previewCard,
          {backgroundColor: theme.background, borderColor: theme.cardBorder},
        ]}>
        <View
          style={[
            styles.previewInner,
            {backgroundColor: theme.surface, borderColor: theme.accent},
          ]}>
          <Text
            style={{
              color: theme.accent,
              fontFamily: BOXY_MONO_FONT,
              fontSize: 11,
              fontWeight: '800',
              letterSpacing: 1.4,
            }}>
            {theme.pairName.toUpperCase()}
            {theme.swapped ? ' · SWAPPED' : ''}
          </Text>
          <Text
            style={{
              color: theme.textPrimary,
              fontSize: 18,
              fontWeight: '900',
              fontFamily: theme.appFontFamily,
            }}>
            Primary & Secondary Live Theme
          </Text>
          <Text style={[styles.monoSub, {color: theme.textSecondary}]}>
            Applies across app UI, Solid Color Widget, Lockscreen, Notification, and Floating Pill.
          </Text>
          <View style={[styles.previewBtn, {backgroundColor: theme.accent}]}>
            <Text
              style={{
                color: theme.onAccent,
                fontFamily: BOXY_MONO_FONT,
                fontWeight: '800',
                fontSize: 11,
                letterSpacing: 1,
              }}>
              SAMPLE ACTION
            </Text>
          </View>
        </View>
      </View>

      <BoxySectionHeader theme={theme} label="Color Pairs" withDivider />
      <View style={styles.pairsGrid}>
        {colorPairs.map(pair => {
          const active = pair.id === selectedColorPairId;
          const cardBg = swapColors ? pair.secondary : pair.primary;
          const cardFg = swapColors ? pair.primary : pair.secondary;
          return (
            <Pressable
              key={pair.id}
              testID={`color-pair-${pair.id}`}
              onPress={() => selectColorPair(pair.id)}
              style={[
                styles.pairCard,
                {
                  backgroundColor: cardBg,
                  borderColor: active ? cardFg : theme.cardBorder,
                  borderWidth: active ? 2 : 1,
                },
              ]}>
              <View style={styles.pairTop}>
                <View style={styles.swatchDuo}>
                  <View
                    style={[
                      styles.squareDot,
                      {backgroundColor: pair.primary, borderColor: cardFg},
                    ]}
                  />
                  <View
                    style={[
                      styles.squareDot,
                      {backgroundColor: pair.secondary, borderColor: cardFg},
                    ]}
                  />
                </View>
                {pair.isCustom ? (
                  <Pressable onPress={() => deleteColorPair(pair.id)} hitSlop={8}>
                    <Text
                      style={{
                        color: cardFg,
                        fontFamily: BOXY_MONO_FONT,
                        fontSize: 12,
                        fontWeight: '900',
                      }}>
                      ✕
                    </Text>
                  </Pressable>
                ) : active ? (
                  <Text
                    style={{
                      color: cardFg,
                      fontFamily: BOXY_MONO_FONT,
                      fontSize: 12,
                      fontWeight: '900',
                    }}>
                    ✓
                  </Text>
                ) : null}
              </View>
              <Text style={{color: cardFg, fontWeight: '800', fontSize: 13}} numberOfLines={1}>
                {pair.name}
              </Text>
              <Text
                style={{
                  color: cardFg,
                  opacity: 0.78,
                  fontFamily: BOXY_MONO_FONT,
                  fontSize: 10,
                }}>
                {pair.primary} · {pair.secondary}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <BoxySectionHeader theme={theme} label="Add New Color Pair" withDivider />
      <BoxyCard theme={theme}>
        <TextInput
          value={newName}
          onChangeText={setNewName}
          placeholder="Pair name (e.g. Tokyo Neon)"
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

        <Text style={[styles.fieldTag, {color: theme.textSecondary}]}>
          1ST COLOR (PRIMARY)
        </Text>
        <View style={styles.hexRow}>
          <View
            style={[
              styles.hexPreview,
              {
                backgroundColor: isValidHexColor(newPrimary) ? newPrimary : '#000000',
                borderColor: theme.cardBorder,
              },
            ]}
          />
          <TextInput
            value={newPrimary}
            onChangeText={setNewPrimary}
            placeholder="#0B132B"
            autoCapitalize="characters"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              styles.flexOne,
              {
                backgroundColor: theme.surfaceElevated,
                color: theme.textPrimary,
                borderColor: theme.cardBorder,
              },
            ]}
          />
        </View>
        <View style={styles.swatchRow}>
          {QUICK_PRIMARY_SWATCHES.map(c => (
            <Pressable
              key={c}
              onPress={() => setNewPrimary(c)}
              style={[
                styles.miniSwatch,
                {
                  backgroundColor: c,
                  borderColor:
                    newPrimary.toUpperCase() === c ? theme.accent : theme.cardBorder,
                  borderWidth: newPrimary.toUpperCase() === c ? 2 : 1,
                },
              ]}
            />
          ))}
        </View>

        <Text style={[styles.fieldTag, {color: theme.textSecondary}]}>
          2ND COLOR (SECONDARY)
        </Text>
        <View style={styles.hexRow}>
          <View
            style={[
              styles.hexPreview,
              {
                backgroundColor: isValidHexColor(newSecondary) ? newSecondary : '#FFFFFF',
                borderColor: theme.cardBorder,
              },
            ]}
          />
          <TextInput
            value={newSecondary}
            onChangeText={setNewSecondary}
            placeholder="#6FFFE9"
            autoCapitalize="characters"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              styles.flexOne,
              {
                backgroundColor: theme.surfaceElevated,
                color: theme.textPrimary,
                borderColor: theme.cardBorder,
              },
            ]}
          />
        </View>
        <View style={styles.swatchRow}>
          {QUICK_SECONDARY_SWATCHES.map(c => (
            <Pressable
              key={c}
              onPress={() => setNewSecondary(c)}
              style={[
                styles.miniSwatch,
                {
                  backgroundColor: c,
                  borderColor:
                    newSecondary.toUpperCase() === c ? theme.accent : theme.cardBorder,
                  borderWidth: newSecondary.toUpperCase() === c ? 2 : 1,
                },
              ]}
            />
          ))}
        </View>

        {contrast !== null ? (
          <Text
            style={{
              color: contrast >= 4.5 ? theme.success : theme.warning,
              fontFamily: BOXY_MONO_FONT,
              fontSize: 11,
              fontWeight: '700',
            }}>
            Contrast ratio: {contrast}:1{' '}
            {contrast >= 4.5 ? '(Crisp readability)' : '(Low contrast warning)'}
          </Text>
        ) : null}

        <Pressable
          testID="add-color-pair-btn"
          onPress={handleAddPair}
          style={[styles.addBtn, {backgroundColor: theme.accent}]}>
          <Text
            style={{
              color: theme.onAccent,
              fontFamily: BOXY_MONO_FONT,
              fontWeight: '800',
              fontSize: 12,
              letterSpacing: 1,
            }}>
            ADD & APPLY COLOR PAIR
          </Text>
        </Pressable>
      </BoxyCard>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  flexOne: {flex: 1, gap: 2},
  swapRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
  rowTitle: {fontWeight: '800', fontSize: 15},
  monoSub: {fontFamily: BOXY_MONO_FONT, fontSize: 11, lineHeight: 16},
  previewCard: {borderRadius: 0, borderWidth: 1, padding: 8},
  previewInner: {borderRadius: 0, borderWidth: 1, padding: 14, gap: 8},
  previewBtn: {
    alignSelf: 'flex-start',
    borderRadius: 0,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 2,
  },
  pairsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 10},
  pairCard: {width: '48%', borderRadius: 0, padding: 12, gap: 6},
  pairTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  swatchDuo: {flexDirection: 'row', gap: 6},
  squareDot: {width: 16, height: 16, borderRadius: 0, borderWidth: 1},
  input: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: BOXY_MONO_FONT,
    fontSize: 13,
  },
  fieldTag: {
    fontFamily: BOXY_MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  hexRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  hexPreview: {width: 36, height: 36, borderRadius: 0, borderWidth: 1},
  swatchRow: {flexDirection: 'row', gap: 8, flexWrap: 'wrap'},
  miniSwatch: {width: 28, height: 28, borderRadius: 0},
  addBtn: {
    borderRadius: 0,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
});
