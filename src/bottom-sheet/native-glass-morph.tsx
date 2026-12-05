import type { NativeGlassMorph as NativeSheetMorph } from './native-glass-morph.native';

/** The web sheet owns its transition in the DOM. */
export function getNativeGlassMorph(): null {
  return null;
}

export const NativeGlassMorph: typeof NativeSheetMorph = () => null;
