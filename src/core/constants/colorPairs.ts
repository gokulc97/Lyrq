import {ColorPair} from '@/core/types';

/**
 * Curated high-contrast duotone pairs.
 * 1st color = Primary (default background), 2nd color = Secondary (default text/accent).
 * Toggling Swap Colors flips Primary <-> Secondary app-wide.
 */
export const DEFAULT_COLOR_PAIRS: ColorPair[] = [
  {
    id: 'obsidian_rose',
    name: 'Obsidian Rose',
    primary: '#09090E',
    secondary: '#FF5E7E',
  },
  {
    id: 'midnight_ice',
    name: 'Midnight Ice',
    primary: '#081426',
    secondary: '#67E8F9',
  },
  {
    id: 'editorial_ink',
    name: 'Editorial Ink',
    primary: '#121212',
    secondary: '#F5EFE6',
  },
  {
    id: 'emerald_mist',
    name: 'Emerald Mist',
    primary: '#071F18',
    secondary: '#5EEAD4',
  },
  {
    id: 'velvet_sunset',
    name: 'Velvet Sunset',
    primary: '#1E0F29',
    secondary: '#FDBA74',
  },
  {
    id: 'crimson_vinyl',
    name: 'Crimson Vinyl',
    primary: '#26090F',
    secondary: '#FDA4AF',
  },
  {
    id: 'cobalt_amber',
    name: 'Cobalt Amber',
    primary: '#0B1B3B',
    secondary: '#FBBF24',
  },
  {
    id: 'espresso_cream',
    name: 'Espresso Cream',
    primary: '#1B130F',
    secondary: '#FDE68A',
  },
  {
    id: 'neon_violet',
    name: 'Neon Violet',
    primary: '#0E091E',
    secondary: '#C4B5FD',
  },
  {
    id: 'daylight_paper',
    name: 'Daylight Paper',
    primary: '#F8FAFC',
    secondary: '#0F172A',
  },
  {
    id: 'signal_green',
    name: 'Signal Green',
    primary: '#101110',
    secondary: '#20DB69',
  },
];
