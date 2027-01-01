import { useContext, useMemo } from 'react';
import { BloomThemeContext } from '../theme/BloomThemeProvider';
import { useInteractiveWebCss } from '../styles/interactive-web-css';
import { useSurfaceFill } from '../styles/surface-levels';
import type { WebCssStyle } from '../styles/web-view-style';
import {
  resolveSurfaceOptics,
  resolveSurfaceTint,
  SURFACE_VARS_OFF,
  surfaceContrastEdge,
  surfaceOpticsVars,
} from './shared';
import { resolveSurfaceMaterial } from './resolve-surface-material';
import { SURFACE_HAIRLINE_VAR, surfaceMaterialCss } from './web-material';

// Hosts with their own edge keep the shared tint and opt out of the outline.
export function useSurfaceMaterial(
  selector: string,
  id: string,
  fill: string,
  enabled = true,
  paintFill?: string,
  paintOptics?: ReturnType<typeof resolveSurfaceOptics>,
  rim = true,
): WebCssStyle {
  const css = useMemo(
    () =>
      `${selector} { isolation: isolate; }\n${surfaceMaterialCss(selector, 'var(--bloom-surface-fill)')}`,
    [selector],
  );
  useInteractiveWebCss(id, css);
  const theme = useContext(BloomThemeContext)?.theme;
  const optics = paintOptics ?? resolveSurfaceOptics(theme?.isDark ?? false);
  const text = theme?.colors.text;
  const backing = useSurfaceFill();
  return useMemo(() => {
    if (!enabled) return SURFACE_VARS_OFF;
    const tint = paintFill ?? resolveSurfaceTint(fill);
    const solid = resolveSurfaceMaterial({ fill: tint, parentFill: backing }).solidFill;
    return {
      backgroundColor: 'transparent',
      '--bloom-surface-fill': tint,
      '--bloom-surface-solid': solid,
      [SURFACE_HAIRLINE_VAR]: text && rim ? surfaceContrastEdge(solid, text) : 'transparent',
      ...surfaceOpticsVars(optics, rim),
    };
  }, [optics, fill, paintFill, enabled, rim, backing, text]);
}
