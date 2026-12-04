import { useContext, useMemo } from 'react';

import { BloomThemeContext } from '../../theme/context';
import { useTheme } from '../../theme/use-theme';

export interface LensTint {
  /** The brand at full strength (`theme.colors.vivid`), the same in light and dark. */
  color: string;
  /** Black or white, whichever reads on `color`. */
  onColor: string;
}

/**
 * The colour a primary-toned lens control is tinted with. The theme's `primary` is a fill that
 * carries a white label, so lens shows it deep or washed; a lens tint wants the brand at full
 * strength, which the theme resolves for every preset and seed as `vivid`.
 */
export function useLensTint(): LensTint {
  const { vivid, vividForeground } = useTheme().colors;
  return useMemo(() => ({ color: vivid, onColor: vividForeground }), [vivid, vividForeground]);
}

/** Native-independent triggers also work without a provider; only a primary tint needs its theme. */
export function useLensTriggerTint(
  tone?: 'neutral' | 'primary',
  tint?: string,
): string | undefined {
  const theme = useContext(BloomThemeContext)?.theme;
  return tint ?? (tone === 'primary' ? theme?.colors.vivid : undefined);
}
