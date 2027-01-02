import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type MutableRefObject,
} from 'react';
import { Platform } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { ScrollOffsetStore } from '../scroll/store';
import { animateMotion } from '../motion/recipes';
import type { useScrollRestoration as UseScrollRestoration } from '../scroll/use-scroll-restoration';
import type { ScrollRestorationTarget } from '../scroll/types';
import type { ScreenContextValue } from './context';
import { useOptionalScrollRestorationContext } from '../scroll/context';
import { readScrollOwnerHandoff, recordScrollOwnerHandoff } from '../scroll/owner-handoff';
import type { ScreenViewportValue, ScreenHostValue } from './context';
import { useRegisterScreenScroller } from './reselect';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import type { ScrollMetrics } from '../layout/scroll-metrics';

// Retained route Screens can share one panel metric. An outgoing cleanup must
// not clear the next Screen's measurement.
const intrinsicOwners = new WeakMap<ScrollMetrics, object>();

interface ViewportOwner {
  documentFlow: boolean;
  active: boolean;
  offset: number;
  contentId: string | null;
  listRestoration?: ScreenViewportValue['listRestoration'];
}

// A panel can survive a change of navigator that remounts its Screen.
// Keep only the most recent active owner, scoped to that panel's lifetime.
const panelOwners = new WeakMap<object, ViewportOwner>();

const useNoContentId = () => null;

