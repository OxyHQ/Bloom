/**
 * Measure a trigger into the viewport-relative box `resolveDropdownPlacement`
 * takes. WEB ONLY — imported by the `.web.tsx` forks; the native families
 * present a sheet and never anchor to anything.
 *
 * `getBoundingClientRect` rather than `measureInWindow`: the panels are
 * `position: fixed`, so viewport coordinates are exactly what they need, and
 * the DOM call is synchronous — an async `measureInWindow` callback lands a
 * frame late and the surface visibly jumps into place on open.
 */
import {
  type ComponentRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { View } from 'react-native';

import type { FloatingAnchor } from './types';
import { useFrameThrottle } from './use-frame-throttle';

/** The IME and pinch/pan can change the visible area without moving the layout viewport. */
export function observeViewportChanges(schedule: () => void): () => void {
  const visual = window.visualViewport;
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, true);
  visual?.addEventListener('resize', schedule);
  visual?.addEventListener('scroll', schedule);
  return () => {
    window.removeEventListener('resize', schedule);
    window.removeEventListener('scroll', schedule, true);
    visual?.removeEventListener('resize', schedule);
    visual?.removeEventListener('scroll', schedule);
  };
}

/**
 * react-native-web resolves a `View` ref to the DOM element itself. Read
 * through the one method needed rather than asserting the whole `HTMLElement`
 * interface, so a ref that is NOT a DOM node (a jsdom stub, a native build that
 * reached this file by accident) answers `null` instead of throwing.
 */
export function rectOf(node: ComponentRef<typeof View> | null): FloatingAnchor | null {
  const element = node as unknown as { getBoundingClientRect?: () => DOMRect } | null;
  if (typeof element?.getBoundingClientRect !== 'function') return null;
  const box = element.getBoundingClientRect();
  return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
}

let warnedDetachedTrigger = false;

/**
 * The trigger's box, as the surface anchors to it.
 *
 * The rect is the trigger's WRAPPER (`TriggerSlot`), which normally hugs the
 * control. Under `asChild` a caller can position the CHILD out of flow
 * (`position: absolute` on the button) and leave the wrapper an empty 0×0 box
 * wherever it fell — the menu then opened at that spot, the window's corner in
 * the case that found it. A zero-area wrapper with a laid-out first child
 * anchors to the child instead, and says once in development where the
 * geometry belongs.
 */
export function triggerRectOf(node: ComponentRef<typeof View> | null): FloatingAnchor | null {
  const own = rectOf(node);
  if (!own || own.right > own.left || own.bottom > own.top) return own;
  const child = (node as unknown as { firstElementChild?: Element | null } | null)
    ?.firstElementChild;
  if (typeof child?.getBoundingClientRect !== 'function') return own;
  const box = child.getBoundingClientRect();
  if (box.width === 0 && box.height === 0) return own;
  if (process.env.NODE_ENV !== 'production' && !warnedDetachedTrigger) {
    warnedDetachedTrigger = true;
    console.warn(
      `[Bloom] A menu or popover trigger's anchor wrapper is 0×0 at (${own.left}, ${own.top}) while its \`asChild\` control is laid out elsewhere — the control is positioned out of flow. The surface anchors to the control for now; put position and size on the TRIGGER's \`style\` (the wrapper the surface measures), not on the child.`,
    );
  }
  return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
}

/**
 * A `ResizeObserver` calling `onResize` when `node` (a DOM element: what
 * react-native-web resolves a `View` ref to) or its first child changes size;
 * `null` where there is no element or no `ResizeObserver` (native, a test DOM).
 * The first child is the `asChild` control a zero-area trigger anchors to
 * (`triggerRectOf`). An observer reports each element once as it starts
 * watching it; a measurement of a box that did not move publishes nothing.
 */
export function observeSize(node: unknown, onResize: () => void): ResizeObserver | null {
  if (!(typeof Element !== 'undefined' && node instanceof Element)) return null;
  if (typeof ResizeObserver === 'undefined') return null;
  const observer = new ResizeObserver(() => onResize());
  observer.observe(node);
  if (node.firstElementChild) observer.observe(node.firstElementChild);
  return observer;
}

/**
 * Do two measurements describe the same box? Two `null`s do; a `null` and a box
 * do not.
 *
 * The anchor is the INPUT to every surface's placement, so its identity is what
 * decides whether an open panel re-renders. A fresh object per scroll event
 * re-resolves the placement, re-measures the panel and re-registers its
 * listeners for a trigger that did not move — which is most scroll events, since
 * a trigger inside a `position: fixed` header or a non-scrolling ancestor keeps
 * its viewport box while the page moves under it.
 */
export function sameAnchor(a: FloatingAnchor | null, b: FloatingAnchor | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.right === b.right;
}

/**
 * The trigger's viewport box while `open`, re-measured on scroll, on a window
 * resize, and when the trigger itself changes size.
 * `null` until it has been measured — callers render nothing until then rather
 * than painting at the wrong place for one frame.
 *
 * Opening measures SYNCHRONOUSLY in a layout effect, so the surface's first
 * painted frame is already in the right place. Everything after that is
 * coalesced to one measurement per animation frame ({@link useFrameThrottle})
 * and only replaces the box when it actually moved.
 */
export function useAnchorRect(
  ref: React.RefObject<ComponentRef<typeof View> | null>,
  open: boolean,
  measureVirtual?: () => FloatingAnchor | null,
): FloatingAnchor | null {
  const [anchor, setAnchor] = useState<FloatingAnchor | null>(null);
  // What was last published, mirrored so an unchanged measurement never reaches
  // the dispatcher at all. Returning the current state from a `setState` updater
  // is NOT the same thing: React still re-renders the component once before it
  // bails out, which on a scroll is a render per frame for a surface that has
  // not moved.
  const published = useRef<FloatingAnchor | null>(null);

  const store = useCallback((next: FloatingAnchor | null) => {
    if (sameAnchor(published.current, next)) return;
    published.current = next;
    setAnchor(next);
  }, []);

  const measure = useCallback(() => {
    store(measureVirtual ? measureVirtual() : triggerRectOf(ref.current));
  }, [ref, store, measureVirtual]);

  const [schedule, cancel] = useFrameThrottle(measure);

  useLayoutEffect(() => {
    if (!open) {
      // The frame a scroll armed outlives the event that armed it, so a close
      // has to drop it in the SAME phase it clears the box — a pass that
      // survived would re-publish the anchor of a surface that is already gone.
      // In the commit, not in the passive cleanup below: animation frames run
      // before the paint that the passive effects are flushed after.
      cancel();
      store(null);
      return;
    }
    measure();
  }, [open, measure, store, cancel]);

  // A virtual anchor (a text selection) has no box of its own to watch.
  const virtual = measureVirtual !== undefined;
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    // Capture phase: a scroll inside any ancestor moves the trigger too, and a
    // bubbling listener never sees a scroll on an inner container.
    //
    // `schedule` is stable for the hook's whole life, so this pair is registered
    // ONCE per open and survives every re-measurement.
    const unobserveViewport = observeViewportChanges(schedule);
    // The trigger can change size with nothing scrolling or resizing the window:
    // its label's web font lands after the surface opened, its text changes. The
    // surface was placed against the old box, so it is re-measured when the
    // trigger's box (and, under `asChild`, its control's) changes size.
    const observer = virtual ? null : observeSize(ref.current, schedule);
    return () => {
      unobserveViewport();
      observer?.disconnect();
    };
  }, [open, schedule, ref, virtual]);

  return anchor;
}
