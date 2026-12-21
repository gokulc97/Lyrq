import React from 'react';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {CreateLyricsScreen} from '@/features/lyrics/screens/CreateLyricsScreen';
import {FullScreenLyricsScreen} from '@/features/lyrics/screens/FullScreenLyricsScreen';
import {HomeLyricsScreen} from '@/features/lyrics/screens/HomeLyricsScreen';
import {LyricsAnimationStudioScreen} from '@/features/lyrics/screens/LyricsAnimationStudioScreen';
import {LyricsDetailsScreen} from '@/features/lyrics/screens/LyricsDetailsScreen';
import {LyricsLibraryScreen} from '@/features/lyrics/screens/LyricsLibraryScreen';
import {LyricsSearchScreen} from '@/features/lyrics/screens/LyricsSearchScreen';
import {LyricsSyncEditorScreen} from '@/features/lyrics/screens/LyricsSyncEditorScreen';
import {FullScreenMusicPlayerScreen} from '@/features/music/screens/FullScreenMusicPlayerScreen';
import {MusicSourcesScreen} from '@/features/music/screens/MusicSourcesScreen';
import {AboutDiagnosticsScreen} from '@/features/settings/screens/AboutDiagnosticsScreen';
import {ColorSettingsScreen} from '@/features/settings/screens/ColorSettingsScreen';
import {FontSettingsScreen} from '@/features/settings/screens/FontSettingsScreen';
import {LyricsSettingsScreen} from '@/features/settings/screens/LyricsSettingsScreen';
import {LyricsSyncSettingsScreen} from '@/features/settings/screens/LyricsSyncSettingsScreen';
import {PermissionSetupScreen} from '@/features/settings/screens/PermissionSetupScreen';
import {SettingsHubScreen} from '@/features/settings/screens/SettingsHubScreen';
import {SplashScreen} from '@/features/settings/screens/SplashScreen';
import {SurfaceCustomizationScreen} from '@/features/settings/screens/SurfaceCustomizationScreen';
import {RootStackParamList} from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Splash"
        screenOptions={{
          headerShown: false,
          animation: 'fade',
        }}>
        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="PermissionSetup" component={PermissionSetupScreen} />
        <Stack.Screen name="HomeLyrics" component={HomeLyricsScreen} />
        <Stack.Screen name="FullScreenLyrics" component={FullScreenLyricsScreen} />
        <Stack.Screen name="FullScreenMusicPlayer" component={FullScreenMusicPlayerScreen} />
        <Stack.Screen name="LyricsSearch" component={LyricsSearchScreen} />
        <Stack.Screen name="LyricsLibrary" component={LyricsLibraryScreen} />
        <Stack.Screen name="CreateLyrics" component={CreateLyricsScreen} />
        <Stack.Screen name="LyricsSyncEditor" component={LyricsSyncEditorScreen} />
        <Stack.Screen name="LyricsDetails" component={LyricsDetailsScreen} />
        <Stack.Screen name="LyricsAnimationStudio" component={LyricsAnimationStudioScreen} />
        <Stack.Screen name="SettingsHub" component={SettingsHubScreen} />
        <Stack.Screen name="FontSettings" component={FontSettingsScreen} />
        <Stack.Screen name="ColorSettings" component={ColorSettingsScreen} />
        <Stack.Screen name="LyricsSettings" component={LyricsSettingsScreen} />
        <Stack.Screen name="SurfaceCustomization" component={SurfaceCustomizationScreen} />
        <Stack.Screen name="LyricsSyncSettings" component={LyricsSyncSettingsScreen} />
        <Stack.Screen name="MusicSources" component={MusicSourcesScreen} />
        <Stack.Screen name="AboutDiagnostics" component={AboutDiagnosticsScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
};
