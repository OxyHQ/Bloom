import type { StoryStickerGesture, StoryStickerPlacement } from './story-sticker-types';

export const resting: StoryStickerGesture = {
  active: false,
  guideX: false,
  guideY: false,
  guideTop: false,
  guideBottom: false,
  guideLeft: false,
  guideRight: false,
  overTrash: false,
};

export function storyTurn(degrees: number) {
  'worklet';
  const turn = ((degrees % 360) + 360) % 360;
  const square = Math.round(turn / 90) * 90;
  return Math.abs(turn - square) <= 4 ? square % 360 : turn;
}

export function storyScale(scale: number) {
  'worklet';
  return Math.max(0.2, Math.min(5, scale));
}

/** The same fraction of the sticker and of the frame coincide. Scale and
 * rotation therefore pivot around that point, even on a right-to-left canvas. */
export function stickerPoint(
  p: StoryStickerPlacement,
  width: number,
  height: number,
  w: number,
  h: number,
  x: number,
  y: number,
  rtl: boolean,
  zoom: number,
) {
  'worklet';
  const ratio = rtl ? 1 - p.x : p.x;
  const radians = (p.rotation * Math.PI) / 180;
  const dx = (x - w * ratio) * zoom,
    dy = (y - h * p.y) * zoom;
  return {
    x: ratio * width + dx * Math.cos(radians) - dy * Math.sin(radians),
    y: p.y * height + dx * Math.sin(radians) + dy * Math.cos(radians),
  };
}

function axis(value: number, extent: number, frame: number, inset: number) {
  'worklet';
  const position = Math.max(0, Math.min(1, value));
  if (Math.abs(position - 0.5) <= 0.015)
    return { position: 0.5, middle: true, start: false, end: false };
  const room = frame - extent;
  if (room > 0 && extent > 0) {
    const line = inset * frame;
    if (line <= room && Math.abs(position * room - line) <= 6)
      return { position: line / room, middle: false, start: true, end: false };
    if (line <= room && Math.abs((1 - position) * room - line) <= 6)
      return { position: 1 - line / room, middle: false, start: false, end: true };
  }
  return { position, middle: false, start: false, end: false };
}

/** Guides are physical. The horizontal placement saved in a draft is logical. */
export function dragSticker(
  p: StoryStickerPlacement,
  dx: number,
  dy: number,
  width: number,
  height: number,
  w: number,
  h: number,
  rtl: boolean,
  zoom: number,
  fingerX: number,
  fingerY: number,
  removable: boolean,
) {
  'worklet';
  // With fractional alignment a card 240 points wide has 120 points of
  // travel on a 360-point canvas. Invert that placement so a large card
  // follows the finger as closely as a small tag, even when turned.
  const angle = (p.rotation * Math.PI) / 180;
  const a = width - w * zoom * Math.cos(angle);
  const b = h * zoom * Math.sin(angle);
  const c = -w * zoom * Math.sin(angle);
  const d = height - h * zoom * Math.cos(angle);
  const det = a * d - b * c;
  const movable = Math.abs(det) > 1;
  const x = (rtl ? 1 - p.x : p.x) + (movable ? (d * dx - b * dy) / det : dx / width);
  const y = p.y + (movable ? (a * dy - c * dx) / det : dy / height);
  const horizontal = axis(x, w * zoom, width, 0.06);
  const vertical = axis(y, h * zoom, height, 0.13);
  const gesture: StoryStickerGesture = {
    active: true,
    guideX: horizontal.middle,
    guideY: vertical.middle,
    guideLeft: horizontal.start,
    guideRight: horizontal.end,
    guideTop: vertical.start,
    guideBottom: vertical.end,
    overTrash:
      removable && fingerY >= 0.86 * height && Math.abs(fingerX - 0.5 * width) <= 0.14 * width,
  };
  return { x: rtl ? 1 - horizontal.position : horizontal.position, y: vertical.position, gesture };
}

export function sameGuides(a: StoryStickerGesture, b: StoryStickerGesture) {
  'worklet';
  return (
    a.active === b.active &&
    a.overTrash === b.overTrash &&
    a.guideX === b.guideX &&
    a.guideY === b.guideY &&
    a.guideLeft === b.guideLeft &&
    a.guideRight === b.guideRight &&
    a.guideTop === b.guideTop &&
    a.guideBottom === b.guideBottom
  );
}
