import {DEFAULT_MUSIC_GAP_MS} from '@/features/lyrics/synchronization/interlude';
import {DEFAULT_COLOR_PAIRS} from '@/core/constants/colorPairs';
import {
  DEFAULT_APP_FONT,
  DEFAULT_SURFACES_SETTINGS,
} from '@/core/constants/defaults';
import {normalizeHexColor} from '@/core/theme/themes';
import {
  AppFontSettings,
  ColorPair,
  CustomFontEntry,
  FloatingOverlaySurfaceConfig,
  isCanvasPresentation,
  LockscreenSurfaceConfig,
  LyricsDisplayMode,
  LyricsPresentationStyle,
  LyricsStyleSettings,
  NotificationSurfaceConfig,
  SurfacesSettings,
  SyncPreferenceMode,
  VisualEffectsSettings,
  WidgetSurfaceConfig,
} from '@/core/types';
import {
  generateRandomBackgroundPalette,
  normalizeRandomBackgroundPalette,
} from '@/features/visuals/utils/backgroundPalette';
import {normalizeVisualEffectType} from '@/features/visuals/utils/lyricsEnergy';
import {LyrqNative} from '@/native/android/LyrqNative';
import {normalizeLanguageCode} from '@/core/utils/syllabifier';
import {restoreLyricsStyle, restorePresentation} from '@/core/utils/lyricsSettingsMigration';
import {readJsonStorage, writeJsonStorage} from '@/services/storage/mmkvStorage';
import {create} from 'zustand';

const STORAGE_KEY = 'lyrq.settings.v1';

export const DEFAULT_VISUAL_EFFECTS: VisualEffectsSettings = {
  enabled: true,
  effectType: 'solid_color',
  randomPalette: generateRandomBackgroundPalette(1_735_689_600_000),
  grainIntensity: 0.055,
  transitionDurationMs: 680,
};

interface PersistedSettings {
  onboardingCompleted: boolean;
  defaultLyricsLanguage: string;
  foregroundServiceEnabled: boolean;
  autoLyricsSearch: boolean;
  autoSelectBestSync: boolean;
  preferredSyncMode: SyncPreferenceMode;
  autoConvertToPhoneme: boolean;
  lyricsSyncOffsetMs: number;
  musicGapMinimumMs: number;
  showAudioOutputIndicator: boolean;
  homeControlsAutoHide: boolean;
  homeControlsAutoHideMs: number;

  colorPairs: ColorPair[];
  selectedColorPairId: string;
  swapColors: boolean;

  appFont: AppFontSettings;
  customFonts: CustomFontEntry[];

  lyricsStyle: LyricsStyleSettings;
  lyricsPresentation: LyricsPresentationStyle;
  lyricsDisplayMode: LyricsDisplayMode;
  visualEffects: VisualEffectsSettings;
  surfaces: SurfacesSettings;

  liriqoEndpoint: string;
  liriqoApiKey: string;
  customLyricsEndpoint: string;
  customLyricsApiKey: string;
  geniusApiToken: string;
}

const rawInitial: Partial<PersistedSettings> = readJsonStorage<Partial<PersistedSettings>>(
  STORAGE_KEY,
  {},
);

const initialColorPairs =
  Array.isArray(rawInitial.colorPairs) && rawInitial.colorPairs.length > 0
    ? [...rawInitial.colorPairs, ...DEFAULT_COLOR_PAIRS.filter(p =>
        !rawInitial.colorPairs!.some(existing => existing.id === p.id),
      )]
    : DEFAULT_COLOR_PAIRS;

const initialVisualEffects: VisualEffectsSettings = {
  enabled: true,
  effectType: normalizeVisualEffectType(rawInitial.visualEffects?.effectType ?? DEFAULT_VISUAL_EFFECTS.effectType),
  randomPalette: normalizeRandomBackgroundPalette(rawInitial.visualEffects?.randomPalette),
  grainIntensity:
    typeof rawInitial.visualEffects?.grainIntensity === 'number'
      ? Math.min(0.12, Math.max(0, rawInitial.visualEffects.grainIntensity))
      : DEFAULT_VISUAL_EFFECTS.grainIntensity,
  transitionDurationMs:
    typeof rawInitial.visualEffects?.transitionDurationMs === 'number'
      ? Math.min(1_400, Math.max(240, Math.round(rawInitial.visualEffects.transitionDurationMs)))
      : DEFAULT_VISUAL_EFFECTS.transitionDurationMs,
};

