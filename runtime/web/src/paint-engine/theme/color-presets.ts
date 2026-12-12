import type { SchemeVariant } from './color-engine';

/** Why a preset is not offered to every user. Absent means it is free. */
export type ColorPresetGate =
  /** Reserved for the account whose brand it is — not purchasable. */
  | 'handle'
  /** Sold with a subscription. */
  | 'premium';

/**
 * The ONE authored preset source: each preset's seed recipe, what the engine solves its light and dark palettes from. A preset is a
 * seed recipe, never a frozen light/dark token table; Bloom's colour policy resolves both modes where the page runs. What a picker
 * shows of a preset (its name as people read it, its family and description) is its catalog, `color-preset-catalog.ts`, which no
 * page loads.
 */
const COLOR_PRESET_SOURCES = [
  {
    name: 'teal',
    hex: '#005c67',
    variant: 'vivid',
  },
  {
    name: 'blue',
    hex: '#1d9bf0',
    variant: 'vivid',
  },
  {
    name: 'green',
    hex: '#10b981',
    variant: 'vivid',
  },
  {
    name: 'yellow',
    hex: '#ffd400',
    variant: 'vivid',
    label: 'white',
  },
  {
    name: 'red',
    hex: '#ef4444',
    variant: 'vivid',
  },
  {
    name: 'purple',
    hex: '#b866ff',
    variant: 'vivid',
  },
  {
    name: 'pink',
    hex: '#f91880',
    variant: 'vivid',
  },
  {
    name: 'sky',
    hex: '#03a9f4',
    variant: 'vivid',
  },
  {
    name: 'orange',
    hex: '#ff7a00',
    variant: 'vivid',
  },
  {
    name: 'mint',
    hex: '#14b8a6',
    variant: 'vivid',
  },
  {
    name: 'oxy',
    hex: '#c46ede',
    secondaryHex: '#8f3987',
    tertiaryHex: '#a0392b',
    variant: 'vivid',
    gate: 'handle',
    // Hand-authored from the Oxy logo's own Material 3 scheme (plum page, pink
    // surfaces, orchid/magenta/terracotta trio). The accent fills and their
    // labels are that scheme's roles verbatim. The surface ladder keeps each
    // role's hue and chroma (capped at Bloom's 28) but sits on Bloom's
    // four-tone ramp, since the scheme's own two-tone steps fall below what the
    // eye separates (`SURFACE_RAMP`, color-policy.ts). Text, borders and status
    // stay derived: the policy is what holds them at AA on that deeper ladder.
    tokens: {
      light: {
        '--background': '#f7ebf0',
        '--surface': '#f1dde9',
        '--popover': '#edcee4',
        '--card': '#fff7f9',
        '--muted': '#e7c1dd',
        '--accent': '#e7c1dd',
        '--primary': '#9422ae',
        '--primary-foreground': '#ffeefc',
        '--ring': '#9422ae',
        '--secondary': '#8f3987',
        '--secondary-foreground': '#ffeef8',
        '--tertiary': '#a0392b',
        '--tertiary-foreground': '#ffefed',
        '--sidebar': '#f1dde9',
        '--sidebar-primary': '#9422ae',
        '--sidebar-primary-foreground': '#ffeefc',
        '--sidebar-accent': '#ffbdf1',
        '--sidebar-accent-foreground': '#772371',
        '--sidebar-ring': '#9422ae',
      },
      dark: {
        '--background': '#1f031d',
        '--surface': '#2f0f2c',
        '--popover': '#381835',
        '--card': '#4b2947',
        '--muted': '#42203d',
        '--accent': '#42203d',
        '--primary': '#ec86ff',
        '--ring': '#ec86ff',
        '--secondary': '#fd99ee',
        '--secondary-foreground': '#651161',
        '--tertiary': '#ff9381',
        '--tertiary-foreground': '#640d05',
        '--sidebar': '#2f0f2c',
        '--sidebar-primary': '#ec86ff',
        '--sidebar-primary-foreground': '#530065',
        '--sidebar-accent': '#762371',
        '--sidebar-accent-foreground': '#ffbbf1',
        '--sidebar-ring': '#ec86ff',
      },
    },
  },
  {
    name: 'faircoin',
    hex: '#9ffb50',
    variant: 'vivid',
    gate: 'handle',
  },
  {
    name: 'pumpkin',
    hex: '#ff9800',
    variant: 'vivid',
  },
  {
    name: 'gray',
    hex: '#607d8b',
    variant: 'vivid',
  },
  {
    name: 'brown',
    hex: '#813519',
    variant: 'vivid',
  },
  {
    name: 'peach',
    hex: '#ffb28d',
    variant: 'vivid',
  },
  {
    name: 'rose',
    hex: '#fcaffe',
    variant: 'vivid',
  },
  {
    name: 'mono',
    hex: '#000000',
    variant: 'monochrome',
    gate: 'premium',
  },
  {
    name: 'grove',
    hex: '#087a3e',
    tertiaryHex: '#ffb000',
    variant: 'vivid',
  },
  {
    name: 'ember',
    hex: '#b52f0c',
    tertiaryHex: '#ffb000',
    variant: 'vivid',
  },
  {
    name: 'merlot',
    hex: '#a5003c',
    tertiaryHex: '#ff542e',
    variant: 'vivid',
  },
  {
    name: 'cobalt',
    hex: '#154fd7',
    tertiaryHex: '#ffd000',
    variant: 'vivid',
  },
  {
    name: 'jade',
    hex: '#007a4b',
    tertiaryHex: '#ff5e00',
    variant: 'vivid',
  },
  {
    name: 'pine',
    hex: '#135c2d',
    tertiaryHex: '#f0005a',
    variant: 'vivid',
  },
  {
    name: 'olive',
    hex: '#5f6400',
    tertiaryHex: '#7c25e8',
    variant: 'vivid',
  },
  {
    name: 'lagoon',
    hex: '#00706d',
    tertiaryHex: '#ff4935',
    variant: 'vivid',
  },
  {
    name: 'navy',
    hex: '#0b2c72',
    tertiaryHex: '#ff6b20',
    variant: 'vivid',
  },
  {
    name: 'azure',
    hex: '#006a94',
    tertiaryHex: '#e82e12',
    variant: 'vivid',
  },
  {
    name: 'violet',
    hex: '#7227c4',
    tertiaryHex: '#78c900',
    variant: 'vivid',
  },
  {
    name: 'lavender',
    hex: '#5c3db5',
    tertiaryHex: '#d98900',
    variant: 'vivid',
  },
  {
    name: 'plum',
    hex: '#8d075f',
    tertiaryHex: '#00aeb8',
    variant: 'vivid',
  },
  {
    name: 'cherry',
    hex: '#b00038',
    tertiaryHex: '#2979e8',
    variant: 'vivid',
  },
  {
    name: 'chocolate',
    hex: '#7a2a00',
    tertiaryHex: '#00aabe',
    variant: 'vivid',
  },
  {
    name: 'graphite',
    hex: '#272b28',
    tertiaryHex: '#78c900',
    variant: 'vivid',
  },
  {
    name: 'forest-fire',
    hex: '#075c35',
    secondaryHex: '#9a153d',
    tertiaryHex: '#ffb400',
    variant: 'vivid',
  },
  {
    name: 'malachite-rush',
    hex: '#008a55',
    secondaryHex: '#b74b12',
    tertiaryHex: '#1e55e6',
    variant: 'vivid',
  },
  {
    name: 'moss-voltage',
    hex: '#556b0b',
    secondaryHex: '#006f7a',
    tertiaryHex: '#c000be',
    variant: 'vivid',
  },
  {
    name: 'viridian-orbit',
    hex: '#006b57',
    secondaryHex: '#6a1fd2',
    tertiaryHex: '#ff8a00',
    variant: 'vivid',
  },
  {
    name: 'acid-canopy',
    hex: '#5c7f00',
    secondaryHex: '#0047d9',
    tertiaryHex: '#e500a4',
    variant: 'vivid',
  },
  {
    name: 'pacific-flare',
    hex: '#006487',
    secondaryHex: '#c76b00',
    tertiaryHex: '#4c34e8',
    variant: 'vivid',
  },
  {
    name: 'reef-pulse',
    hex: '#007d8a',
    secondaryHex: '#ef6c00',
    tertiaryHex: '#d80073',
    variant: 'vivid',
  },
  {
    name: 'electric-tide',
    hex: '#005be7',
    secondaryHex: '#6b20c8',
    tertiaryHex: '#76c900',
    variant: 'vivid',
  },
  {
    name: 'arctic-signal',
    hex: '#0089a8',
    secondaryHex: '#123a78',
    tertiaryHex: '#d6008f',
    variant: 'vivid',
  },
  {
    name: 'ultramarine-gold',
    hex: '#273bc6',
    secondaryHex: '#a83b13',
    tertiaryHex: '#f5b700',
    variant: 'vivid',
  },
  {
    name: 'midnight-citrus',
    hex: '#29267d',
    secondaryHex: '#00867a',
    tertiaryHex: '#ff7200',
    variant: 'vivid',
  },
  {
    name: 'persimmon-wave',
    hex: '#c83a12',
    secondaryHex: '#003f75',
    tertiaryHex: '#f5cf00',
    variant: 'vivid',
  },
  {
    name: 'solar-flux',
    hex: '#d95800',
    secondaryHex: '#b00078',
    tertiaryHex: '#008ca5',
    variant: 'vivid',
  },
  {
    name: 'paprika-current',
    hex: '#a83216',
    secondaryHex: '#657000',
    tertiaryHex: '#00a1a8',
    variant: 'vivid',
  },
  {
    name: 'crimson-spark',
    hex: '#b70d36',
    secondaryHex: '#007a83',
    tertiaryHex: '#9bd300',
    variant: 'vivid',
  },
  {
    name: 'flamenco-sun',
    hex: '#d51f2d',
    secondaryHex: '#007663',
    tertiaryHex: '#ffc000',
    variant: 'vivid',
  },
  {
    name: 'saffron-depth',
    hex: '#a86400',
    secondaryHex: '#67145d',
    tertiaryHex: '#165dd8',
    variant: 'vivid',
  },
  {
    name: 'clay-current',
    hex: '#9a3f1d',
    secondaryHex: '#b56a00',
    tertiaryHex: '#c900a5',
    variant: 'vivid',
  },
  {
    name: 'bronze-neon',
    hex: '#875000',
    secondaryHex: '#17603a',
    tertiaryHex: '#df007e',
    variant: 'vivid',
  },
  {
    name: 'copper-field',
    hex: '#a94d12',
    secondaryHex: '#00734f',
    tertiaryHex: '#2354d8',
    variant: 'vivid',
  },
  {
    name: 'umber-signal',
    hex: '#693916',
    secondaryHex: '#00889b',
    tertiaryHex: '#f3b300',
    variant: 'vivid',
  },
  {
    name: 'amethyst-current',
    hex: '#6d1db8',
    secondaryHex: '#b87500',
    tertiaryHex: '#00a85a',
    variant: 'vivid',
  },
  {
    name: 'ruby-current',
    hex: '#a90032',
    secondaryHex: '#6632b5',
    tertiaryHex: '#00a99d',
    variant: 'vivid',
  },
  {
    name: 'orchid-flare',
    hex: '#a70086',
    secondaryHex: '#d45a00',
    tertiaryHex: '#00a6b8',
    variant: 'vivid',
  },
  {
    name: 'garnet-acid',
    hex: '#7d1538',
    secondaryHex: '#2839a8',
    tertiaryHex: '#88c900',
    variant: 'vivid',
  },
  {
    name: 'indigo-ember',
    hex: '#4130a8',
    secondaryHex: '#a54216',
    tertiaryHex: '#00a58c',
    variant: 'vivid',
  },
  {
    name: 'raspberry-gold',
    hex: '#b00063',
    secondaryHex: '#b98600',
    tertiaryHex: '#195fe8',
    variant: 'vivid',
  },
  {
    name: 'ink-orange',
    hex: '#202f44',
    secondaryHex: '#7d3fb2',
    tertiaryHex: '#f25b16',
    variant: 'vivid',
  },
  {
    name: 'charcoal-lime',
    hex: '#303a35',
    secondaryHex: '#205bd2',
    tertiaryHex: '#86ce00',
    variant: 'vivid',
  },
  {
    name: 'pewter-current',
    hex: '#47515b',
    secondaryHex: '#6b27b6',
    tertiaryHex: '#00a88f',
    variant: 'vivid',
  },
  {
    name: 'gemies',
    hex: '#1dfc00',
    variant: 'vivid',
    gate: 'handle',
  },
] as const satisfies readonly AppColorPreset[];

