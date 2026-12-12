// Constants of the React kit's theme that the native runtimes still read and the web does not: iOS's `BloomConstantData` is written
// from them (`scripts/paint-engine/swift.ts`).

/**
 * Status colors used across the design system. Independent of the accent preset so semantic intent stays stable across themes.
 */
export const STATUS_COLORS = {
  success: '#10B981',
  error: '#EF4444',
  warning: '#F59E0B',
  info: '#3B82F6',
} as const;

/**
 * How strongly a held control's own label colour is layered over its fill (Material's state layer): the one press of the library, a
 * filled control keeping its hue and an unfilled one taking `contrast50`. Nothing else (a hover) may exceed it.
 */
export const PRESS_LAYER_ALPHA = 0.12;
