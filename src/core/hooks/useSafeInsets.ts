import {useContext} from 'react';
import {EdgeInsets, SafeAreaInsetsContext} from 'react-native-safe-area-context';

const ZERO_INSETS: EdgeInsets = {top: 0, right: 0, bottom: 0, left: 0};

/**
 * Safely reads SafeArea insets (camera notch, navigation bars) when inside SafeAreaProvider,
 * falling back to zero insets in isolated unit-test renders.
 */
export function useSafeInsets(): EdgeInsets {
  return useContext(SafeAreaInsetsContext) ?? ZERO_INSETS;
}
