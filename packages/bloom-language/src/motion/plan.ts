/**
 * What the renderer plans for a moving node, and the plan's pure parts: the
 * animation scope, a node's motion plan, the box it moves in, and which
 * motion layer a plan needs. The core renderer reads these; the motion layer
 * (motion-node.tsx, loaded by `@oxy.so/bloom-language/motion`) plays them.
 */
import type { RefObject } from 'react';
import type {
  KeyframesValue,
  MotionBinding,
  MotionValue,
  Transform,
  TransitionValue,
} from '@oxy.so/bloom/motion';

import type { DragSpec, PinchSpec, SwipeDirection } from '../node';
import type { Geometry } from '../paint';
import type { Namespace } from './namespace';
import { motionKey, type MotionToken } from './tokens';

/**
 * The animation in scope: a `.animation(motion, value?)` on this view or above
 * it in the same body. `gated` scopes animate only on a render where `value`
 * differs from the last one committed.
 */
export interface AnimationScope {
  readonly motion: MotionToken;
  readonly value: unknown;
  readonly gated: boolean;
}

const scopes = new Map<string, AnimationScope>();

/**
 * A scope as one object while its motion, value and gating are the same, so a
 * `view()` under it re-renders only when the scope changes (a gated value
 * moved), not on every render of the view that declares it.
 */
/** `.scrollLinked()` resolved: the range, each end value, and the chain's own scale and opacity. */
export interface ScrollLinkedPlan {
  from: number;
  to: number;
  scale: number | undefined;
  x: number | undefined;
  y: number | undefined;
  opacity: number | undefined;
  baseScale: number;
  baseOpacity: number;
}

export function scopeOf(motion: MotionToken, value: unknown, gated: boolean): AnimationScope {
  const key = `${motionKey(motion)}|${gated}`;
  const last = scopes.get(key);
  if (last !== undefined && Object.is(last.value, value)) return last;
  const scope = { motion, value, gated };
  scopes.set(key, scope);
  return scope;
}

/** What a node's motion modifiers ask for, collected once by the renderer's plan. */
export interface MotionPlan {
  /**
   * The resting transform (scale, offset, rotation tokens), interned by
   * `transformKey`, and the same by component. Empty when the node's box
   * draws it instead (render.tsx, `placeGeometry`).
   */
  transform: Transform;
  transformKey: string;
  geometry: Geometry;
  /** The point it scales and rotates about (`.anchor()`), as a transform-origin. */
  anchor: string | undefined;
  /** The node's own `.animation()`, which also scopes its subtree. */
  animation: AnimationScope | undefined;
  /** `.animatesColors()`: its box's colour changes play with the animation in scope. */
  colors: boolean;
  /** Its animated colours name the surface fill: its palette is read `OnSurface`. */
  surface: boolean;
  transition: TransitionValue | undefined;
  keyframes: { value: KeyframesValue; trigger: unknown } | undefined;
  /** `.repeatForever()`: keyframes that play again and again while nothing else plays. */
  loop: KeyframesValue | undefined;
  /** `.delay()`, in ms: what this node plays waits that long. */
  delay: number;
  matched: { id: string; namespace: Namespace } | undefined;
  glassSource?: { id: string; namespace: Namespace };
  pressScale: boolean;
  /**
   * Bound geometry (a `MotionValue` in `.offset()`, `.scale()` or
   * `.rotation()`, or a swipe's own offset): the one mapper writes the whole
   * transform, the tokens as constants beside the values.
   */
  bound:
    | {
        translateX: MotionBinding;
        translateY: MotionBinding;
        rotate: MotionBinding;
        scale: MotionBinding;
      }
    | undefined;
  /**
   * `.scrollLinked()`: what follows the nearest enclosing scroll, resolved (the
   * opacity's fraction; the chain's own scale and opacity, which it multiplies).
   */
  scrollLinked: ScrollLinkedPlan | undefined;
  drag: { value: MotionValue; options: DragSpec } | undefined;
  swipe: { direction: SwipeDirection; onSwipe: () => void } | undefined;
  pinch: { value: MotionValue; options: PinchSpec } | undefined;
  /** `.onDoubleTap()`: two taps, on the gesture layer. */
  doubleTap: (() => void) | undefined;
  /** The node is glass: on the web its fades go through the material (see `Play`). */
  glass: boolean;
  /**
   * The node rests moved or animates its resting state (a geometry or opacity
   * modifier, a transition, a matched geometry, press feedback), so its box is
   * animated from the first render on: a CSS transition needs the host it plays
   * on to exist before the change. Without, the box is animated only while
   * keyframes play on it.
   */
  stable: boolean;
}

/**
 * What the outermost box of a moving node takes on top of its own style and
 * props. The renderer puts it on the node's outermost host (its animated twin
 * on native), or around a Bloom component in one box (`MotionWrapper`).
 */
export interface Outer {
  readonly ref: RefObject<unknown>;
  readonly style: readonly unknown[];
  readonly props: Record<string, unknown>;
  /** Whether anything is applied now; a Bloom component is boxed only while it is. */
  readonly active: boolean;
  /** Which playing the box shows: a Bloom component's box is keyed by it, so each one starts over. */
  readonly playId: number | undefined;
}

/**
 * Whether a node's only motion is its press feedback: no animation in scope,
 * nothing it plays, no colours to ease. Such a node is `PressScaleNode`'s.
 */
export function pressesOnly(motion: MotionPlan, scope: AnimationScope | undefined): boolean {
  return (
    motion.pressScale &&
    scope === undefined &&
    motion.animation === undefined &&
    !motion.colors &&
    motion.transition === undefined &&
    motion.keyframes === undefined &&
    motion.loop === undefined &&
    motion.matched === undefined &&
    motion.bound === undefined &&
    motion.drag === undefined &&
    motion.swipe === undefined &&
    motion.pinch === undefined &&
    motion.doubleTap === undefined
  );
}
