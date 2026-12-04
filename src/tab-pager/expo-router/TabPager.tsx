import {
  type Component,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type Ref,
} from 'react';
import { findNodeHandle, StyleSheet, View } from 'react-native';
import Animated, {
  dispatchCommand,
  Easing,
  useAnimatedRef,
  useAnimatedStyle,
  useEvent,
  useHandler,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Screen } from 'react-native-screens';
import { animateMotion } from '../../motion/recipes';
import { ScreenActivity } from '../../screen/ScreenActivity';
import { valueAtPage, type PageModel } from '../pages';
import { TabPageContentContext, type TabPageContentHold } from '../page-content';
import type { ViewRef } from '../../styles/native-refs';
import type { TabBackPreview } from './back-preview';
import { PredictiveBackHost, isPredictiveBackAvailable } from './PredictiveBackHost';
import {
  loadPagerView,
  warnPagerViewUnavailable,
  type PageScrollState,
  type PagerViewHandle,
  type PagerViewLikeProps,
} from './pager-view-module';
import { usePrefersReducedMotion } from '../../hooks/use-prefers-reduced-motion';

/** What the layout drives the pager with. */
export interface TabPagerHandle {
  /**
   * A tap selected this page: start moving now, before the route change that
   * follows has rendered.
   */
  select: (name: string) => void;
}

export interface TabPagerProps {
  model: PageModel;
  handle?: Ref<TabPagerHandle>;
  /** The tabs navigator's state. Pages reach their route BY NAME: expo-router sorts its routes. */
  state: { index: number; routes: readonly { key: string; name: string }[] };
  descriptors: Record<string, { render: () => ReactNode }>;
  progress: SharedValue<number>;
  chromeProgress: SharedValue<number>;
  /** A page the reader landed on by swiping. */
  onCommit: (name: string) => void;
  backPreview?: TabBackPreview | null;
  predictiveBackEnabled?: boolean;
  onBackPreviewCommit?: (sessionKey: string, gestureId: number, reject: () => void) => boolean;
}

type PageScrollEvent = { position: number; offset: number };

let animatedPagerView: ComponentType<PagerViewLikeProps> | null | undefined;
function loadAnimatedPagerView() {
  if (animatedPagerView === undefined) {
    const view = loadPagerView();
    animatedPagerView = view
      ? (Animated.createAnimatedComponent(
          view as never,
        ) as unknown as ComponentType<PagerViewLikeProps>)
      : null;
  }
  return animatedPagerView;
}

/**
 * `onPageScroll` on the UI thread. The pager's scroll event is a DIRECT event,
 * so reanimated subscribes to it by name: no JS frame between the finger and
 * the highlight.
 */
function usePageScrollHandler(handler: (event: PageScrollEvent) => void, deps: unknown[]) {
  const { doDependenciesDiffer } = useHandler({ onPageScroll: handler }, deps);
  return useEvent<PageScrollEvent>(
    (event) => {
      'worklet';
      handler(event);
    },
    ['onPageScroll'],
    doDependenciesDiffer,
  );
}

/**
 * The root pages side by side, paged by the platform's own pager (ViewPager2,
 * `UIPageViewController`): the components whose whole job is deciding mid-touch
 * whether a drag belongs to the pager or to a child that also scrolls.
 *
 * PAGES ARE POSITIONAL. The pager addresses children by index, so a page not
 * yet admitted renders an empty view, never `null` — a missing child would
 * shift every page after it.
 *
 * A TAP TRANSITIONS WITHOUT TRAVELLING. To the page next door it slides, as a
 * swipe would: that neighbour is already laid out, and `onPageScroll` drives
 * the highlight. Further away it fades through (Material's bottom-navigation
 * transition): the page in front fades out, the pager cuts, the destination
 * fades in from a slight scale. An animated `setPage` there would scroll
 * through every page in between, unmounted and blank (measured ~680ms a tap on
 * a Pixel 10 Pro), so the highlight is sprung from here instead. Reduced
 * motion cuts.
 *
 * A TAP MOVES AT ONCE. The layout hands the tap to `select` before it
 * navigates, so the pager starts on the press, not once the route change has
 * rendered (that render is the whole app's, and takes a while): the slide
 * next door runs on the platform's pager from the first frame, and further
 * away the highlight springs and the page in front fades out while the
 * destination renders. The route change that follows finds the pager already
 * there.
 *
 * Without `react-native-pager-view` the same pages render as a tap-only stack.
 */
