import React from 'react';
import {Pressable, StyleSheet, Text, View, ViewStyle} from 'react-native';
import {BackArrowIcon, ChevronRightIcon} from '@/core/components/LyricsIcons';
import {AppTheme, hexWithAlpha} from '@/core/theme/themes';

export const BOXY_MONO_FONT = 'monospace';

export function boxySwitchProps(theme: AppTheme, value: boolean) {
  return {
    trackColor: {
      false: theme.surfaceElevated,
      true: hexWithAlpha(theme.accent, 0.45),
    },
    thumbColor: value ? theme.accent : theme.textSecondary,
    ios_backgroundColor: theme.surfaceElevated,
  };
}

interface BoxyScreenHeaderProps {
  theme: AppTheme;
  title: string;
  backLabel?: string;
  onBack?: () => void;
  subtitle?: string;
  rightSlot?: React.ReactNode;
}

export const BoxyScreenHeader: React.FC<BoxyScreenHeaderProps> = ({
  theme,
  title,
  backLabel = 'Back',
  onBack,
  subtitle,
  rightSlot,
}) => {
  const borderSubtle = hexWithAlpha(theme.accent, 0.72);
  return (
    <View style={styles.headerWrap}>
      {(onBack || rightSlot) ? (
        <View style={styles.topActionBar}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={backLabel}
              style={({pressed}) => [styles.backBtn, {opacity: pressed ? 0.65 : 1}]}>
              <View
                style={[
                  styles.backIconBox,
                  {
                    borderColor: borderSubtle,
                    backgroundColor: hexWithAlpha(theme.accent, 0.08),
                  },
                ]}>
                <BackArrowIcon size={13} color={theme.accent} />
              </View>
              <Text style={[styles.backLabel, {color: theme.textPrimary}]}>
                {backLabel}
              </Text>
            </Pressable>
          ) : (
            <View />
          )}
          {rightSlot ?? null}
        </View>
      ) : null}

      <Text
        style={[
          styles.screenTitle,
          {color: theme.textPrimary, fontFamily: theme.appFontFamily},
        ]}>
        {title.toUpperCase()}
      </Text>

      {subtitle ? (
        <Text style={[styles.headerSub, {color: theme.textSecondary}]}>
          {subtitle}
        </Text>
      ) : null}

      <View style={[styles.headerAccentRule, {backgroundColor: theme.accent}]} />
    </View>
  );
};

interface BoxySectionHeaderProps {
  theme: AppTheme;
  label: string;
  withDivider?: boolean;
}

export const BoxySectionHeader: React.FC<BoxySectionHeaderProps> = ({
  theme,
  label,
  withDivider = false,
}) => (
  <View style={styles.sectionWrap}>
    {withDivider ? (
      <View
        style={[
          styles.sectionDivider,
          {backgroundColor: hexWithAlpha(theme.accent, 0.24)},
        ]}
      />
    ) : null}
    <Text style={[styles.sectionText, {color: theme.textMuted}]}>
      {label.toUpperCase()}
    </Text>
  </View>
);

export const BoxyIconFrame: React.FC<{
  theme: AppTheme;
  icon: React.ReactNode;
  size?: number;
}> = ({theme, icon, size = 40}) => (
  <View
    style={[
      styles.iconFrame,
      {
        width: size,
        height: size,
        borderColor: hexWithAlpha(theme.accent, 0.72),
        backgroundColor: hexWithAlpha(theme.accent, 0.07),
      },
    ]}>
    {icon}
  </View>
);

export const BoxyChevronBox: React.FC<{theme: AppTheme}> = ({theme}) => (
  <View
    style={[
      styles.chevronBox,
      {
        borderColor: theme.cardBorder,
        backgroundColor: hexWithAlpha(theme.textPrimary, 0.02),
      },
    ]}>
    <ChevronRightIcon size={14} color={theme.textSecondary} />
  </View>
);

interface BoxyNavRowProps {
  theme: AppTheme;
  title: string;
  subtitle: string;
  icon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  onPress: () => void;
  testID?: string;
}