const normalizeStoredSyncPref = (
  mode?: SyncPreferenceMode,
): SyncPreferenceMode => (mode === 'phoneme' ? 'syllable' : mode ?? 'auto_best');

const normalizeStoredDisplayMode = (
  mode?: LyricsDisplayMode,
): LyricsDisplayMode => (mode === 'phoneme' ? 'syllable' : mode ?? 'word');

const initialPresentation = restorePresentation(rawInitial.lyricsPresentation);
const savedLockscreen: Partial<LockscreenSurfaceConfig> & {visualEffect?: string} = {
  ...rawInitial.surfaces?.lockscreen,
};
delete savedLockscreen.visualEffect;
const widgetLines = rawInitial.surfaces?.widget?.linesCount;

const initialSurfaces: SurfacesSettings = {
  inAppAutoRotate:
    rawInitial.surfaces?.inAppAutoRotate ?? DEFAULT_SURFACES_SETTINGS.inAppAutoRotate,
  inAppKeepScreenAwake:
    rawInitial.surfaces?.inAppKeepScreenAwake ?? DEFAULT_SURFACES_SETTINGS.inAppKeepScreenAwake,
  widget: {
    ...DEFAULT_SURFACES_SETTINGS.widget,
    ...rawInitial.surfaces?.widget,
    linesCount: widgetLines === 1 || widgetLines === 2 ? widgetLines : 3,
  },
  lockscreen: {
    ...DEFAULT_SURFACES_SETTINGS.lockscreen,
    ...savedLockscreen,
    displayMode: normalizeStoredSyncPref(savedLockscreen.displayMode),
    followPlayerStyle: savedLockscreen.followPlayerStyle !== false,
    presentation: savedLockscreen.followPlayerStyle === false
      ? restorePresentation(savedLockscreen.presentation)
      : initialPresentation,
  },
  notification: {
    ...DEFAULT_SURFACES_SETTINGS.notification,
    ...(rawInitial.surfaces?.notification ?? {}),
  },
  floatingOverlay: {
    ...DEFAULT_SURFACES_SETTINGS.floatingOverlay,
    ...rawInitial.surfaces?.floatingOverlay,
    linesCount: rawInitial.surfaces?.floatingOverlay?.linesCount === 1 ? 1 : 2,
  },
};

const initialPersisted: PersistedSettings = {
  onboardingCompleted: rawInitial.onboardingCompleted ?? false,
  defaultLyricsLanguage:
    normalizeLanguageCode(rawInitial.defaultLyricsLanguage) !== 'und'
      ? normalizeLanguageCode(rawInitial.defaultLyricsLanguage)
      : 'en',
  foregroundServiceEnabled: rawInitial.foregroundServiceEnabled ?? true,
  autoLyricsSearch: rawInitial.autoLyricsSearch ?? true,
  autoSelectBestSync: rawInitial.autoSelectBestSync ?? true,
  preferredSyncMode: normalizeStoredSyncPref(rawInitial.preferredSyncMode),
  autoConvertToPhoneme: rawInitial.autoConvertToPhoneme ?? true,
  lyricsSyncOffsetMs: rawInitial.lyricsSyncOffsetMs ?? 0,
  musicGapMinimumMs: Math.min(10000, Math.max(1000, rawInitial.musicGapMinimumMs || DEFAULT_MUSIC_GAP_MS)),
  showAudioOutputIndicator: rawInitial.showAudioOutputIndicator ?? true,
  homeControlsAutoHide: rawInitial.homeControlsAutoHide ?? true,
  homeControlsAutoHideMs:
    typeof rawInitial.homeControlsAutoHideMs === 'number'
      ? Math.min(15_000, Math.max(1_500, Math.round(rawInitial.homeControlsAutoHideMs)))
      : 3_000,
  colorPairs: initialColorPairs,
  selectedColorPairId: rawInitial.selectedColorPairId ?? 'signal_green',
  swapColors: rawInitial.swapColors ?? false,
  appFont: {...DEFAULT_APP_FONT, ...(rawInitial.appFont ?? {})},
  customFonts: Array.isArray(rawInitial.customFonts) ? rawInitial.customFonts : [],
  lyricsStyle: restoreLyricsStyle(rawInitial.lyricsStyle),
  lyricsPresentation: initialPresentation,
  lyricsDisplayMode: normalizeStoredDisplayMode(rawInitial.lyricsDisplayMode),
  visualEffects: initialVisualEffects,
  surfaces: initialSurfaces,
  liriqoEndpoint: rawInitial.liriqoEndpoint ?? '',
  liriqoApiKey: rawInitial.liriqoApiKey ?? '',
  customLyricsEndpoint: rawInitial.customLyricsEndpoint ?? '',
  customLyricsApiKey: rawInitial.customLyricsApiKey ?? '',
  geniusApiToken: rawInitial.geniusApiToken ?? '',
};

