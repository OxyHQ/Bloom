import type { LayoutRectangle } from 'react-native';

/** Interpolate the four edges together. The panel stays at final layout size.
 * One uniform scale covers the opening without distorting text or controls. */
export function sheetOutline(
  from: LayoutRectangle,
  to: LayoutRectangle,
  progress: number,
  radius: number,
  detached: boolean,
  sourceRadius = Math.min(from.width, from.height) / 2,
) {
  'worklet';
  const t = Math.max(0, Math.min(1, progress));
  const width = from.width + (to.width - from.width) * t;
  const height = from.height + (to.height - from.height) * t;
  const corner = Math.min(t / 0.42, 1);
  const mix = corner * corner * (3 - 2 * corner);
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    width,
    height,
    scale: Math.max(width / to.width, height / to.height),
    topRadius: sourceRadius + (radius - sourceRadius) * mix,
    bottomRadius: sourceRadius + ((detached ? radius : 0) - sourceRadius) * mix,
  };
}

/** A panel-to-panel transition keeps the controls on the lower edge of the
 * crop throughout the morph. Ordinary triggers still open from the centre. */
export function sheetContentY(
  windowHeight: number,
  target: Pick<LayoutRectangle, 'y' | 'height'>,
  frame: { height: number; scale: number },
  bottom: boolean,
) {
  'worklet';
  const center = target.y + target.height / 2;
  const centered = (frame.height - windowHeight) / 2 + (windowHeight / 2 - center) * frame.scale;
  return bottom ? centered + (frame.height - target.height * frame.scale) / 2 : centered;
}

/** The centre of an off-screen or unmounted trigger is not a useful destination. */
export function visibleOrigin(rect: LayoutRectangle | null, width: number, height: number) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return false;
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  return x >= 0 && x <= width && y >= 0 && y <= height;
}
