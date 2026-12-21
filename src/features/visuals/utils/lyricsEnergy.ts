import {VisualEffectType} from '@/core/types';

/**
 * Shared option registry for every lyrics-background chooser. The file name is retained to
 * avoid a needless navigation-wide rename; the cadence-reactive visual system is gone.
 */
export interface VisualEffectPresetOption {
  id: VisualEffectType;
  label: string;
  desc: string;
  badge: string;
}

export const VISUAL_EFFECT_OPTIONS: readonly VisualEffectPresetOption[] = [
  {
    id: 'none',
    label: 'None',
    desc: 'Pure black. No grain, illumination, or animation.',
    badge: 'BLACK',
  },
  {
    id: 'reference_gradient',
    label: 'Reference Gradient',
    desc: 'Cinematic navy-and-blue illumination with a black lower fade.',
    badge: 'REFERENCE',
  },
  {
    id: 'album_art_generated',
    label: 'Album Art Generated',
    desc: 'An abstract cinematic palette generated from this track’s artwork.',
    badge: 'ART',
  },
  {
    id: 'random',
    label: 'Random',
    desc: 'A stable, harmonized two-colour cinematic palette.',
    badge: 'RANDOM',
  },
  {
    id: 'solid_color',
    label: 'Solid Color',
    desc: 'Uses your Primary color as background and Secondary color for lyrics text.',
    badge: 'SOLID',
  },
];

const VALID_VISUAL_EFFECTS = new Set<string>(VISUAL_EFFECT_OPTIONS.map(option => option.id));

/**
 * Every removed preset deliberately resolves to the stable reference treatment. This keeps
 * persisted installs visually coherent without ever exposing a deleted choice in the UI.
 */
export function normalizeVisualEffectType(raw?: string | null): VisualEffectType {
  return raw && VALID_VISUAL_EFFECTS.has(raw)
    ? (raw as VisualEffectType)
    : 'reference_gradient';
}
