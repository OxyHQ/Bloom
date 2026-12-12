// What a picker shows of each preset: its name as people read it, its family and its description, and how its accents were chosen. The
// engine solves a preset from its recipe alone (`color-presets.ts`), so a page never loads this; `ColorPresets.bloom`'s labels and the
// native catalogs are held to it (`paint-engine-native.test.ts`).
import { APP_COLOR_PRESETS, type AppColorName, type AppColorPreset } from './color-presets';

/** Stable picker/playground categories, ordered from specific to general. */
const COLOR_PRESET_FAMILY_SOURCES = [
  { name: 'brand', displayName: 'Brand', description: 'Reserved ecosystem identities.' },
  { name: 'botanical', displayName: 'Botanical', description: 'Greens, jade and living hues.' },
  { name: 'ocean', displayName: 'Ocean', description: 'Blue, cyan and aquatic identities.' },
  { name: 'sunset', displayName: 'Sunset', description: 'Red, orange and golden identities.' },
  { name: 'earth', displayName: 'Earth', description: 'Warm mineral and grounded identities.' },
  { name: 'jewel', displayName: 'Jewel', description: 'Purple, rose and saturated gem hues.' },
  { name: 'neutral', displayName: 'Neutral', description: 'Slate, graphite and monochrome.' },
] as const;

export type ColorPresetFamily = (typeof COLOR_PRESET_FAMILY_SOURCES)[number]['name'];

export interface ColorPresetFamilyDefinition {
  name: ColorPresetFamily;
  displayName: string;
  description: string;
}

export const COLOR_PRESET_FAMILY_REGISTRY: readonly ColorPresetFamilyDefinition[] =
  COLOR_PRESET_FAMILY_SOURCES;

export const COLOR_PRESET_FAMILIES: readonly ColorPresetFamily[] = COLOR_PRESET_FAMILY_REGISTRY.map(
  ({ name }) => name,
);

export type ColorPresetPairing = 'derived' | 'curated';

interface ColorPresetEntry {
  name: AppColorName;
  /** Human-readable label; consumers must not rebuild one from the identifier. */
  displayName: string;
  family: ColorPresetFamily;
  description: string;
  pairing: ColorPresetPairing;
  /** Included in Bloom's permanent Mention-shaped colour playground. */
  featured?: boolean;
}