interface SettingsStore extends PersistedSettings {
  updateSettings(patch: Partial<PersistedSettings>): void;
  selectColorPair(pairId: string): void;
  addColorPair(input: {name: string; primary: string; secondary: string}): ColorPair;
  deleteColorPair(pairId: string): void;
  toggleSwapColors(): void;
  updateAppFont(patch: Partial<AppFontSettings>): void;
  addCustomFont(entry: CustomFontEntry): void;
  removeCustomFont(fontId: string): Promise<void>;
  refreshCustomFontsFromNative(): Promise<void>;
  updateLyricsStyle(patch: Partial<LyricsStyleSettings>): void;
  updateVisualEffects(patch: Partial<VisualEffectsSettings>): void;
  regenerateRandomBackground(): void;
  updateSurfaces(patch: Partial<SurfacesSettings>): void;
  updateWidgetSurface(patch: Partial<WidgetSurfaceConfig>): void;
  updateLockscreenSurface(patch: Partial<LockscreenSurfaceConfig>): void;
  updateNotificationSurface(patch: Partial<NotificationSurfaceConfig>): void;
  updateFloatingOverlaySurface(patch: Partial<FloatingOverlaySurfaceConfig>): void;
  syncSurfacesToNative(): void;
}

function extractPersisted(s: SettingsStore): PersistedSettings {
  return {
    onboardingCompleted: s.onboardingCompleted,
    defaultLyricsLanguage:
      normalizeLanguageCode(s.defaultLyricsLanguage) !== 'und'
        ? normalizeLanguageCode(s.defaultLyricsLanguage)
        : 'en',
    foregroundServiceEnabled: s.foregroundServiceEnabled,
    autoLyricsSearch: s.autoLyricsSearch,
    autoSelectBestSync: s.autoSelectBestSync,
    preferredSyncMode: s.preferredSyncMode,
    autoConvertToPhoneme: s.autoConvertToPhoneme,
    lyricsSyncOffsetMs: s.lyricsSyncOffsetMs,
    musicGapMinimumMs: s.musicGapMinimumMs,
    showAudioOutputIndicator: s.showAudioOutputIndicator,
    homeControlsAutoHide: s.homeControlsAutoHide,
    homeControlsAutoHideMs: s.homeControlsAutoHideMs,
    colorPairs: s.colorPairs,
    selectedColorPairId: s.selectedColorPairId,
    swapColors: s.swapColors,
    appFont: s.appFont,
    customFonts: s.customFonts,
    lyricsStyle: s.lyricsStyle,
    lyricsPresentation: s.lyricsPresentation,
    lyricsDisplayMode: s.lyricsDisplayMode,
    visualEffects: s.visualEffects,
    surfaces: s.surfaces,
    liriqoEndpoint: s.liriqoEndpoint,
    liriqoApiKey: s.liriqoApiKey,
    customLyricsEndpoint: s.customLyricsEndpoint,
    customLyricsApiKey: s.customLyricsApiKey,
    geniusApiToken: s.geniusApiToken,
  };
}

function persist(state: PersistedSettings): void {
  writeJsonStorage(STORAGE_KEY, state);
}

