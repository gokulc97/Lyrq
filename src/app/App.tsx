import React, {useEffect} from 'react';
import {StatusBar} from 'react-native';
import {useTheme} from '@/core/theme/ThemeContext';
import {initializeMusicSessionBridge} from '@/features/music/services/musicSessionService';
import {startLyricsPlaybackClock} from '@/features/music/services/lyricsPlaybackClock';
import {RootNavigator} from './navigation/RootNavigator';
import {AppProviders} from './providers/AppProviders';

const AppRuntimeBridge: React.FC<{children: React.ReactNode}> = ({children}) => {
  const theme = useTheme();

  useEffect(() => {
    const stopClock = startLyricsPlaybackClock();
    let disposed = false;
    let cleanup: (() => void) | undefined;
    initializeMusicSessionBridge()
      .then(unsub => {
        if (disposed) unsub();
        else cleanup = unsub;
      })
      .catch(() => {});

    return () => {
      disposed = true;
      stopClock();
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
