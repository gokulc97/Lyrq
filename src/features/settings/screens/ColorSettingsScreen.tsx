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
import {BackArrowIcon, SwapIcon} from '@/core/components/LyricsIcons';
import {useSafeInsets} from '@/core/hooks/useSafeInsets';
import {useTheme} from '@/core/theme/ThemeContext';
import {computeContrastRatio, isValidHexColor} from '@/core/theme/themes';
import {radii, spacing} from '@/core/theme/tokens';

type Props = NativeStackScreenProps<RootStackParamList, 'ColorSettings'>;

const QUICK_PRIMARY_SWATCHES = ['#09090E', '#081426', '#121212', '#071F18', '#1E0F29', '#F8FAFC'];
const QUICK_SECONDARY_SWATCHES = ['#FF5E7E', '#67E8F9', '#F5EFE6', '#5EEAD4', '#FBBF24', '#0F172A'];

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
      Alert.alert('Invalid Hex Color', 'Enter valid 6-digit hex codes like #0B132B and #6FFFE9.');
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
      <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
        <BackArrowIcon size={20} color={theme.textPrimary} />
        <Text style={{color: theme.textSecondary, fontWeight: '700'}}>Settings</Text>
      </Pressable>

      <Text style={[styles.heading, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
        Color Pairs
      </Text>
      <Text style={{color: theme.textSecondary, fontSize: 13}}>
        1st color acts as Primary (Background) and 2nd color as Secondary (Text & Accent). Toggle Swap to flip them app-wide.
      </Text>

      {/* Swap Colors Toggle */}
      <View style={[styles.swapCard, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <View style={styles.swapLeft}>
          <SwapIcon size={20} color={theme.accent} />
          <View style={{flex: 1}}>
            <Text style={{color: theme.textPrimary, fontWeight: '800', fontSize: 15}}>
              Swap Primary & Secondary
            </Text>
            <Text style={{color: theme.textSecondary, fontSize: 11}}>
              {swapColors
                ? `Background: ${theme.secondaryColor} · Text: ${theme.primaryColor}`
                : `Background: ${theme.primaryColor} · Text: ${theme.secondaryColor}`}
            </Text>
          </View>
        </View>
        <Switch testID="swap-colors-toggle" value={swapColors} onValueChange={toggleSwapColors} />
      </View>

      {/* Live Preview */}
      <Text style={[styles.section, {color: theme.textMuted}]}>SELECTED COLOR PREVIEW</Text>
      <View style={[styles.previewCard, {backgroundColor: theme.background, borderColor: theme.cardBorder}]}>
        <View style={[styles.previewInner, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
          <Text style={{color: theme.accent, fontSize: 11, fontWeight: '900', letterSpacing: 1.1}}>
            {theme.pairName.toUpperCase()} {theme.swapped ? '· SWAPPED' : ''}
          </Text>
          <Text style={{color: theme.textPrimary, fontSize: 18, fontWeight: '900'}}>
            Primary & Secondary Live Theme
          </Text>
          <Text style={{color: theme.textSecondary, fontSize: 12}}>
            Applies to the entire app, Solid Color Widget, Solid Color Lockscreen, Notification, and Floating Pill.
          </Text>
          <View style={[styles.previewBtn, {backgroundColor: theme.accent}]}>
            <Text style={{color: theme.onAccent, fontWeight: '800', fontSize: 12}}>
              Sample Button
            </Text>
          </View>
        </View>
      </View>

      {/* Default & Custom Pairs Grid */}
      <Text style={[styles.section, {color: theme.textMuted}]}>COLOR PAIRS</Text>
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
                  borderWidth: active ? 2.5 : 1,
                },
              ]}>
              <View style={styles.pairTop}>
                <View style={styles.swatchDuo}>
                  <View style={[styles.dot, {backgroundColor: pair.primary, borderColor: cardFg}]} />
                  <View style={[styles.dot, {backgroundColor: pair.secondary, borderColor: cardFg}]} />
                </View>
                {pair.isCustom ? (
                  <Pressable onPress={() => deleteColorPair(pair.id)} hitSlop={8}>
                    <Text style={{color: cardFg, fontSize: 12, fontWeight: '900'}}>✕</Text>
                  </Pressable>
                ) : active ? (
                  <Text style={{color: cardFg, fontSize: 12, fontWeight: '900'}}>✓</Text>
                ) : null}
              </View>
              <Text style={{color: cardFg, fontWeight: '800', fontSize: 13}} numberOfLines={1}>
                {pair.name}
              </Text>
              <Text style={{color: cardFg, opacity: 0.72, fontSize: 10}}>
                {pair.primary} · {pair.secondary}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Add New Color Pair */}
      <Text style={[styles.section, {color: theme.textMuted}]}>ADD NEW COLOR PAIR</Text>
      <View style={[styles.card, {backgroundColor: theme.surface, borderColor: theme.cardBorder}]}>
        <TextInput
          value={newName}
          onChangeText={setNewName}
          placeholder="Pair name (e.g. Tokyo Neon)"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.input,
            {backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
          ]}
        />

        <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '800'}}>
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
              {flex: 1, backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
            ]}
          />
        </View>
        <View style={styles.swatchRow}>
          {QUICK_PRIMARY_SWATCHES.map(c => (
            <Pressable
              key={c}
              onPress={() => setNewPrimary(c)}
              style={[styles.miniSwatch, {backgroundColor: c, borderColor: theme.cardBorder}]}
            />
          ))}
        </View>

        <Text style={{color: theme.textSecondary, fontSize: 11, fontWeight: '800'}}>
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
              {flex: 1, backgroundColor: theme.surfaceElevated, color: theme.textPrimary, borderColor: theme.cardBorder},
            ]}
          />
        </View>
        <View style={styles.swatchRow}>
          {QUICK_SECONDARY_SWATCHES.map(c => (
            <Pressable
              key={c}
              onPress={() => setNewSecondary(c)}
              style={[styles.miniSwatch, {backgroundColor: c, borderColor: theme.cardBorder}]}
            />
          ))}
        </View>

        {contrast !== null ? (
          <Text style={{color: contrast >= 4.5 ? theme.success : theme.warning, fontSize: 11, fontWeight: '700'}}>
            Contrast ratio: {contrast}:1 {contrast >= 4.5 ? '(Crisp readability)' : '(Low contrast warning)'}
          </Text>
        ) : null}

        <Pressable
          testID="add-color-pair-btn"
          onPress={handleAddPair}
          style={[styles.addBtn, {backgroundColor: theme.accent}]}>
          <Text style={{color: theme.onAccent, fontWeight: '800', fontSize: 14}}>
            Add & Apply Color Pair
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: spacing.lg, gap: 12},
  backBtn: {flexDirection: 'row', alignItems: 'center', gap: 4},
  heading: {fontSize: 26, fontWeight: '900'},
  section: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 6},
  swapCard: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  swapLeft: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10},
  previewCard: {borderWidth: 1, borderRadius: radii.lg, padding: 10},
  previewInner: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 6},
  previewBtn: {alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.pill, marginTop: 4},
  pairsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 10},
  pairCard: {width: '48%', borderRadius: radii.md, padding: 12, gap: 6},
  pairTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  swatchDuo: {flexDirection: 'row', gap: 5},
  dot: {width: 18, height: 18, borderRadius: 9, borderWidth: 1},
  card: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 10},
  input: {borderWidth: 1, borderRadius: radii.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14},
  hexRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  hexPreview: {width: 36, height: 36, borderRadius: 10, borderWidth: 1},
  swatchRow: {flexDirection: 'row', gap: 8, flexWrap: 'wrap'},
  miniSwatch: {width: 28, height: 28, borderRadius: 14, borderWidth: 1},
  addBtn: {borderRadius: radii.pill, paddingVertical: 12, alignItems: 'center', marginTop: 4},
});
