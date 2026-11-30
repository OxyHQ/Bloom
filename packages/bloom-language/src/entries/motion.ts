/**
 * `@oxy.so/bloom-language/motion`: what plays. Its values (motion values,
 * transitions, keyframes, namespaces), and the motion layer the renderer draws
 * a moving node with (motion/feature.ts registers it). bloomc imports it into
 * every module that chains a motion modifier (`MODIFIER_FAMILY`); a view drawn
 * without it that needs it throws, naming this import. The root re-exports it.
 */
import '../motion/feature';
export { defineKeyframes } from '../motion/keyframes';
export type { KeyframesValue } from '../motion/keyframes';
export type { Frame as Keyframe } from '../motion/keyframes';
export { asymmetric, move, opacity, scale, TransitionValue } from '../motion/transition';
export { transitionNamespace, useNamespace } from '../motion/namespace';
export { animate, useMappedValue, useMotionValue } from '../motion/values';
export type { MotionValue } from '../motion/values';
export type { Namespace } from '../motion/namespace';
