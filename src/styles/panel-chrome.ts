/* One fill and one hairline for framed panels and sidebars. */
import { useContext } from 'react';
import { BloomThemeContext } from '../theme/BloomThemeProvider';
import { BloomAppearanceContext } from '../appearance/context';
import { SURFACE_SHAPES } from '../design-tokens/shapes';

import type { Theme } from '../theme/types';

export interface PanelChrome {
  /** The panel's own fill. */
  surface: string;
  /** Its 1px edge. */
  border: string;
}

export function resolvePanelChrome(theme: Theme): PanelChrome {
  return {
    surface: theme.colors.backgroundSecondary,
    border: theme.colors.borderLight,
  };
}

// A standalone ContentPanel can also render without a theme provider.
export function useOptionalPanelChrome(): PanelChrome | null {
  const ctx = useContext(BloomThemeContext);
  return ctx ? resolvePanelChrome(ctx.theme) : null;
}

/** Shared panel geometry, independently configurable from control size. */
export function usePanelShape() {
  const { panelRadius } = useContext(BloomAppearanceContext);
  return { ...SURFACE_SHAPES.sidebar, radius: panelRadius ?? SURFACE_SHAPES.sidebar.radius };
}