/** Preset identifiers are inferred from the authored registry, never repeated. */
export type AppColorName = (typeof COLOR_PRESET_SOURCES)[number]['name'];

/** A named preset: its seed, its scheme variant and what it pins. */
export interface AppColorPreset {
  name: string;
  /** The identity seed, `#rrggbb`. */
  hex: string;
  variant: SchemeVariant;
  secondaryHex?: string;
  /** The standout action seed. `tertiary` owns FABs and compose actions. */
  tertiaryHex?: string;
  /** Force a white primary label even when preserving the seed would choose black. */
  label?: 'white';
  gate?: ColorPresetGate;
  /** Authored per-mode token values that win over the engine's derivation. */
  tokens?: PresetTokenOverrides;
}

/** Every preset's name, in the registry's order. */
export const APP_COLOR_NAMES: readonly AppColorName[] = COLOR_PRESET_SOURCES.map(
  ({ name }) => name,
);

/** Each preset by name. */
export const APP_COLOR_PRESETS = Object.fromEntries(
  COLOR_PRESET_SOURCES.map((preset) => [preset.name, preset]),
) as unknown as Record<AppColorName, AppColorPreset>;

export const HEX_TO_APP_COLOR: Record<string, AppColorName> = Object.fromEntries(
  COLOR_PRESET_SOURCES.map((preset) => [preset.hex.toLowerCase(), preset.name]),
);

/**
 * Historically each preset carried a full light/dark map of raw HSL triples.
 * The engine now derives every role from the registry's seeds.
 */
export type PresetTokens = Record<string, string>;

/**
 * A hand-authored brand scheme, per mode, as `#rrggbb` keyed by canonical token.
 * Only for a brand that owns a drawn palette; every other preset stays derived.
 */
export interface PresetTokenOverrides {
  light?: PresetTokens;
  dark?: PresetTokens;
}

const namesGatedBy = (gate: ColorPresetGate | undefined): readonly AppColorName[] =>
  COLOR_PRESET_SOURCES.filter((preset: AppColorPreset) => preset.gate === gate).map(
    ({ name }) => name as AppColorName,
  );

/** Available to every user, signed in or not. */
export const FREE_COLOR_NAMES: readonly AppColorName[] = namesGatedBy(undefined);

/** Reserved for the account whose brand it is (`oxy`, `faircoin`, `gemies`) — not for sale. */
export const HANDLE_COLOR_NAMES: readonly AppColorName[] = namesGatedBy('handle');

/** Sold with a subscription. */
export const PREMIUM_COLOR_NAMES: readonly AppColorName[] = namesGatedBy('premium');
