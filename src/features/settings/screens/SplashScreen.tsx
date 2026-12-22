import {LyrqMark} from '@/core/components/LyrqMark';
import React, {useEffect} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '@/app/navigation/types';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useTheme} from '@/core/theme/ThemeContext';
import {permissionService} from '@/services/permissions/permissionService';

type Props = NativeStackScreenProps<RootStackParamList, 'Splash'>;

export const SplashScreen: React.FC<Props> = ({navigation}) => {
  const theme = useTheme();
  const onboardingCompleted = useSettingsStore(s => s.onboardingCompleted);

  useEffect(() => {
    let active = true;
    const boot = async () => {
      const perms = await permissionService.getStatus().catch(() => null);
      if (!active) return;
      if (!onboardingCompleted && !perms?.notificationListener) {
        navigation.replace('PermissionSetup');
      } else {
        navigation.replace('HomeLyrics');
      }
    };
    const t = setTimeout(boot, 450);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [navigation, onboardingCompleted]);

  return (
    <View style={[styles.container, {backgroundColor: theme.background}]}>
      <LyrqMark size={56} color={theme.accent} />
      <Text style={[styles.logo, {color: theme.textPrimary, fontFamily: theme.appFontFamily}]}>
        LYRQ
      </Text>
      <Text style={[styles.tagline, {color: theme.textSecondary, fontFamily: theme.appFontFamily}]}>
        LIVE LYRICS
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8},
  logo: {fontSize: 44, fontWeight: '900', letterSpacing: 1.5},
  tagline: {fontSize: 11, fontWeight: '800', letterSpacing: 3},
});
