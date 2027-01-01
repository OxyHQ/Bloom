import { controlTint } from '../../surface/material-tokens';
import type { Theme } from '../../theme/types';
import { LENS_FROST } from './lens-frost';

/** A menu opens from the same material used when its trigger is at rest. */
export function lensControlConfig(theme: Theme, tint?: string, opaqueTint?: boolean) {
  return { blur: LENS_FROST.control, ...controlTint(theme, tint, opaqueTint) };
}
