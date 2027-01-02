import type { EdgeInsets } from 'react-native-safe-area-context';
import { BREAKPOINTS } from '../styles/breakpoints';

/** Motion threshold shared by the hold and pan on a story. */
export const STORY_SLOP = 9;

export type StoryDirection = -1 | 1;
export interface StoryFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One coordinate space for the ring, the interactive canvas and the cube's hinge.
 * On a short window retain enough width for the header, even in landscape. */
export function storyStage(width: number, height: number, insets: EdgeInsets) {
  const compact = width < BREAKPOINTS.sm;
  const margin = compact ? 0 : 20;
  const availableWidth = Math.max(1, width - insets.left - insets.right);
  const availableHeight = Math.max(1, height - insets.top - insets.bottom - 2 * margin);
  const maxWidth = Math.max(1, availableWidth - (compact ? 0 : 2 * 64));
  const stageWidth = compact
    ? Math.min(availableWidth, Math.max(320, (availableHeight * 9) / 16))
    : Math.min(480, maxWidth, Math.max(320, (availableHeight * 9) / 16));
  const stageHeight =
    compact && width <= height ? availableHeight : Math.min(availableHeight, (stageWidth * 16) / 9);
  return {
    x: insets.left + (availableWidth - stageWidth) / 2,
    y: insets.top + margin + (availableHeight - stageHeight) / 2,
    width: stageWidth,
    height: stageHeight,
    compact,
  };
}

export function ringTransform(stage: StoryFrame, ring?: StoryFrame) {
  if (
    !ring ||
    !Number.isFinite(ring.x + ring.y + ring.width + ring.height) ||
    ring.width < 1 ||
    ring.height < 1
  )
    return { x: 0, y: 0, scale: 0.94, cutX: 0, cutY: 0 };
  const diameter = Math.min(ring.width, ring.height);
  return {
    x: ring.x + ring.width / 2 - stage.x - stage.width / 2,
    y: ring.y + ring.height / 2 - stage.y - stage.height / 2,
    scale: Math.min(1, diameter / Math.min(stage.width, stage.height)),
    cutX: Math.max(0, (stage.width - stage.height) / 2),
    cutY: Math.max(0, (stage.height - stage.width) / 2),
  };
}

/** The active and incoming faces share a moving vertical edge. All translations
 * are in local points. Direction is physical, positive for a swipe to the left. */
export function storyHinge(width: number, value: number, face: StoryDirection | 0) {
  'worklet';
  const sign = value < 0 ? -1 : 1;
  const progress = Math.min(1, Math.abs(value));
  const current = face === 0;
  const visible = current || (sign === face && progress > 0);
  const pivot = sign * (0.5 - progress) * width;
  const angle = sign * ((current ? 0 : 1) - progress) * 90;
  return {
    visible,
    pivot,
    angle,
    center: (sign * (current ? -1 : 1) * width) / 2,
    shade: current ? progress * 0.33 : (1 - progress) * 0.33,
  };
}

/** Keep a slow release near the start on the current group. A pointer cancel
 * never navigates, including after the last movement crossed the threshold. */
export function storyRelease(delta: number, velocity: number, extent: number, completed: boolean) {
  'worklet';
  if (!completed || extent <= 0 || Math.abs(delta) < 9) return 0;
  const projected = delta + Math.max(-extent * 0.3, Math.min(extent * 0.3, velocity * 0.12));
  if (Math.sign(projected) !== Math.sign(delta) || Math.abs(projected) < extent * 0.28) return 0;
  return delta > 0 ? 1 : -1;
}
