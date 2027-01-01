import { useMenuPalette } from '../floating/menu-palette';
import { useSurfaceFill } from '../styles/surface-levels';
import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import { surfaceContrastEdge } from '../surface/shared';
import { useIncreasedContrast } from '../theme/increased-contrast';

/** The caret joins the bubble's own outline, so the material draws only its body. */
export function useTooltipSurface() {
  const parentFill = useSurfaceFill();
  const { surface, border, text } = useMenuPalette();
  const contrast = useIncreasedContrast();
  const { publishedFill } = resolveSurfaceMaterial({ fill: surface, parentFill });
  return {
    surface,
    border: contrast ? surfaceContrastEdge(publishedFill, text) : border,
    publishedFill,
  };
}
