import { contrastRatio } from './color-contrast';

/** Single-color expressions can change ink without altering iris/highlight artwork. */
export function resolveVectorEyeInk(
  colors: readonly (string | undefined)[],
  bodyColor: string,
): string | undefined {
  const inks = new Set(colors.map((color) => color ?? '#171717'));
  const ink = inks.values().next().value;
  if (inks.size !== 1 || !ink) return undefined;
  const light = '#f6f7f2';
  return contrastRatio(ink, bodyColor) < 3 &&
    contrastRatio(light, bodyColor) > contrastRatio(ink, bodyColor)
    ? light
    : undefined;
}

/** These styles have a dark outer capsule/disc with separate light glints. */
const GLINT_BASE_STYLES = new Set(['sparkle_capsules', 'highlight_capsules', 'double_highlights']);
export function vectorEyeBaseOutline(
  style: string | undefined,
  ink: string | undefined,
  bodyColor: string,
): string | undefined {
  if (!style || !GLINT_BASE_STYLES.has(style) || !ink) return undefined;
  const light = '#f6f7f2';
  return contrastRatio(ink, bodyColor) < 3 &&
    contrastRatio(light, bodyColor) >= 3 &&
    contrastRatio(ink, light) >= 3
    ? light
    : undefined;
}

