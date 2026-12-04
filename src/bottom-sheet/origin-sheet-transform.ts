import type { LayoutRectangle, ViewStyle } from 'react-native';
import type { PresentationOutlineGeometry } from './types';

/** Interpolate the actual modal between two window rectangles. Height leads
 * width, so a compact control unfolds before the full reading surface opens. */
export function originSheetFrame(
  origin: LayoutRectangle,
  card: LayoutRectangle,
  progress: number,
  drag: number,
  keyboard: number,
) {
  'worklet';
  const p = Math.max(0, Math.min(1, progress));
  const horizontal = p * p;
  const vertical = 1 - (1 - p) * (1 - p);
  const dx = origin.x + origin.width / 2 - card.x - card.width / 2;
  const dy = origin.y + origin.height / 2 - card.y - card.height / 2;
  return {
    translateX: dx * (1 - horizontal),
    translateY: dy * (1 - vertical) + (drag - keyboard) * vertical,
    width: origin.width + (card.width - origin.width) * horizontal,
    height: origin.height + (card.height - origin.height) * vertical,
  };
}

function smoothStep(value: number) {
  'worklet';
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

/** The physical panel travels as one object. Resolve the control's aspect
 * ratio early, then expand the whole scene at one scale about its moving center. */
export function outlinedSheetFrame(
  origin: LayoutRectangle,
  card: LayoutRectangle,
  progress: number,
  drag = 0,
  keyboard = 0,
) {
  'worklet';
  const p = Math.min(1, Math.max(0, progress));
  const initialScale = Math.min(origin.width / card.width, origin.height / card.height, 1);
  const scale = initialScale + (1 - initialScale) * p;
  const extraWidth = origin.width - card.width * initialScale;
  const extraHeight = origin.height - card.height * initialScale;
  // A launcher almost as wide or tall as the panel takes longer to adopt its
  // aspect ratio. This bound keeps both growing dimensions monotonic.
  const aspect = Math.max(extraWidth / card.width, extraHeight / card.height);
  const fitBy = Math.max(0.42, (1.5 * aspect) / (1 - initialScale || 1));
  const excess = fitBy < 1 ? 1 - smoothStep(p / fitBy) : 1 - p;
  return {
    width: card.width * scale + extraWidth * excess,
    height: card.height * scale + extraHeight * excess,
    translateX: (origin.x + origin.width / 2 - card.x - card.width / 2) * (1 - p),
    translateY:
      (origin.y + origin.height / 2 - card.y - card.height / 2) * (1 - p) + (drag - keyboard) * p,
    scale,
  };
}
export function originSheetTransform(
  origin: LayoutRectangle,
  card: LayoutRectangle,
  progress: number,
  drag: number,
  keyboard: number,
) {
  'worklet';
  const frame = originSheetFrame(origin, card, progress, drag, keyboard);
  return [
    { translateX: frame.translateX },
    { translateY: frame.translateY },
    { scaleX: frame.width / card.width },
    { scaleY: frame.height / card.height },
  ];
}

export type SheetCorners = Pick<
  ViewStyle,
  | 'borderTopLeftRadius'
  | 'borderTopRightRadius'
  | 'borderBottomLeftRadius'
  | 'borderBottomRightRadius'
>;

export function originSheetOutline(
  origin: LayoutRectangle,
  card: LayoutRectangle,
  progress: number,
  corners: SheetCorners,
): PresentationOutlineGeometry {
  'worklet';
  const p = Math.max(0, Math.min(1, progress));
  const { width, height } = outlinedSheetFrame(origin, card, p);
  // By the time the destination material appears its own corners exactly
  // coincide with the physical edge, including custom asymmetric corners.
  const cornerMix = smoothStep(p / 0.42);
  const start = Math.min(origin.width, origin.height) / 2;
  function radius(target: SheetCorners['borderTopLeftRadius']) {
    'worklet';
    const requested =
      typeof target === 'number'
        ? target
        : typeof target === 'string'
          ? (parseFloat(target) * Math.min(card.width, card.height)) / 100
          : 0;
    return Math.max(0, start + (requested - start) * cornerMix);
  }
  const tl = radius(corners.borderTopLeftRadius),
    tr = radius(corners.borderTopRightRadius);
  const bl = radius(corners.borderBottomLeftRadius),
    br = radius(corners.borderBottomRightRadius);
  // Apply the same overlap reduction as a rounded rectangle when a customized
  // corner pair exceeds one side of an intermediate frame.
  const fit = Math.min(
    1,
    width / (tl + tr),
    width / (bl + br),
    height / (tl + bl),
    height / (tr + br),
  );
  return {
    width,
    height,
    radius: tl * fit,
    topRightRadius: tr * fit,
    bottomRadius: bl * fit,
    bottomRightRadius: br * fit,
  };
}

/** Transfer tint first and reveal text only once the panel can carry it legibly. */
export function outlinedSheetExposure(progress: number) {
  'worklet';
  return {
    // Establish the destination under the source before lifting the source
    // tint. Simultaneous complementary alphas leave a hole at their midpoint.
    material: smoothStep((progress - 0.42) / 0.19),
    tint: 1 - smoothStep((progress - 0.61) / 0.23),
    content: smoothStep((progress - 0.37) / 0.49),
  };
}
