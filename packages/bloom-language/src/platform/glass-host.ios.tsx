/** UIKit Liquid Glass where linked and supported. The shared Surface paints older binaries. */
import { getAppleLens, Surface } from '@oxy.so/bloom/surface';
import { useReducedTransparency, useTheme, withAlpha, type ThemeColors } from '@oxy.so/bloom/theme';

import { GLASS, GLASS_OPACITY } from '../generated/spec.generated';
import { paletteColor, withSurface } from '../paint';
import type { GlassHostProps, PlatformGlass } from './glass-host.types';

/**
 * The tint, as a colour with its transparency: a variant's fill while it holds, else the glass's
 * own, else the control's fill. The system tints Liquid Glass with a control's fill as it is
 * (Apple's `glassProminent`); over the blur the fill is `controlFill` strong (the lens's), so the
 * blur still shows through it.
 */
function tintOf(
  { glass, fallbackTint, fill }: GlassHostProps,
  colors: ThemeColors,
): string | undefined {
  if (fill !== undefined) {
    const color = paletteColor(colors, fill.role);
    return fill.opacity === undefined ? color : withAlpha(color, fill.opacity);
  }
  const role = glass.tintColor ?? fallbackTint;
  if (role === undefined) return undefined;
  const name = glass.tintOpacity ?? (glass.tintColor ? GLASS[glass.material].tintOpacity : null);
  const color = paletteColor(colors, role);
  if (name !== null && name !== undefined) return withAlpha(color, GLASS_OPACITY[name]);
  return color;
}

/** A capsule when no radius is given: the radius clamps to half the shorter side. */
const CAPSULE = 9999;

function LiquidGlass(props: GlassHostProps) {
  const GlassView = getAppleLens?.()?.GlassView;
  const theme = useTheme();
  const reduced = useReducedTransparency();
  const palette = withSurface(theme.colors, props.surface);
  const tint = tintOf(props, palette);
  if (reduced || !GlassView) {
    return (
      <Surface fill={tint} radius={props.radius ?? CAPSULE} style={props.style}>
        {props.children}
      </Surface>
    );
  }
  return (
    <GlassView
      glassEffectStyle={GLASS[props.glass.material].iosStyle}
      tintColor={tint}
      isInteractive={props.interactive}
      colorScheme={theme.isDark ? 'dark' : 'light'}
      style={[props.style, { borderRadius: props.radius ?? CAPSULE }]}
    >
      {props.children}
    </GlassView>
  );
}
LiquidGlass.displayName = 'BloomLiquidGlass';

export function getPlatformGlass(): PlatformGlass {
  return getAppleLens?.() ? LiquidGlass : null;
}
