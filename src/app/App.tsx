import React, {useEffect} from 'react';
import {StatusBar} from 'react-native';
import {useTheme} from '@/core/theme/ThemeContext';
import {initializeMusicSessionBridge} from '@/features/music/services/musicSessionService';
import {useMusicStore} from '@/app/store/useMusicStore';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {RootNavigator} from './navigation/RootNavigator';
import {AppProviders} from './providers/AppProviders';

const AppRuntimeBridge: React.FC<{children: React.ReactNode}> = ({children}) => {
  const theme = useTheme();

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    initializeMusicSessionBridge()
      .then(unsub => {
        cleanup = unsub;
      })
      .catch(() => {});

    const timer = setInterval(() => {
      const music = useMusicStore.getState();
      if (music.session?.isPlaying) {
        music.tickPosition();
        const pos = useMusicStore.getState().interpolatedPositionMs;
        const {lyricsSyncOffsetMs, lyricsDisplayMode} = useSettingsStore.getState();
        useLyricsStore.getState().updatePosition(pos + lyricsSyncOffsetMs, lyricsDisplayMode);
      }
    }, 100);

    return () => {
      clearInterval(timer);
      cleanup?.();
    };
  }, []);

  return (
    <>
      <StatusBar
        hidden
        translucent
        backgroundColor="transparent"
        barStyle={theme.isLight ? 'dark-content' : 'light-content'}
      />
      {children}
    </>
  );
};

export const App: React.FC = () => {
  return (
    <AppProviders>
      <AppRuntimeBridge>
        <RootNavigator />
      </AppRuntimeBridge>
    </AppProviders>
  );
};

export default App;
