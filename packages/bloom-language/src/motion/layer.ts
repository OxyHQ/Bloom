/**
 * The motion layer, as the core renderer reaches it: the components that play
 * a node's motion (motion-node.tsx) and its text's rolls (text-roll.tsx). They
 * are `@oxy.so/bloom-language/motion`'s (motion/feature.ts registers them), so a
 * view that plays nothing loads none of them; bloomc imports `/motion` into
 * every module that chains a modifier of the family (`MODIFIER_FAMILY`), and
 * the root loads it too.
 *
 * A node that needs the layer when it is not loaded throws, in every
 * environment, naming the import: an animation is never dropped in silence.
 * `.pressScale()` alone needs none of it: the renderer draws it with
 * `PressScaleNode` (press-scale.tsx), core's own.
 */
import type { ComponentType, ReactElement, ReactNode } from 'react';

import { familyMissing, familyNeed } from '../families';
import type { Modifier } from '../node';

export interface MotionLayer {
  readonly MotionNode: ComponentType<never>;
  readonly PressMotionNode: ComponentType<never>;
  readonly GestureMotionNode: ComponentType<never>;
  readonly ScrollLinkedMotionNode: ComponentType<never>;
  readonly ThemedMotion: ComponentType<never>;
  readonly TextRoll: (props: never) => ReactElement | ReactNode;
  readonly NumericRoll: (props: never) => ReactElement | ReactNode;
}

let layer: MotionLayer | undefined;

/** Registers the motion layer (motion/feature.ts, which `/motion` loads). */
export function defineMotionLayer(value: MotionLayer): void {
  layer = value;
}

/** The motion layer, for a node chaining `modifiers`; throws, naming the import, when it is not loaded. */
export function motionLayer(modifiers: readonly Modifier[]): MotionLayer {
  if (layer !== undefined) return layer;
  throw familyMissing(familyNeed(modifiers, 'motion', 'a view under an `.animation()`'), 'motion');
}
