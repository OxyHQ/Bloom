// `.keyframes(track, trigger)` on the DOM: SwiftUI's `keyframeAnimator` as one Web Animations track, which the browser plays
// on its own clock (no script per frame, no timers between keyframes): the property from `from` through each keyframe, each
// on its own duration and cubic-bezier, every time the trigger changes to a truthy value. The view's own value holds after.
import type { Node } from './core';
import type { BloomElement } from './nodes';
import { $v, effect, onCleanup, untrack, type Value } from './reactive';

/** The standard library's `Keyframe` and `KeyframeTrack` as the compiler hands them over. */
export interface KeyframeValue {
  readonly value: number;
  readonly duration: number;
  readonly curve: readonly number[];
}
export interface KeyframeTrackValue {
  readonly property: string;
  readonly from: number;
  readonly keyframes: readonly KeyframeValue[];
}

/** One property's value as CSS writes it. */
function css(property: string, value: number): Keyframe {
  switch (property) {
    case 'opacity':
      return { opacity: String(value) };
    case 'x':
      return { translate: `${value}px 0px` };
    case 'y':
      return { translate: `0px ${value}px` };
    case 'scale':
      return { scale: String(value) };
    case 'rotation':
      return { rotate: `${value}deg` };
    case 'maskX':
      return { maskPosition: `${value}% 50%`, webkitMaskPosition: `${value}% 50%` } as Keyframe;
    default:
      return {};
  }
}

/** The track as Web Animations keyframes: each keyframe at its share of the whole, eased into by its own curve. */
export function keyframesOf(track: KeyframeTrackValue): { frames: Keyframe[]; duration: number } {
  const duration = track.keyframes.reduce((sum, k) => sum + Math.max(0, k.duration), 0);
  const frames: Keyframe[] = [{ ...css(track.property, track.from), offset: 0 }];
  let elapsed = 0;
  for (const [i, k] of track.keyframes.entries()) {
    const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = k.curve;
    // A keyframe's easing is the one into the next: the curve of the segment that ends at keyframe i is set on frame i - 1.
    const into = frames[i];
    if (into) into.easing = `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`;
    elapsed += Math.max(0, k.duration);
    frames.push({ ...css(track.property, k.value), offset: duration > 0 ? elapsed / duration : 1 });
  }
  return { frames, duration };
}

export function m$keyframes(
  node: Node,
  track: Value<KeyframeTrackValue>,
  trigger: Value<unknown>,
): BloomElement {
  const e = node as BloomElement;
  let playing: Animation | undefined;
  effect(() => {
    const fire = $v(trigger);
    // The track is read as it is when the trigger fires: a change of the track alone plays nothing.
    const value = untrack(() => $v(track));
    if (!fire || !value || typeof e.animate !== 'function') return;
    if (e.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      return;
    const { frames, duration } = keyframesOf(value);
    if (duration <= 0) return;
    playing?.cancel();
    playing = e.animate(frames, {
      duration,
      delay: Number.parseFloat(e.style.getPropertyValue('--bl-motion-delay')) || 0,
    });
  });
  onCleanup(() => playing?.cancel());
  return e;
}