/** Each preset's catalog entry, in the registry's order. */
const COLOR_PRESET_CATALOG: readonly ColorPresetEntry[] = [
  {
    name: 'teal',
    displayName: 'Teal',
    family: 'ocean',
    description: 'Deep teal identity with dynamically derived split-complementary accents.',
    pairing: 'derived',
  },
  {
    name: 'blue',
    displayName: 'Blue',
    family: 'ocean',
    description: 'Clear social blue with vivid generated supporting colours.',
    pairing: 'derived',
  },
  {
    name: 'green',
    displayName: 'Green',
    family: 'botanical',
    description: 'Fresh green identity with dynamically generated contrast accents.',
    pairing: 'derived',
  },
  {
    name: 'yellow',
    displayName: 'Yellow',
    family: 'sunset',
    description: 'A signal-yellow identity deliberately brought deep enough for a white label.',
    pairing: 'derived',
  },
  {
    name: 'red',
    displayName: 'Red',
    family: 'sunset',
    description: 'Direct red identity with contrasting generated accent arms.',
    pairing: 'derived',
  },
  {
    name: 'purple',
    displayName: 'Purple',
    family: 'jewel',
    description: 'Bright purple identity with dynamically derived action colours.',
    pairing: 'derived',
  },
  {
    name: 'pink',
    displayName: 'Pink',
    family: 'jewel',
    description: 'Hot pink identity with a vivid generated complement.',
    pairing: 'derived',
  },
  {
    name: 'sky',
    displayName: 'Sky',
    family: 'ocean',
    description: 'Open sky blue with dynamically generated supporting accents.',
    pairing: 'derived',
  },
  {
    name: 'orange',
    displayName: 'Orange',
    family: 'sunset',
    description: 'A gamut-aware orange that stays orange at white-label fill tones.',
    pairing: 'derived',
  },
  {
    name: 'mint',
    displayName: 'Mint',
    family: 'botanical',
    description: 'Cool mint identity with vivid generated supporting hues.',
    pairing: 'derived',
  },
  {
    name: 'oxy',
    displayName: 'Oxy',
    family: 'brand',
    description:
      'Oxy orchid with a magenta support and a terracotta action, reserved for the Oxy account identity.',
    pairing: 'curated',
  },
  {
    name: 'faircoin',
    displayName: 'FairCoin',
    family: 'brand',
    description: 'FairCoin lime, reserved for the FairCoin account identity.',
    pairing: 'derived',
  },
  {
    name: 'pumpkin',
    displayName: 'Pumpkin',
    family: 'sunset',
    description: 'Golden pumpkin orange with a generated split complement.',
    pairing: 'derived',
  },
  {
    name: 'gray',
    displayName: 'Slate',
    family: 'neutral',
    description: 'Cool slate identity with restrained chroma and generated accents.',
    pairing: 'derived',
  },
  {
    name: 'brown',
    displayName: 'Brown',
    family: 'earth',
    description: 'Deep earthen brown with a contrasting generated action colour.',
    pairing: 'derived',
  },
  {
    name: 'peach',
    displayName: 'Peach',
    family: 'earth',
    description: 'Warm peach identity with dynamically derived contrast accents.',
    pairing: 'derived',
  },
  {
    name: 'rose',
    displayName: 'Rose',
    family: 'jewel',
    description: 'Light rose identity with generated vivid supporting hues.',
    pairing: 'derived',
  },
  {
    name: 'mono',
    displayName: 'Monochrome',
    family: 'neutral',
    description: 'Colourless identity and surfaces, derived as a true greyscale theme.',
    pairing: 'derived',
  },
  {
    name: 'grove',
    displayName: 'Grove + Marigold',
    family: 'botanical',
    description: 'Green identity with warm marigold reserved for the action that must win.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'ember',
    displayName: 'Terracotta + Saffron',
    family: 'earth',
    description: 'Terracotta identity with a high-energy saffron action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'merlot',
    displayName: 'Oxblood + Coral',
    family: 'jewel',
    description: 'Deep wine identity with coral action, expressive without reading destructive.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'cobalt',
    displayName: 'Cobalt + Signal Yellow',
    family: 'ocean',
    description: 'Cobalt structure cut by a saturated signal-yellow action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'jade',
    displayName: 'Jade + Tangerine',
    family: 'botanical',
    description: 'Clean jade identity with a direct tangerine action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'pine',
    displayName: 'Pine + Rose',
    family: 'botanical',
    description: 'Sober pine identity with a vivid rose action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'olive',
    displayName: 'Olive + Lilac',
    family: 'earth',
    description: 'Editorial olive identity with an unexpected clear lilac action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'lagoon',
    displayName: 'Teal + Coral',
    family: 'ocean',
    description: 'Aquatic teal identity with a warm coral action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'navy',
    displayName: 'Navy + Apricot',
    family: 'ocean',
    description: 'Serious navy identity softened by a human apricot action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'azure',
    displayName: 'Sky + Vermilion',
    family: 'ocean',
    description: 'Airy sky identity with a decisive vermilion action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'violet',
    displayName: 'Violet + Lime',
    family: 'jewel',
    description: 'Deep violet identity with an electric lime action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'lavender',
    displayName: 'Lavender + Brass',
    family: 'jewel',
    description: 'Calm lavender identity with a warmer, more editorial brass action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'plum',
    displayName: 'Plum + Aqua',
    family: 'jewel',
    description: 'Nocturnal plum identity with a bright aqua action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'cherry',
    displayName: 'Cherry + Powder Blue',
    family: 'jewel',
    description: 'Cherry identity with a cool powder-blue counterpoint.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'chocolate',
    displayName: 'Chocolate + Cyan',
    family: 'earth',
    description: 'Material chocolate identity with a crisp technological cyan action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'graphite',
    displayName: 'Graphite + Acid',
    family: 'neutral',
    description: 'Near-neutral identity that gives the stage to an acid-green action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'forest-fire',
    displayName: 'Forest + Crimson + Marigold',
    family: 'botanical',
    description: 'Deep forest identity, crimson support and a hard marigold action signal.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'malachite-rush',
    displayName: 'Malachite + Copper + Cobalt',
    family: 'botanical',
    description: 'Mineral green identity backed by copper and finished with a cobalt action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'moss-voltage',
    displayName: 'Moss + Petrol + Electric Purple',
    family: 'botanical',
    description: 'Dense moss and petrol structure cut by a saturated electric-purple action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'viridian-orbit',
    displayName: 'Viridian + Purple + Safety Orange',
    family: 'botanical',
    description: 'Cool viridian identity with purple support and an unmistakable orange action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'acid-canopy',
    displayName: 'Acid Canopy + Cobalt + Magenta',
    family: 'botanical',
    description: 'Acid olive identity balanced by cobalt support and a clear magenta action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'pacific-flare',
    displayName: 'Pacific + Ochre + Blue Violet',
    family: 'ocean',
    description: 'Deep Pacific blue with ochre support and a blue-violet action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'reef-pulse',
    displayName: 'Reef + Burnt Orange + Raspberry',
    family: 'ocean',
    description: 'Saturated reef identity, burnt-orange support and a raspberry action pulse.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'electric-tide',
    displayName: 'Electric Blue + Violet + Acid Lime',
    family: 'ocean',
    description: 'Electric-blue identity with violet depth and a high-voltage lime action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'arctic-signal',
    displayName: 'Arctic Cyan + Navy + Fuchsia',
    family: 'ocean',
    description: 'Crisp cyan identity anchored by navy with a decisive fuchsia action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'ultramarine-gold',
    displayName: 'Ultramarine + Rust + Gold',
    family: 'ocean',
    description: 'Dense ultramarine identity with earthen rust support and a true-gold action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'midnight-citrus',
    displayName: 'Midnight Indigo + Teal + Citrus',
    family: 'ocean',
    description: 'Midnight indigo and teal create depth while citrus owns the primary action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'persimmon-wave',
    displayName: 'Persimmon + Marine + Sun Yellow',
    family: 'sunset',
    description: 'Persimmon identity with marine support and a saturated sun-yellow action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'solar-flux',
    displayName: 'Solar Orange + Magenta + Deep Cyan',
    family: 'sunset',
    description: 'Solar orange identity grounded by magenta with a strong deep-cyan action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'paprika-current',
    displayName: 'Paprika + Olive + Turquoise',
    family: 'sunset',
    description: 'Paprika identity, grounded olive support and a clean turquoise action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'crimson-spark',
    displayName: 'Crimson + Teal + Electric Lime',
    family: 'sunset',
    description: 'Crimson identity with teal support and an electric-lime action spark.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'flamenco-sun',
    displayName: 'Flamenco Red + Emerald + Sunbeam',
    family: 'sunset',
    description: 'Flamenco-red identity supported by emerald and punctuated by a sunbeam action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'saffron-depth',
    displayName: 'Saffron + Aubergine + Royal Blue',
    family: 'sunset',
    description: 'Deep saffron identity with aubergine support and a royal-blue action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'clay-current',
    displayName: 'Clay + Gold + Fuchsia',
    family: 'earth',
    description: 'Burnt-clay identity with deep-gold support and a saturated fuchsia action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'bronze-neon',
    displayName: 'Bronze + Emerald + Neon Berry',
    family: 'earth',
    description: 'Bronze identity offset by emerald support and a neon-berry action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'copper-field',
    displayName: 'Copper + Emerald + Royal Blue',
    family: 'earth',
    description: 'Copper identity, emerald support and a crisp royal-blue action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'umber-signal',
    displayName: 'Umber + Ocean Cyan + Signal Gold',
    family: 'earth',
    description: 'Dark umber identity with ocean-cyan support and a signal-gold action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'amethyst-current',
    displayName: 'Amethyst + Ochre + Emerald',
    family: 'jewel',
    description: 'Amethyst identity with ochre support and a saturated emerald action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'ruby-current',
    displayName: 'Ruby + Violet + Turquoise',
    family: 'jewel',
    description: 'Ruby identity backed by violet support and focused by a turquoise action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'orchid-flare',
    displayName: 'Orchid + Burnt Orange + Cyan',
    family: 'jewel',
    description: 'Saturated orchid identity with burnt-orange support and a cyan action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'garnet-acid',
    displayName: 'Garnet + Indigo + Acid Lime',
    family: 'jewel',
    description: 'Dark garnet identity, indigo support and a high-chroma acid-lime action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'indigo-ember',
    displayName: 'Indigo + Ember + Turquoise',
    family: 'jewel',
    description: 'Indigo identity with ember support and a direct turquoise action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'raspberry-gold',
    displayName: 'Raspberry + Antique Gold + Cobalt',
    family: 'jewel',
    description: 'Raspberry identity with antique-gold support and a concentrated cobalt action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'ink-orange',
    displayName: 'Ink + Purple + Safety Orange',
    family: 'neutral',
    description: 'Blue-black ink identity with purple support and a safety-orange action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'charcoal-lime',
    displayName: 'Charcoal + Cobalt + Electric Lime',
    family: 'neutral',
    description: 'Charcoal identity gives cobalt structure and electric lime room to command.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'pewter-current',
    displayName: 'Pewter + Purple + Turquoise',
    family: 'neutral',
    description: 'Cool pewter identity with purple support and a saturated turquoise action.',
    pairing: 'curated',
    featured: true,
  },
  {
    name: 'gemies',
    displayName: 'Gemies',
    family: 'brand',
    description: 'Gemies green, reserved for the Gemies identity.',
    pairing: 'derived',
  },
];

