import React, {createContext, useContext, useMemo} from 'react';
import {DEFAULT_COLOR_PAIRS} from '@/core/constants/colorPairs';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {AppTheme, createThemeFromColorPair} from './themes';

const ThemeContext = createContext<AppTheme>(
  createThemeFromColorPair(DEFAULT_COLOR_PAIRS[0]!, false),
);

export const ThemeProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const colorPairs = useSettingsStore(s => s.colorPairs);
  const selectedColorPairId = useSettingsStore(s => s.selectedColorPairId);
  const swapColors = useSettingsStore(s => s.swapColors);
  const appFont = useSettingsStore(s => s.appFont);
  const customFonts = useSettingsStore(s => s.customFonts);

  const theme = useMemo(() => {
    const activePair =
      colorPairs.find(p => p.id === selectedColorPairId) ??
      colorPairs[0] ??
      DEFAULT_COLOR_PAIRS[0]!;
    return createThemeFromColorPair(activePair, swapColors, appFont, customFonts);
  }, [colorPairs, selectedColorPairId, swapColors, appFont, customFonts]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
};

export function useTheme(): AppTheme {
  return useContext(ThemeContext);
}
