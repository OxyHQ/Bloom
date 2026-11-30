/**
 * Registers the motion layer (motion/layer.ts): what `@oxy.so/bloom-language/motion`
 * loads. A side effect by design, declared in package.json's `sideEffects`, so a
 * bundler keeps the bare `import '@oxy.so/bloom-language/motion'` bloomc writes.
 */
import { defineMotionLayer, type MotionLayer } from './layer';
import {
  GestureMotionNode,
  MotionNode,
  PressMotionNode,
  PressScaleNode,
  ScrollLinkedMotionNode,
  ThemedMotion,
} from './motion-node';
import { NumericRoll, TextRoll } from './text-roll';

defineMotionLayer({
  MotionNode,
  PressMotionNode,
  PressScaleNode,
  GestureMotionNode,
  ScrollLinkedMotionNode,
  ThemedMotion,
  TextRoll,
  NumericRoll,
} as unknown as MotionLayer);
