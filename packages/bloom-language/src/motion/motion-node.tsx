import {
  createElement,
  Fragment,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  GestureDetector,
  useCompetingGestures,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import { View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { mergeRefs, usePrefersReducedMotion } from '@oxy.so/bloom/hooks';
import { useScrollOffset } from '@oxy.so/bloom/layout';
import {
  COLOR_TRANSITION_PROPS,
  SCALE,
  LeavingContext,
  defineKeyframes,
  timingOf,
  transitionStyle,
  useDerivedMotionValue,
  useDoubleTap,
  useDrag,
  useMotionStyle,
  useMotionValue,
  useMotionValueOf,
  usePinch,
  usePlay,
  usePressScale,
  useSwipe,
  withDelay,
  type KeyframesValue,
  type MotionBinding,
  type MotionValue,
  type Play,
  type Timing,
  type Transform,
  type TransitionValue,
} from '@oxy.so/bloom/motion';
import { OverlayRoot } from '@oxy.so/bloom/overlay';
import { Portal } from '@oxy.so/bloom/portal';

import type { DragSpec, PinchSpec, SwipeDirection } from '../node';
import { type Geometry, type Palette, withSurface } from '../paint';
import type { Frame, Lander, Namespace } from './namespace';
import { motionKey, resolveMotion, type MotionToken } from './tokens';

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

/** How far through its range `offset` is: 0 at `from`, 1 at `to`, clamped. A worklet. */
export function scrollProgress(offset: number, from: number, to: number): number {
  'worklet';
  if (to === from) return offset >= to ? 1 : 0;
  const t = (offset - from) / (to - from);
  return t < 0 ? 0 : t > 1 ? 1 : t;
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

export interface MotionNodeProps {
  motion: MotionPlan;
  /** `.scrollLinked()`'s values, which `ScrollLinkedMotionNode` derives from the scroll. */
  linked?: ScrollLinkedValues;
  /**
   * Keyed by `.id()` and with a transition, so a list's `Presence` keeps it
   * while it leaves (by index, a removal and a reorder look the same).
   */
  exit: boolean;
  scope: AnimationScope | undefined;
  /**
   * Native, a node that animates its colours: the paint of its tree, so the
   * render a theme switch makes changes them at once.
   */
  theme?: unknown;
  /** Draws the node with `outer` on its outermost box. */
  content: (outer: Outer) => ReactNode;
}

const ORIGIN_TOP_LEFT = { transformOrigin: 'left top' };
/** A view whose copy is flying to it between screens: there, but not seen until it lands. */
const AWAITING = { opacity: 0 };
/** A loop's playing: one id of its own, so it starts over after any other. */
const LOOP_ID = -2;

const anchors = new Map<string, object>();
function anchorStyle(origin: string): object {
  let style = anchors.get(origin);
  if (style === undefined) {
    style = Object.freeze({ transformOrigin: origin });
    anchors.set(origin, style);
  }
  return style;
}

/** Whether a scope animates this render, given the value the last commit saw. */
function animates(scope: AnimationScope | undefined, last: { value: unknown } | undefined) {
  if (scope === undefined) return false;
  if (!scope.gated) return true;
  return last !== undefined && !Object.is(last.value, scope.value);
}

interface Committed {
  value: unknown;
  transformKey: string;
  timing: Timing | undefined;
  theme: unknown;
}

/** The keyframes a matched view plays to come from `from` to where it is. */
function moveFrom(from: Frame, to: Frame): KeyframesValue | undefined {
  if (to.width === 0 || to.height === 0) return undefined;
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  if (dx === 0 && dy === 0 && sx === 1 && sy === 1) return undefined;
  return defineKeyframes([
    { at: 0, translateX: dx, translateY: dy, scaleX: sx, scaleY: sy },
    { at: 1, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 },
  ]);
}

function measure(node: unknown): Frame | undefined {
  const target = node as { getBoundingClientRect?: () => Frame } | null;
  const rect = target?.getBoundingClientRect?.();
  return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : undefined;
}

/**
 * A node with motion modifiers: the one component that holds motion state
 * (which keyframes play, a matched move, the last value of a gated scope), so
 * nodes without motion stay plain elements with no hooks.
 *
 * At most one playing at a time, by priority: leaving, then keyframes, then a
 * matched move, then the insertion, then a loop (which starts once the
 * insertion ends). Everything it plays waits the node's `.delay()`; a delayed
 * playing holds its first frame while it waits.
 */
function useMotion(
  { motion, scope, theme, content }: MotionNodeProps,
  press: { style: readonly unknown[]; ownsTransform: boolean; bound?: boolean },
) {
  const reduced = usePrefersReducedMotion();
  // Set while a list's Presence keeps this node after it left.
  // Only a node with a transition is the leaver; one inside it plays nothing
  // and must not let the child go.
  const context = useContext(LeavingContext);
  const leaving = motion.transition === undefined ? undefined : context;
  const ref = useRef<unknown>(null);
  const own = motion.animation ?? scope;
  const committed = useRef<Committed | undefined>(undefined);
  const last = committed.current;
  const delayed = (of: Timing | undefined) =>
    of === undefined ? undefined : withDelay(of, motion.delay);
  const fill = motion.delay > 0 ? 'backwards' : 'none';
  // Native: a theme switch re-renders a node that animates its colours with a
  // new palette; that render changes them at once, and the next plays them again.
  const switched = last !== undefined && last.theme !== theme;
  const [, replay] = useState(0);

  // A state change of the resting transform, opacity or colours animates with the scope's motion.
  let timing: Timing | undefined;
  if (!reduced && own !== undefined) {
    if (animates(own, last)) timing = delayed(timingOf(resolveMotion(own.motion)));
    else if (own.gated && last !== undefined && last.transformKey === motion.transformKey) {
      timing = last.timing;
    }
  }

  // Keyframes: each change of the trigger to a truthy value plays them once.
  const [keyframes, setKeyframes] = useState({
    trigger: motion.keyframes?.trigger,
    id: 0,
    on: false,
  });
  const trigger = motion.keyframes?.trigger;
  if (!Object.is(trigger, keyframes.trigger)) {
    const play = Boolean(trigger) && !reduced;
    setKeyframes({ trigger, id: keyframes.id + (play ? 1 : 0), on: play || keyframes.on });
  }

  // A matched move, found after layout (see the effect below).
  const [moved, setMoved] = useState<{ id: number; frames: KeyframesValue } | undefined>();
  // A loop waits for the insertion to end.
  const [inserted, setInserted] = useState(false);
  const loop = motion.loop;

  let play: Play | undefined;
  if (leaving !== undefined && motion.transition !== undefined) {
    const remove = motion.transition.remove;
    const removeTiming = delayed(remove.timing(own?.motion));
    if (removeTiming !== undefined && !reduced) {
      play = {
        id: -1,
        keyframes: remove,
        timing: removeTiming,
        fill: 'forwards',
        material: motion.glass,
        onEnd: leaving.onLeft,
      };
    }
  } else if (keyframes.on && motion.keyframes !== undefined) {
    const kfTiming = delayed(motion.keyframes.value.timing(own?.motion));
    if (kfTiming !== undefined) {
      play = {
        id: keyframes.id,
        keyframes: motion.keyframes.value,
        timing: kfTiming,
        fill,
        material: motion.glass,
        onEnd: () =>
          setKeyframes((state) => (state.id === keyframes.id ? { ...state, on: false } : state)),
      };
    }
  } else if (moved !== undefined && own !== undefined) {
    play = {
      id: moved.id,
      keyframes: moved.frames,
      timing: withDelay(timingOf(resolveMotion(own.motion)), motion.delay),
      fill,
      material: motion.glass,
      onEnd: undefined,
    };
  } else if (motion.transition !== undefined && !reduced && !(loop !== undefined && inserted)) {
    const insert = motion.transition.insert;
    const insertTiming = delayed(insert.timing(own?.motion));
    if (insertTiming !== undefined) {
      play = {
        id: 0,
        keyframes: insert,
        timing: insertTiming,
        fill,
        material: motion.glass,
        onEnd: loop === undefined ? undefined : () => setInserted(true),
      };
    }
  }
  if (play === undefined && loop !== undefined && leaving === undefined && !reduced) {
    // Its own motion (a loop token's), else the scope's: a loop with neither plays nothing.
    const loopTiming = delayed(loop.timing(own?.motion));
    if (loopTiming !== undefined) {
      play = {
        id: LOOP_ID,
        keyframes: loop,
        timing: loopTiming,
        fill,
        repeat: true,
        material: motion.glass,
        onEnd: undefined,
      };
    }
  }
  const played = usePlay(ref, play);

  // Leaving under reduced motion (or with no motion to leave by): gone at once.
  const leavesAtOnce = leaving !== undefined && play === undefined;
  useLayoutEffect(() => {
    if (leavesAtOnce) leaving?.onLeft();
  }, [leavesAtOnce, leaving]);

  const matched = motion.matched;
  useLayoutEffect(() => {
    committed.current = { value: own?.value, transformKey: motion.transformKey, timing, theme };
    if (switched) replay((count) => count + 1);
    if (matched === undefined || matched.namespace.landers !== undefined) return;
    const frame = measure(ref.current);
    if (frame === undefined) return;
    const { frames } = matched.namespace;
    const before = frames.get(matched.id);
    frames.set(matched.id, { frame, value: own?.value });
    if (before === undefined || reduced || own === undefined) return;
    if (own.gated && Object.is(before.value, own.value)) return;
    const move = moveFrom(before.frame, frame);
    if (move !== undefined) setMoved((state) => ({ id: (state?.id ?? 0) + 1, frames: move }));
  });

  // Between screens (`transitionNamespace()`): a copy of the view flies over
  // every screen from where the other view with its id is, while it waits.
  const [flight, setFlight] = useState<{ id: number; from: Frame; to: Frame } | undefined>();
  const latest = useRef({ own, reduced });
  latest.current = { own, reduced };
  const matchedId = matched?.id;
  const namespace = matched?.namespace;
  useLayoutEffect(() => {
    const landers = namespace?.landers;
    if (matchedId === undefined || namespace === undefined || landers === undefined) return;
    const lander: Lander = {
      measure: () => measure(ref.current),
      land: (from) => {
        const to = measure(ref.current);
        if (to === undefined || latest.current.reduced || latest.current.own === undefined) return;
        if (moveFrom(from, to) === undefined) return;
        setFlight((state) => ({ id: (state?.id ?? 0) + 1, from, to }));
      },
    };
    let here = landers.get(matchedId);
    if (here === undefined) {
      here = new Set();
      landers.set(matchedId, here);
    }
    // From another view with the id on screen now (the screen under this one),
    // else from the one that left as this one came (the screen it replaced).
    let from: Frame | undefined;
    for (const other of here) from ??= other.measure();
    from ??= namespace.frames.get(matchedId)?.frame;
    namespace.frames.delete(matchedId);
    here.add(lander);
    if (from !== undefined) lander.land(from);
    const others = here;
    return () => {
      others.delete(lander);
      const frame = measure(ref.current);
      if (frame === undefined) return;
      // The one still on screen flies back from here; else the next to come does.
      if (others.size > 0) for (const other of others) other.land(frame);
      else namespace.frames.set(matchedId, { frame, value: undefined });
    };
  }, [matchedId, namespace]);
  const copyRef = useRef<unknown>(null);
  const flown = usePlay(
    copyRef,
    flight === undefined || own === undefined
      ? undefined
      : {
          id: flight.id,
          keyframes: moveFrom(flight.from, flight.to) as KeyframesValue,
          timing: withDelay(timingOf(resolveMotion(own.motion)), motion.delay),
          fill: 'forwards',
          material: motion.glass,
          onEnd: () => setFlight((state) => (state?.id === flight.id ? undefined : state)),
        },
  );
  const flying =
    flight === undefined
      ? null
      : createElement(
          Portal,
          null,
          createElement(
            OverlayRoot,
            null,
            createElement(
              View,
              {
                pointerEvents: 'none',
                style: {
                  position: 'absolute',
                  left: flight.to.x,
                  top: flight.to.y,
                  width: flight.to.width,
                  height: flight.to.height,
                },
              },
              content({
                ref: copyRef,
                style: [ORIGIN_TOP_LEFT, flown.style],
                props: { ref: copyRef, ...flown.props },
                active: true,
                playId: flight.id,
              }),
            ),
          ),
        );

  const style: unknown[] = [];
  if (flight !== undefined) style.push(AWAITING);
  if (motion.transform.length > 0 && !press.ownsTransform)
    style.push({ transform: motion.transform });
  if (motion.anchor !== undefined) style.push(anchorStyle(motion.anchor));
  // A change plays on the box: its geometry and opacity, and its colours when
  // it animates them. A bound view's geometry follows its values; `.animation()`
  // does not ease it.
  if (timing !== undefined && motion.stable && !press.bound)
    style.push(transitionStyle(timing, motion.colors && !switched));
  if (matched !== undefined) style.push(ORIGIN_TOP_LEFT);
  style.push(...press.style);
  if (played.style !== undefined) style.push(played.style);

  const props: Record<string, unknown> = {
    ref,
    ...played.props,
    ...(motion.colors ? COLOR_TRANSITION_PROPS : undefined),
  };
  if (matched !== undefined) {
    props.onLayout = () => {
      const frame = measure(ref.current);
      if (frame !== undefined)
        matched.namespace.frames.set(matched.id, { frame, value: own?.value });
    };
  }
  return { style, props, play, flying };
}

/**
 * A leaver's leaving is its own: what is inside it does not leave with it.
 * A copy flying to it between screens is drawn beside it.
 */
function leaverOnly(motion: MotionPlan, node: ReactNode, flying: ReactNode): ReactNode {
  const drawn = flying === null ? node : createElement(Fragment, null, node, flying);
  return motion.transition === undefined ? (
    drawn
  ) : (
    <LeavingContext.Provider value={undefined}>{drawn}</LeavingContext.Provider>
  );
}

const NO_PRESS = { style: [] as readonly unknown[], ownsTransform: false };

/**
 * Native, a node that animates its colours and paints the surface fill: its
 * motion node with its tree's paint and the fill `OnSurface` hands it. (One
 * that names no surface fill takes its tree's paint as it is drawn.) The web
 * needs none: a switch there is the document's (`applyThemeAtOnce`).
 */
export function ThemedMotion({
  node,
  palette,
  surface,
  ...props
}: MotionNodeProps & {
  node: (props: MotionNodeProps) => ReactNode;
  palette: Palette;
  surface?: string;
}): ReactNode {
  return createElement(node, { ...props, theme: withSurface(palette.paint, surface) });
}
ThemedMotion.displayName = 'BloomThemedMotion';

export function MotionNode(props: MotionNodeProps): ReactNode {
  const { style, props: hostProps, play, flying } = useMotion(props, NO_PRESS);
  return leaverOnly(
    props.motion,
    props.content({
      ref: hostProps.ref as RefObject<unknown>,
      style,
      props: hostProps,
      active: props.motion.stable || play !== undefined,
      playId: play?.id,
    }),
    flying,
  );
}
MotionNode.displayName = 'BloomMotion';

/** A node with `.pressScale()`: the same, plus press feedback on its outermost box. */
export function PressMotionNode(props: MotionNodeProps): ReactNode {
  const reduced = usePrefersReducedMotion();
  const press = usePressScale(!reduced, props.motion.transform, SCALE.pressed);
  // Native: the press's one mapper writes the transform, the resting one first.
  // Web: a class scales with the CSS `scale` property, beside the transform.
  const {
    style,
    props: hostProps,
    play,
    flying,
  } = useMotion(props, { style: [press.style], ownsTransform: press.onPressIn !== undefined });
  if (press.onPressIn !== undefined) {
    hostProps.onPressIn = press.onPressIn;
    hostProps.onPressOut = press.onPressOut;
  }
  return leaverOnly(
    props.motion,
    props.content({
      ref: hostProps.ref as RefObject<unknown>,
      style,
      props: hostProps,
      active: true,
      playId: play?.id,
    }),
    flying,
  );
}
PressMotionNode.displayName = 'BloomPressMotion';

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

const PRESS_REF: RefObject<unknown> = Object.freeze({ current: null });
const NO_PRESS_PROPS = Object.freeze({});

/**
 * A node whose only motion is `.pressScale()`: the hooks Bloom's
 * `PressableScale` holds (reduced motion and the press's one shared value and
 * mapper) and nothing else, so a pressable chain costs what the component it
 * stands for does. It draws what `PressMotionNode` draws when nothing plays.
 */
export function PressScaleNode({ motion, content }: MotionNodeProps): ReactNode {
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

const NO_SWIPE = () => {};

/**
 * A node with bound geometry or a gesture (`.drag()`, `.swipe()`, `.pinch()`,
 * `.onDoubleTap()`): Bloom's
 * gesture layer writes the values from Gesture Handler's callbacks, and the
 * one mapper (`useMotionStyle`) moves the box. Native: no JS per frame.
 */
export function GestureMotionNode(props: MotionNodeProps): ReactNode {
  const { motion } = props;
  const reduced = usePrefersReducedMotion();
  const idle = useMotionValue(0);
  const drag = motion.drag;
  const dragGesture = useDrag(drag?.value ?? idle, {
    axis: drag?.options.axis ?? 'y',
    min: drag?.options.min,
    max: drag?.options.max,
    enabled: drag !== undefined,
    onEnd: drag?.options.onEnd,
  });
  const swipe = useSwipe(motion.swipe?.direction ?? 'up', motion.swipe?.onSwipe ?? NO_SWIPE, {
    enabled: motion.swipe !== undefined,
    reducedMotion: reduced,
  });
  const pinch = motion.pinch;
  const pinchGesture = usePinch(pinch?.value ?? idle, {
    min: pinch?.options.min,
    max: pinch?.options.max,
    enabled: pinch !== undefined,
    onEnd: pinch?.options.onEnd,
  });
  const doubleTap = useDoubleTap(motion.doubleTap ?? NO_SWIPE, {
    enabled: motion.doubleTap !== undefined,
  });
  // A pinch holds the touch beside a drag; two taps compete with both.
  const moves = useSimultaneousGestures(
    useCompetingGestures(dragGesture, swipe.gesture),
    pinchGesture,
  );
  const gesture = useCompetingGestures(doubleTap, moves);

  const linked = props.linked;

  const bound = motion.bound ?? { translateX: 0, translateY: 0, rotate: 0, scale: 1 };
  const across = motion.swipe?.direction === 'left' || motion.swipe?.direction === 'right';
  const withSwipe = (binding: MotionBinding, axis: boolean) =>
    motion.swipe !== undefined && axis ? [binding, swipe.value].flat() : binding;
  const withLinked = (binding: MotionBinding, delta: MotionValue | undefined): MotionBinding =>
    delta === undefined ? binding : [binding, delta].flat();
  const mapped = useMotionStyle({
    translateX: withLinked(withSwipe(bound.translateX, across), linked?.x),
    translateY: withLinked(withSwipe(bound.translateY, !across), linked?.y),
    rotate: bound.rotate,
    scale: withLinked(bound.scale, linked?.scale),
    ...(linked?.opacity === undefined
      ? {}
      : { opacity: [motion.scrollLinked?.baseOpacity ?? 1, linked.opacity] }),
  });
  const {
    style,
    props: hostProps,
    play,
    flying,
  } = useMotion(props, { style: [mapped.style], ownsTransform: true, bound: true });
  const own = hostProps.ref as RefObject<unknown>;
  const ref = useMemo(() => mergeRefs([own, mapped.ref]), [own, mapped.ref]);
  hostProps.ref = ref;
  return leaverOnly(
    motion,
    <GestureDetector gesture={gesture}>
      {props.content({ ref: own, style, props: hostProps, active: true, playId: play?.id })}
    </GestureDetector>,
    flying,
  );
}
GestureMotionNode.displayName = 'BloomGestureMotion';

/**
 * `.scrollLinked()`'s values: each a delta from the identity that a worklet
 * derives from the nearest enclosing scroll's offset (Bloom's
 * `useScrollOffset`), so the mapper adds it to the chain's own constant on the
 * UI thread. A scale or an opacity multiplies the chain's own
 * (`base × (1 + t × (end − 1))`, written as the delta `base × t × (end − 1)`).
 * With no enclosing scroll, nothing follows it: the identity. The hooks run
 * whether or not the node is linked, so their order never changes.
 */
/** What follows the scroll: each a delta the mapper adds to the chain's constant. */
interface ScrollLinkedValues {
  x: MotionValue | undefined;
  y: MotionValue | undefined;
  scale: MotionValue | undefined;
  opacity: MotionValue | undefined;
}

/**
 * A node chained with `.scrollLinked()`: its values derived from the scroll, then the gesture
 * host's one mapper. A node of its own, so no other moving node subscribes to a scroll.
 */
export function ScrollLinkedMotionNode(props: MotionNodeProps): ReactNode {
  const linked = useScrollLinked(props.motion.scrollLinked);
  return createElement(GestureMotionNode, { ...props, linked });
}
ScrollLinkedMotionNode.displayName = 'BloomScrollLinkedMotion';

function useScrollLinked(plan: ScrollLinkedPlan | undefined): ScrollLinkedValues | undefined {
  const scroll = useScrollOffset();
  // With no enclosing scroll, a still zero: the hooks below run all the same.
  const still = useSharedValue(0);
  const offset = useMotionValueOf(scroll ?? still);
  const from = plan?.from ?? 0;
  const to = plan?.to ?? 0;
  const x = plan?.x ?? 0;
  const y = plan?.y ?? 0;
  const scale = (plan?.baseScale ?? 1) * ((plan?.scale ?? 1) - 1);
  const opacity = (plan?.baseOpacity ?? 1) * ((plan?.opacity ?? 1) - 1);
  const dx = useDerivedMotionValue(
    [offset],
    useCallback(
      (v: number) => {
        'worklet';
        return scrollProgress(v, from, to) * x;
      },
      [from, to, x],
    ),
  );
  const dy = useDerivedMotionValue(
    [offset],
    useCallback(
      (v: number) => {
        'worklet';
        return scrollProgress(v, from, to) * y;
      },
      [from, to, y],
    ),
  );
  const ds = useDerivedMotionValue(
    [offset],
    useCallback(
      (v: number) => {
        'worklet';
        return scrollProgress(v, from, to) * scale;
      },
      [from, to, scale],
    ),
  );
  const da = useDerivedMotionValue(
    [offset],
    useCallback(
      (v: number) => {
        'worklet';
        return scrollProgress(v, from, to) * opacity;
      },
      [from, to, opacity],
    ),
  );
  if (plan === undefined || scroll === null) return undefined;
  return {
    x: plan.x === undefined ? undefined : dx,
    y: plan.y === undefined ? undefined : dy,
    scale: plan.scale === undefined ? undefined : ds,
    opacity: plan.opacity === undefined ? undefined : da,
  };
}