function pushNativeSurfaceConfig(state: PersistedSettings): void {
  const pair =
    state.colorPairs.find(p => p.id === state.selectedColorPairId) ??
    state.colorPairs[0] ??
    DEFAULT_COLOR_PAIRS[0]!;
  const effectivePrimary = state.swapColors ? pair.secondary : pair.primary;
  const effectiveSecondary = state.swapColors ? pair.primary : pair.secondary;

  const customLyricsFont = state.customFonts.find(
    f => f.id === state.lyricsStyle.fontFamily || f.nativeFontName === state.lyricsStyle.fontFamily,
  );
  const appFamily = state.appFont.fontFamily;
  const customAppFont = state.customFonts.find(f => f.id === appFamily || f.nativeFontName === appFamily);

  const payload = {
    primaryColor: effectivePrimary,
    secondaryColor: effectiveSecondary,
    lyricsFontFamily: customLyricsFont?.nativeFontName ?? state.lyricsStyle.fontFamily,
    lyricsFontPath: customLyricsFont?.filePath ?? null,
    lyricsSyncOffsetMs: state.lyricsSyncOffsetMs,
    musicGapMinimumMs: state.musicGapMinimumMs,
    displayMode: state.lyricsDisplayMode,
    presentation: state.lyricsPresentation,
    widget: state.surfaces.widget,
    lockscreen: {
      ...state.surfaces.lockscreen,
      orbitFontFamily: customAppFont?.nativeFontName ?? appFamily,
      orbitFontPath: customAppFont?.filePath,
    },
    notification: state.surfaces.notification,
    floatingOverlay: state.surfaces.floatingOverlay,
  };

  LyrqNative.syncSurfaceConfig(JSON.stringify(payload)).catch(() => {});
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...initialPersisted,

  updateSettings: patch => {
    set(state => {
      if (patch.preferredSyncMode === 'phoneme') {
        patch = {...patch, preferredSyncMode: 'syllable'};
      }
      if (patch.lyricsDisplayMode === 'phoneme') {
        patch = {...patch, lyricsDisplayMode: 'syllable'};
      }
      // An app style change also resets the optional lock-screen override.
      if (patch.lyricsPresentation) {
        patch = {...patch, surfaces: {
          ...state.surfaces,
          lockscreen: {...state.surfaces.lockscreen, followPlayerStyle: true, presentation: patch.lyricsPresentation},
        }};
      }
      const next = extractPersisted({...state, ...patch});
      persist(next);
      if (patch.foregroundServiceEnabled !== undefined) {
        LyrqNative.setForegroundServiceEnabled(next.foregroundServiceEnabled).catch(() => {});
      }
      if (
        patch.lyricsSyncOffsetMs !== undefined ||
        patch.musicGapMinimumMs !== undefined ||
        patch.lyricsDisplayMode !== undefined ||
        patch.lyricsPresentation !== undefined
      ) {
        pushNativeSurfaceConfig(next);
      }
      return patch;
    });
  },

  selectColorPair: pairId => {
    set(state => {
      const exists = state.colorPairs.some(p => p.id === pairId);
      if (!exists) return state;
      const next = extractPersisted({...state, selectedColorPairId: pairId});
      persist(next);
      pushNativeSurfaceConfig(next);
      return {selectedColorPairId: pairId};
    });
  },

  addColorPair: ({name, primary, secondary}) => {
    const pair: ColorPair = {
      id: `pair_${Date.now()}`,
      name: name.trim() || 'Custom Pair',
      primary: normalizeHexColor(primary, '#09090E'),
      secondary: normalizeHexColor(secondary, '#FF5E7E'),
      isCustom: true,
    };
    set(state => {
      const colorPairs = [...state.colorPairs, pair];
      const next = extractPersisted({
        ...state,
        colorPairs,
        selectedColorPairId: pair.id,
      });
      persist(next);
      pushNativeSurfaceConfig(next);
      return {colorPairs, selectedColorPairId: pair.id};
    });
    return pair;
  },

  deleteColorPair: pairId => {
    set(state => {
      const target = state.colorPairs.find(p => p.id === pairId);
      if (!target || !target.isCustom) return state;
      const colorPairs = state.colorPairs.filter(p => p.id !== pairId);
      const selectedColorPairId =
        state.selectedColorPairId === pairId
          ? colorPairs[0]?.id ?? DEFAULT_COLOR_PAIRS[0]!.id
          : state.selectedColorPairId;
      const next = extractPersisted({...state, colorPairs, selectedColorPairId});
      persist(next);
      pushNativeSurfaceConfig(next);
      return {colorPairs, selectedColorPairId};
    });
  },

  toggleSwapColors: () => {
    set(state => {
      const swapColors = !state.swapColors;
      const next = extractPersisted({...state, swapColors});
      persist(next);
      pushNativeSurfaceConfig(next);
      return {swapColors};
    });
  },

  updateAppFont: patch => {
    set(state => {
      const appFont = {...state.appFont, ...patch};
      const next = extractPersisted({...state, appFont});
      persist(next);
      if (patch.fontFamily !== undefined && isCanvasPresentation(next.surfaces.lockscreen.presentation)) {
        pushNativeSurfaceConfig(next);
      }
      return {appFont};
    });
  },

  addCustomFont: entry => {
    set(state => {
      const filtered = state.customFonts.filter(f => f.id !== entry.id);
      const customFonts = [...filtered, entry];
      const next = extractPersisted({...state, customFonts});
      persist(next);
      pushNativeSurfaceConfig(next);
      return {customFonts};
    });
  },

  removeCustomFont: async fontId => {
    await LyrqNative.deleteCustomFont(fontId).catch(() => false);
    set(state => {
      const customFonts = state.customFonts.filter(f => f.id !== fontId);
      const appFont =
        state.appFont.fontFamily === fontId
          ? {...state.appFont, fontFamily: 'poppins'}
          : state.appFont;
      const lyricsStyle =
        state.lyricsStyle.fontFamily === fontId
          ? {...state.lyricsStyle, fontFamily: 'poppins'}
          : state.lyricsStyle;
      const next = extractPersisted({...state, customFonts, appFont, lyricsStyle});
      persist(next);
      pushNativeSurfaceConfig(next);
      return {customFonts, appFont, lyricsStyle};
    });
  },

  refreshCustomFontsFromNative: async () => {
    const fonts = await LyrqNative.listCustomFonts().catch(() => null);
    if (!fonts) return;
    set(state => {
      const next = extractPersisted({...state, customFonts: fonts});
      persist(next);
      return {customFonts: fonts};
    });
  },

  updateLyricsStyle: patch => {
    set(state => {
      const lyricsStyle = {...state.lyricsStyle, ...patch};
      const next = extractPersisted({...state, lyricsStyle});
      persist(next);
      if (patch.fontFamily !== undefined || patch.fontSize !== undefined) {
        pushNativeSurfaceConfig(next);
      }
      return {lyricsStyle};
    });
  },

  updateVisualEffects: patch => {
    set(state => {
      const visualEffects: VisualEffectsSettings = {
        ...state.visualEffects,
        ...patch,
        enabled: true,
        effectType: normalizeVisualEffectType(patch.effectType ?? state.visualEffects.effectType),
        randomPalette: normalizeRandomBackgroundPalette(
          patch.randomPalette ?? state.visualEffects.randomPalette,
        ),
        grainIntensity: Math.min(
          0.12,
          Math.max(0, patch.grainIntensity ?? state.visualEffects.grainIntensity),
        ),
        transitionDurationMs: Math.min(
          1_400,
          Math.max(
            240,
            Math.round(patch.transitionDurationMs ?? state.visualEffects.transitionDurationMs),
          ),
        ),
      };
      const next = extractPersisted({...state, visualEffects});
      persist(next);
      return {visualEffects};
    });
  },

  regenerateRandomBackground: () => {
    set(state => {
      const nextSeed = Math.max(
        Date.now(),
        (state.visualEffects.randomPalette?.generatedAt ?? 0) + 1,
      );
      const visualEffects: VisualEffectsSettings = {
        ...state.visualEffects,
        enabled: true,
        effectType: 'random',
        randomPalette: generateRandomBackgroundPalette(nextSeed),
      };
      const next = extractPersisted({...state, visualEffects});
      persist(next);
      return {visualEffects};
    });
  },

  updateSurfaces: patch => {
    set(state => {
      const surfaces = {...state.surfaces, ...patch};
      const next = extractPersisted({...state, surfaces});
      persist(next);
      if (patch.inAppAutoRotate !== undefined) {
        LyrqNative.setAutoRotate(surfaces.inAppAutoRotate).catch(() => {});
      }
      if (patch.inAppKeepScreenAwake !== undefined) {
        LyrqNative.setKeepScreenAwake(surfaces.inAppKeepScreenAwake).catch(() => {});
      }
      pushNativeSurfaceConfig(next);
      return {surfaces};
    });
  },

  updateWidgetSurface: patch => {
    const prev = get().surfaces;
    get().updateSurfaces({widget: {...prev.widget, ...patch}});
  },

  updateLockscreenSurface: patch => {
    const prev = get().surfaces;
    const sanitizedPatch =
      patch.displayMode === 'phoneme' ? {...patch, displayMode: 'syllable' as const} : patch;
    get().updateSurfaces({lockscreen: {
      ...prev.lockscreen, ...(sanitizedPatch.presentation ? {followPlayerStyle: false} : {}), ...sanitizedPatch,
    }});
  },

  updateNotificationSurface: patch => {
    const prev = get().surfaces;
    get().updateSurfaces({notification: {...prev.notification, ...patch}});
  },

  updateFloatingOverlaySurface: patch => {
    const prev = get().surfaces;
    get().updateSurfaces({floatingOverlay: {...prev.floatingOverlay, ...patch}});
  },

  syncSurfacesToNative: () => {
    pushNativeSurfaceConfig(extractPersisted(get()));
  },
}));