/** Observes the existing owner for chrome/restoration; never computes layout styles. */
export function useScreenViewportBinding(
  screen: ScreenContextValue,
  enabled: boolean,
  documentFlow: boolean,
  reserved: number,
  host?: ScreenHostValue,
  scrollRestorationKey?: string,
) {
  const restoration = useOptionalScrollRestorationContext();
  const useContentId =
    Platform.OS === 'web'
      ? (restoration?.adapter.useScreenContentId ?? useNoContentId)
      : useNoContentId;
  const routeContentId = useContentId();
  const contentId = scrollRestorationKey ?? routeContentId;
  const ownRef = useRef<unknown>(null);
  const scrollRef = enabled && host?.scrollRef ? host.scrollRef : ownRef;
  const contentRef = useRef<unknown>(null);
  const contentHeight = useSharedValue(-1);
  const viewportHeight = useSharedValue(0);
  const metrics = useMemo<ScrollMetrics>(
    () =>
      enabled && host?.metrics
        ? host.metrics
        : { scrollY: screen.scrollY, contentHeight, viewportHeight },
    [enabled, host?.metrics, screen.scrollY, contentHeight, viewportHeight],
  );
  const web = Platform.OS === 'web';
  const restoring = useRef(false);
  const active = useRef(screen.active);
  active.current = screen.active;
  const intrinsicScope = useMemo(
    () => ({ sources: new Map<object, number>() }),
    [contentId, metrics],
  );
  const currentIntrinsicScope = useRef(intrinsicScope);
  currentIntrinsicScope.current = intrinsicScope;
  const setIntrinsicContentHeight = useCallback(
    (source: object, height: number | null) => {
      const metric = metrics.intrinsicContentHeight;
      if (!metric || currentIntrinsicScope.current !== intrinsicScope) return;
      if (height === null) intrinsicScope.sources.delete(source);
      else if (enabled && active.current) intrinsicScope.sources.set(source, height);
      else return;
      if (height !== null) intrinsicOwners.set(metrics, intrinsicScope);
      if (intrinsicOwners.get(metrics) !== intrinsicScope) return;
      const values = [...intrinsicScope.sources.values()];
      metric.value =
        values.length && values.every((value) => value >= 0) ? Math.max(...values) : -1;
    },
    [enabled, intrinsicScope, metrics],
  );
  useLayoutEffect(() => {
    if (!enabled || !screen.active) return;
    return () => {
      intrinsicScope.sources.clear();
      if (intrinsicOwners.get(metrics) === intrinsicScope) {
        intrinsicOwners.delete(metrics);
        if (metrics.intrinsicContentHeight) metrics.intrinsicContentHeight.value = -1;
      }
    };
  }, [enabled, screen.active, intrinsicScope, metrics]);
  const reducedMotion = usePrefersReducedMotion();
  const owner = useRef<ViewportOwner | null>(null);
  const listRestoration = useMemo(() => {
    if (!web || !enabled || !host?.scrollRef || !scrollRestorationKey) return;
    const previous = panelOwners.get(host.scrollRef)?.listRestoration;
    if (previous?.id === scrollRestorationKey) return previous;
    return { store: new ScrollOffsetStore(), id: scrollRestorationKey };
  }, [web, enabled, host?.scrollRef, scrollRestorationKey]);
  // A layout change can clamp the outgoing document before it dispatches its
  // scroll event. Transfer the last live offset, before paint, rather than
  // reading that now-collapsed owner or relying on a route navigation event.
  useLayoutEffect(() => {
    if (!enabled || !web || typeof window === 'undefined') return;
    const shared = scrollRestorationKey ? host?.scrollRef : undefined;
    // A retained but blurred screen may lose its host to another route in
    // this commit. Only discard a record which still belongs to this screen.
    if (!screen.active && shared && panelOwners.get(shared) === owner.current) {
      panelOwners.delete(shared);
    }
    const previous = owner.current ?? (shared ? panelOwners.get(shared) : undefined);
    const element = scrollRef.current as HTMLElement | null;
    const target = documentFlow ? window : element;
    let releaseHandoff: (() => void) | undefined;
    if (
      previous &&
      previous.contentId === contentId &&
      (previous.documentFlow !== documentFlow || !owner.current) &&
      previous.active &&
      screen.active
    ) {
      if (target)
        releaseHandoff = recordScrollOwnerHandoff(target, previous.offset, (offset) => {
          if (owner.current?.documentFlow === documentFlow) owner.current.offset = offset;
        });
      if (documentFlow) window.scrollTo({ top: previous.offset, behavior: 'instant' });
      else if (element) element.scrollTop = previous.offset;
    }
    owner.current = {
      listRestoration,
      contentId,
      documentFlow,
      active: screen.active,
      offset:
        (target ? readScrollOwnerHandoff(target) : undefined) ??
        (documentFlow ? window.scrollY : (element?.scrollTop ?? 0)),
    };
    if (screen.active && host?.scrollRef) {
      if (shared) panelOwners.set(shared, owner.current);
      else panelOwners.delete(host.scrollRef);
    }
    // A newly mounted router sidecar can focus on a later commit. Retain the
    // transfer for this active owner lifetime instead of expiring it during
    // the first passive phase. Departure, blur and unmount release it; unrelated
    // screen/metrics renders do not. Restoration consumes it at most once.
    return releaseHandoff;
  }, [
    enabled,
    web,
    documentFlow,
    screen.active,
    scrollRef,
    contentId,
    host?.scrollRef,
    scrollRestorationKey,
    listRestoration,
  ]);
  useEffect(() => {
    if (!enabled || !web || !screen.active || typeof window === 'undefined') return;
    const element = scrollRef.current as HTMLElement | null;
    const target = documentFlow ? window : element;
    if (!target) return;
    let previous = documentFlow ? window.scrollY : element!.scrollTop;
    const update = () => {
      const node = documentFlow
        ? (document.scrollingElement ?? document.documentElement)
        : element!;
      const y = documentFlow ? window.scrollY : node.scrollTop;
      if (owner.current?.documentFlow === documentFlow)
        owner.current.offset = readScrollOwnerHandoff(target) ?? Math.max(0, y);
      metrics.scrollY.value = Math.max(0, y);
      metrics.contentHeight.value = node.scrollHeight;
      metrics.viewportHeight.value = Math.max(0, node.clientHeight - (documentFlow ? reserved : 0));
      const delta = y - previous;
      previous = y;
      if (restoring.current) return;
      const collapse = y < 24 ? 0 : delta > 3 ? 1 : delta < -3 ? 0 : screen.collapseTarget.value;
      if (collapse !== screen.collapseTarget.value) {
        screen.collapseTarget.value = collapse;
        animateMotion(screen.collapseProgress, collapse, 'expand', reducedMotion);
      }
    };
    update();
    target.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    if (element) observer?.observe(element);
    if (contentRef.current instanceof Element) observer?.observe(contentRef.current);
    if (documentFlow) observer?.observe(document.documentElement);
    return () => {
      target.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [enabled, web, screen, documentFlow, reserved, metrics, reducedMotion]);
  const value = useMemo<ScreenViewportValue>(
    () => ({
      listRestoration,
      kind: !web ? 'native' : documentFlow ? 'document' : 'element',
      scrollRef: documentFlow ? null : scrollRef,
      metrics,
      active: screen.active,
      contentRef,
      setIntrinsicContentHeight,
      scrollTo(options) {
        if (!active.current) return;
        if (web) {
          const target = documentFlow ? window : (scrollRef.current as HTMLElement | null);
          target?.scrollTo({
            left: options.x,
            top: options.y,
            behavior: options.animated === false ? 'auto' : 'smooth',
          });
        } else {
          const target = scrollRef.current as {
            scrollTo?: (options: { x?: number; y?: number; animated?: boolean }) => void;
            scrollToOffset?: (options: { offset: number; animated?: boolean }) => void;
          } | null;
          if (target?.scrollTo) target.scrollTo(options);
          else target?.scrollToOffset?.({ offset: options.y ?? 0, animated: options.animated });
        }
      },
    }),
    [
      web,
      documentFlow,
      metrics,
      screen.active,
      scrollRef,
      setIntrinsicContentHeight,
      listRestoration,
    ],
  );
  // The screen's own viewport answers a reselect, as the page: a list scrolling
  // inside it wins.
  useRegisterScreenScroller(
    enabled
      ? { offset: () => metrics.scrollY.value, scrollToOffset: (y) => value.scrollTo({ y }) }
      : null,
    enabled && screen.active,
    true,
  );
  return { value, scrollRef, contentRef, restoring };
}

/** Optional adapter sidecar: an ordinary Screen does not require a router/provider. */
export function createScreenViewportRestoration(useScrollRestoration: typeof UseScrollRestoration) {
  return function ScreenViewportRestoration({
    target,
    active,
    restoring,
  }: {
    target: ScrollRestorationTarget;
    active: boolean;
    restoring: MutableRefObject<boolean>;
  }) {
    const binding = useScrollRestoration(target, { enabled: active });
    useLayoutEffect(() => {
      restoring.current = binding.restorePending;
      return () => {
        restoring.current = false;
      };
    }, [restoring, binding.restorePending]);
    return null;
  };
}
