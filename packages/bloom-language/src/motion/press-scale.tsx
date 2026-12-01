/**
 * `.pressScale()` alone: the press feedback a pressable chain draws when
 * nothing else of it plays (`pressesOnly`). The core renderer draws it itself,
 * with no motion layer, so a page whose only motion is a button's press
 * (Mention's FeedHeader) loads none of `/motion`'s nodes, rolls or gestures;
 * `.pressScale()` is no modifier of the motion family (spec `modifierFamilies`).
 * Under an animation, or with anything else that plays, it is `/motion`'s
 * `PressMotionNode`.
 */
import type { ReactNode, RefObject } from 'react';
import { SCALE, usePressScale } from '@oxy.so/bloom/motion';
import { usePrefersReducedMotion } from '@oxy.so/bloom/hooks';

import type { MotionPlan, Outer } from './plan';

const anchors = new Map<string, object>();
/** A transform origin's style, one frozen object per origin. */
export function anchorStyle(origin: string): object {
  let style = anchors.get(origin);
  if (style === undefined) {
    style = Object.freeze({ transformOrigin: origin });
    anchors.set(origin, style);
  }
  return style;
}

const PRESS_REF: RefObject<unknown> = Object.freeze({ current: null });
const NO_PRESS_PROPS = Object.freeze({});

/** What `PressScaleNode` reads of a moving node's props (`MotionNodeProps`). */
export interface PressScaleProps {
  motion: MotionPlan;
  /** Draws the node with `outer` on its outermost box. */
  content: (outer: Outer) => ReactNode;
}

/**
 * A node whose only motion is `.pressScale()`: the hooks Bloom's
 * `PressableScale` holds (reduced motion and the press's one shared value and
 * mapper) and nothing else, so a pressable chain costs what the component it
 * stands for does. It draws what `PressMotionNode` draws when nothing plays.
 */
export function PressScaleNode({ motion, content }: PressScaleProps): ReactNode {
  const reduced = usePrefersReducedMotion();
  const press = usePressScale(!reduced, motion.transform, SCALE.pressed);
  const owns = press.onPressIn !== undefined;
  const style: unknown[] = [];
  // Native: the press's mapper writes the resting transform before its scale.
  if (motion.transform.length > 0 && !owns) style.push({ transform: motion.transform });
  if (motion.anchor !== undefined) style.push(anchorStyle(motion.anchor));
  style.push(press.style);
  return content({
    ref: PRESS_REF,
    style,
    props: owns ? { onPressIn: press.onPressIn, onPressOut: press.onPressOut } : NO_PRESS_PROPS,
    active: true,
    playId: undefined,
  });
}
PressScaleNode.displayName = 'BloomPressScale';