/** A preset's recipe with its catalog entry, for a picker or colour playground. */
export interface ColorPresetRecipe extends AppColorPreset {
  name: AppColorName;
  displayName: string;
  family: ColorPresetFamily;
  description: string;
  pairing: ColorPresetPairing;
  featured: boolean;
}

/** Stable ordered entries for pickers, filters and the playground. */
export const COLOR_PRESET_REGISTRY: readonly ColorPresetRecipe[] = COLOR_PRESET_CATALOG.map(
  (entry) => ({ ...APP_COLOR_PRESETS[entry.name], ...entry, featured: entry.featured === true }),
);

/** The approved paired directions in the permanent Mention playground. */
export const COLOR_PLAYGROUND_NAMES: readonly AppColorName[] = COLOR_PRESET_REGISTRY.filter(
  ({ featured }) => featured,
).map(({ name }) => name);

export interface ColorPresetGroup extends ColorPresetFamilyDefinition {
  presets: readonly ColorPresetRecipe[];
}

/** Ordered family metadata and entries for consumer pickers. */
export const COLOR_PRESET_GROUPS: Readonly<Record<ColorPresetFamily, ColorPresetGroup>> =
  Object.fromEntries(
    COLOR_PRESET_FAMILY_REGISTRY.map((family) => [
      family.name,
      {
        ...family,
        presets: COLOR_PRESET_REGISTRY.filter((preset) => preset.family === family.name),
      },
    ]),
  ) as unknown as Record<ColorPresetFamily, ColorPresetGroup>;