export const BoxyNavRow: React.FC<BoxyNavRowProps> = ({
  theme,
  title,
  subtitle,
  icon,
  rightSlot,
  onPress,
  testID,
}) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    accessibilityRole="button"
    style={({pressed}) => [
      styles.navCard,
      {
        backgroundColor: pressed ? theme.surfaceElevated : theme.surface,
        borderColor: theme.cardBorder,
      },
    ]}>
    {icon ? <BoxyIconFrame theme={theme} icon={icon} /> : null}
    <View style={styles.navTextCol}>
      <Text
        style={[
          styles.navTitle,
          {color: theme.textPrimary, fontFamily: theme.appFontFamily},
        ]}>
        {title}
      </Text>
      <Text style={[styles.navSub, {color: theme.textSecondary}]} numberOfLines={2}>
        {subtitle}
      </Text>
    </View>
    {rightSlot}
    <BoxyChevronBox theme={theme} />
  </Pressable>
);

export const BoxyCard: React.FC<{
  theme: AppTheme;
  active?: boolean;
  style?: ViewStyle;
  children: React.ReactNode;
}> = ({theme, active = false, style, children}) => (
  <View
    style={[
      styles.card,
      {
        backgroundColor: theme.surface,
        borderColor: active ? theme.accent : theme.cardBorder,
        borderWidth: active ? 1.5 : 1,
      },
      style,
    ]}>
    {children}
  </View>
);

export const BoxyStepperButtons: React.FC<{
  theme: AppTheme;
  onDecrement: () => void;
  onIncrement: () => void;
  decLabel?: string;
  incLabel?: string;
}> = ({theme, onDecrement, onIncrement, decLabel = '-', incLabel = '+'}) => (
  <View style={styles.stepRow}>
    <Pressable
      onPress={onDecrement}
      accessibilityRole="button"
      style={({pressed}) => [
        styles.stepBtn,
        {
          backgroundColor: pressed ? theme.surfaceElevated : hexWithAlpha(theme.textPrimary, 0.04),
          borderColor: theme.cardBorder,
        },
      ]}>
      <Text style={[styles.stepBtnText, {color: theme.textPrimary}]}>{decLabel}</Text>
    </Pressable>
    <Pressable
      onPress={onIncrement}
      accessibilityRole="button"
      style={({pressed}) => [
        styles.stepBtn,
        {
          backgroundColor: pressed ? theme.surfaceElevated : hexWithAlpha(theme.textPrimary, 0.04),
          borderColor: theme.cardBorder,
        },
      ]}>
      <Text style={[styles.stepBtnText, {color: theme.textPrimary}]}>{incLabel}</Text>
    </Pressable>
  </View>
);

const styles = StyleSheet.create({
  headerWrap: {
    gap: 6,
    marginBottom: 4,
  },
  topActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backIconBox: {
    width: 24,
    height: 24,
    borderRadius: 0,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backLabel: {
    fontFamily: BOXY_MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  screenTitle: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  headerSub: {
    fontFamily: BOXY_MONO_FONT,
    fontSize: 12,
    lineHeight: 18,
  },
  headerAccentRule: {
    height: 2,
    width: '100%',
    marginTop: 6,
  },
  sectionWrap: {
    marginTop: 8,
    marginBottom: 2,
    gap: 10,
  },
  sectionDivider: {
    height: 1,
    width: '100%',
  },
  sectionText: {
    fontFamily: BOXY_MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2.1,
  },
  iconFrame: {
    borderRadius: 0,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronBox: {
    width: 30,
    height: 30,
    borderRadius: 0,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navCard: {
    borderRadius: 0,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  navTextCol: {
    flex: 1,
    gap: 3,
  },
  navTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  navSub: {
    fontFamily: BOXY_MONO_FONT,
    fontSize: 11.5,
    lineHeight: 16,
  },
  card: {
    borderRadius: 0,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  stepRow: {
    flexDirection: 'row',
    gap: 8,
  },
  stepBtn: {
    borderRadius: 0,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 6,
    minWidth: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontFamily: BOXY_MONO_FONT,
    fontSize: 13,
    fontWeight: '800',
  },
});