export function TabPager({
  model,
  handle,
  state,
  descriptors,
  progress,
  chromeProgress,
  onCommit,
  backPreview,
  predictiveBackEnabled = false,
  onBackPreviewCommit,
}: TabPagerProps) {
  const PagerView = loadAnimatedPagerView();
  // An animated ref: the fade-through's cut is a command the UI thread sends.
  const pagerRef = useAnimatedRef<Component<PagerViewLikeProps> & PagerViewHandle>();
  const { pages, barPositions, chromeHidden } = model;
  const routeByName = useMemo(
    () => new Map(state.routes.map((route) => [route.name, route])),
    [state.routes],
  );
  const focusedPage = Math.max(0, model.indexOf(state.routes[state.index]?.name ?? ''));
  const previewPage =
    backPreview && isPredictiveBackAvailable() ? model.indexOf(backPreview.to) : -1;
  const [destinationTag, setDestinationTag] = useState(0);
  const destinationRef = useCallback((view: ViewRef | null) => {
    setDestinationTag(view ? (findNodeHandle(view) ?? 0) : 0);
  }, []);
  const predictiveCommitPage = useRef<number | null>(null);
  const lastNativeGesture = useRef(0);
  const pendingGestureId = useRef<number | null>(null);
  const [settledGestureId, setSettledGestureId] = useState(0);
  const [pendingGesture, setPendingGesture] = useState<{
    gestureId: number;
    sessionKey: string;
    destinationTag: number;
    page: number;
    state: TabPagerProps['state'];
  } | null>(null);
  const settleGesture = useCallback((gestureId: number) => {
    setSettledGestureId((current) => Math.max(current, gestureId));
    setPendingGesture((pending) => (pending?.gestureId === gestureId ? null : pending));
    if (pendingGestureId.current === gestureId) {
      predictiveCommitPage.current = null;
      pendingGestureId.current = null;
    }
  }, []);
  useEffect(() => {
    if (!pendingGesture) return;
    if (
      !predictiveBackEnabled ||
      (state === pendingGesture.state && backPreview?.sessionKey !== pendingGesture.sessionKey) ||
      (state !== pendingGesture.state && focusedPage !== pendingGesture.page)
    ) {
      settleGesture(pendingGesture.gestureId);
    }
  }, [
    pendingGesture,
    predictiveBackEnabled,
    state,
    focusedPage,
    settleGesture,
    backPreview?.sessionKey,
  ]);

  // The page the PAGER believes it is on. A swipe commits a route, the route
  // drives the pager, the pager reports the page again: this ref is what keeps
  // the two directions from echoing.
  const pageRef = useRef(focusedPage);
  const reducedMotion = usePrefersReducedMotion();
  // The fade-through's visibility of the pager, 1 at rest.
  const fade = useSharedValue(1);
  const fadeStyle = useAnimatedStyle(
    () => ({
      opacity: fade.value,
      transform: [{ scale: FADE_THROUGH_SCALE + (1 - FADE_THROUGH_SCALE) * fade.value }],
    }),
    [fade],
  );
  // Routes allowed to render: the focused one, and preloading neighbours.
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(
    () => new Set([state.routes[state.index]?.key].filter(Boolean) as string[]),
  );
  // Where the pager has come to REST. Neighbours are measured from here, not
  // from `focusedPage`, so a tap renders only its destination on that frame.
  const [settledPage, setSettledPage] = useState(focusedPage);

  useEffect(() => {
    if (!PagerView) warnPagerViewUnavailable();
  }, [PagerView]);

  const keyForPage = useCallback(
    (page: number) => routeByName.get(pages[page]?.name ?? '')?.key,
    [routeByName, pages],
  );
  const admit = useCallback((keys: (string | undefined)[]) => {
    setLoaded((current) => {
      let next: Set<string> | null = null;
      for (const key of keys) {
        if (!key || current.has(key)) continue;
        next ??= new Set(current);
        next.add(key);
      }
      return next ?? current;
    });
  }, []);
  const neighbourKeys = useCallback(
    (page: number) =>
      [page - 1, page + 1]
        .filter((index) => pages[index]?.preload === true)
        .map((index) => keyForPage(index)),
    [pages, keyForPage],
  );

  // Pages still painting their first content (`useTabPageContentPainted`): their
  // neighbours wait.
  const [painting, setPainting] = useState<ReadonlySet<string>>(() => new Set());
  const contentHold = useCallback(
    (key: string): TabPageContentHold => ({
      hold: () => setPainting((current) => new Set(current).add(key)),
      release: () =>
        setPainting((current) => {
          const next = new Set(current);
          next.delete(key);
          return next;
        }),
    }),
    [],
  );

  const onPageScroll = usePageScrollHandler(
    (event) => {
      'worklet';
      const position = event.position + event.offset;
      progress.value = valueAtPage(barPositions, position);
      chromeProgress.value = valueAtPage(chromeHidden, position);
    },
    [progress, chromeProgress, barPositions, chromeHidden],
  );

  // ROUTE → PAGER: a tap, a deep link, a back gesture. The bar's presence
  // needs nothing here: the provider settles it on every route landing.
  const cutTo = useCallback(
    (page: number) => {
      pagerRef.current?.setPageWithoutAnimation(page);
    },
    [pagerRef],
  );
  // The fade-through's second half: the cut and the fade-in, on the UI thread
  // the moment the page in front has faded out. A hop to JavaScript there would
  // wait behind the route change's render (the whole app's, measured 520 to
  // 650 ms on a Pixel 8a), holding the pager blank mid-fade.
  const fadeThrough = useCallback(
    (page: number) => {
      fade.value = withTiming(0, FADE_OUT, (finished) => {
        'worklet';
        if (!finished) return;
        dispatchCommand(pagerRef, 'setPageWithoutAnimation', [page]);
        fade.value = withTiming(1, FADE_IN);
      });
    },
    [fade, pagerRef],
  );
  // Commit the already-previewed destination before paint, without the normal
  // tap animation or visiting pages between two nonadjacent history entries.
  useLayoutEffect(() => {
    if (predictiveCommitPage.current !== focusedPage) return;
    predictiveCommitPage.current = null;
    pageRef.current = focusedPage;
    cutTo(focusedPage);
    setSettledPage(focusedPage);
    progress.value = barPositions[focusedPage] ?? 0;
    chromeProgress.value = chromeHidden[focusedPage] ?? 0;
  }, [focusedPage, cutTo, progress, chromeProgress, barPositions, chromeHidden]);
  useEffect(() => {
    if (previewPage >= 0) admit([keyForPage(previewPage)]);
  }, [previewPage, admit, keyForPage]);
  const moveTo = useCallback(
    (page: number) => {
      const from = pageRef.current;
      if (page === from) return;
      pageRef.current = page;
      admit([keyForPage(page)]);
      if (!PagerView) {
        setSettledPage(page);
      } else if (!reducedMotion && Math.abs(page - from) === 1) {
        pagerRef.current?.setPage(page);
        return;
      } else if (!reducedMotion) {
        fadeThrough(page);
      } else {
        cutTo(page);
      }
      animateMotion(progress, barPositions[page] ?? 0, 'select');
    },
    [
      keyForPage,
      admit,
      PagerView,
      reducedMotion,
      fadeThrough,
      cutTo,
      progress,
      barPositions,
      pagerRef,
    ],
  );
  useEffect(() => moveTo(focusedPage), [focusedPage, moveTo]);
  useImperativeHandle(
    handle,
    () => ({
      select: (name: string) => {
        const page = model.indexOf(name);
        if (page >= 0) moveTo(page);
      },
    }),
    [model, moveTo],
  );

  // Warm the neighbours of the resting page on the frame AFTER it settled, never
  // on the frame that is already rendering the destination, and only once that
  // page has painted its first content: at launch a neighbour mounted earlier
  // competes with the first page's first paint (Mention: the Videos tab, its reel
  // and its player, next to Home). A swipe admits them at once (below).
  const settledKey = keyForPage(settledPage);
  const settledPainting = settledKey !== undefined && painting.has(settledKey);
  useEffect(() => {
    if (settledPainting) return;
    const frame = requestAnimationFrame(() => admit(neighbourKeys(settledPage)));
    return () => cancelAnimationFrame(frame);
  }, [settledPage, settledPainting, admit, neighbourKeys]);

  const onPageScrollStateChanged = useCallback(
    (event: { nativeEvent: { pageScrollState: PageScrollState } }) => {
      const scrollState = event.nativeEvent.pageScrollState;
      if (scrollState === 'settling') return;
      // A finger may bring either neighbour into view within the frame.
      if (scrollState === 'dragging') admit(neighbourKeys(pageRef.current));
      setSettledPage(pageRef.current);
    },
    [admit, neighbourKeys],
  );

  // PAGER → ROUTE: a released swipe, or our own `setPage` (a no-op by the ref).
  const onPageSelected = useCallback(
    (event: { nativeEvent: { position: number } }) => {
      const next = event.nativeEvent.position;
      if (pendingGesture?.page === next) settleGesture(pendingGesture.gestureId);
      const page = pages[next];
      if (next === pageRef.current || !page) return;
      pageRef.current = next;
      admit([keyForPage(next)]);
      onCommit(page.name);
    },
    [pages, onCommit, admit, keyForPage, pendingGesture, settleGesture],
  );

  const children = pages.map((page, index) => {
    const route = routeByName.get(page.name);
    const descriptor = route ? descriptors[route.key] : undefined;
    const focused = index === focusedPage;
    // A page the finger can bring into view: the one in front, the predictive-back
    // destination and the resting page's neighbours.
    const reachable =
      focused ||
      (PagerView !== null && (index === previewPage || Math.abs(index - settledPage) <= 1));
    const keepPainted = reachable || (PagerView !== null && page.bar && page.preload);
    return (
      <View
        key={page.name}
        ref={index === previewPage ? destinationRef : undefined}
        collapsable={false}
        style={[styles.page, !PagerView && !focused && styles.hidden]}
      >
        {route && descriptor && (focused || loaded.has(route.key)) ? (
          // 2 drives the page in front; 1 keeps a page laid out and painted so
          // it is real under the finger or one tap away (every preloading bar
          // page, and the reachable ones); 0 parks the rest.
          // A page out of reach is also frozen where the app enables freezing
          // (`enableFreeze`): it keeps its state and its last picture but does
          // not re-render until it is reachable again. A reachable page stays
          // live, so a swipe never reveals one that stopped updating.
          <Screen
            enabled
            activityState={focused ? 2 : keepPainted ? 1 : 0}
            // With tap navigation only the focused page is drawable. Keep its peers' state
            // without laying them out or rerendering their timelines in the background.
            freezeOnBlur={PagerView ? undefined : true}
            shouldFreeze={!reachable}
            style={styles.page}
          >
            <PageContentScope pageKey={route.key} contentHold={contentHold}>
              <ScreenActivity active={focused}>{descriptor.render()}</ScreenActivity>
            </PageContentScope>
          </Screen>
        ) : null}
      </View>
    );
  });

  if (!PagerView) return <View style={styles.page}>{children}</View>;
  return (
    <PredictiveBackHost
      style={styles.page}
      enabled={predictiveBackEnabled && (pendingGesture !== null || previewPage >= 0)}
      destinationTag={pendingGesture?.destinationTag ?? destinationTag}
      sessionKey={pendingGesture?.sessionKey ?? backPreview?.sessionKey ?? ''}
      settledGestureId={settledGestureId}
      onBackCommitted={({ nativeEvent }) => {
        if (nativeEvent.gestureId <= lastNativeGesture.current) return;
        lastNativeGesture.current = nativeEvent.gestureId;
        if (
          !predictiveBackEnabled ||
          !backPreview ||
          nativeEvent.sessionKey !== backPreview.sessionKey
        ) {
          settleGesture(nativeEvent.gestureId);
          return;
        }
        predictiveCommitPage.current = previewPage;
        pendingGestureId.current = nativeEvent.gestureId;
        setPendingGesture({ ...nativeEvent, destinationTag, page: previewPage, state });
        if (
          !onBackPreviewCommit?.(nativeEvent.sessionKey, nativeEvent.gestureId, () =>
            settleGesture(nativeEvent.gestureId),
          )
        ) {
          settleGesture(nativeEvent.gestureId);
        }
      }}
    >
      <Animated.View style={[styles.page, fadeStyle]}>
        <PagerView
          ref={pagerRef}
          style={styles.page}
          initialPage={focusedPage}
          // One page either side: exactly what neighbour admission maintains.
          offscreenPageLimit={Math.max(
            1,
            previewPage >= 0 ? Math.abs(previewPage - focusedPage) : 1,
          )}
          // An overdrag at either end is a horizontal gesture stolen from a child.
          overdrag={false}
          onPageScroll={onPageScroll}
          onPageSelected={onPageSelected}
          onPageScrollStateChanged={onPageScrollStateChanged}
        >
          {children}
        </PagerView>
      </Animated.View>
    </PredictiveBackHost>
  );
}

/** Gives a page its hold on its neighbours (`useTabPageContentPainted`). */
function PageContentScope({
  pageKey,
  contentHold,
  children,
}: {
  pageKey: string;
  contentHold: (key: string) => TabPageContentHold;
  children: ReactNode;
}) {
  const value = useMemo(() => contentHold(pageKey), [contentHold, pageKey]);
  return <TabPageContentContext.Provider value={value}>{children}</TabPageContentContext.Provider>;
}

/** Material's fade-through: out fast, in from a slight scale. */
const FADE_THROUGH_SCALE = 0.96;
const FADE_OUT = { duration: 90, easing: Easing.in(Easing.quad) };
const FADE_IN = { duration: 210, easing: Easing.out(Easing.cubic) };

const styles = StyleSheet.create({
  page: { flex: 1 },
  hidden: { display: 'none' },
});
