import { IS_WEB } from '../styles/platform';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import {
  surfacePresenceStyle,
  useEnteredPresence,
  useSurfacePresenceContent,
} from '../surface/use-surface-presence';
import Animated, {
  cancelAnimation,
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type AnimatedStyle,
} from 'react-native-reanimated';
import { UNSET } from '../styles/animated-style';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

const AnimatedView = Animated.createAnimatedComponent(View);
/** The measured slot, with the 6px gap under its card. */
const SLOT = { position: 'relative', flexShrink: 0, paddingBottom: 6 } as const;
const DURATION = 320;
const WEB = Platform.OS === 'web';
const PRESENCE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

export interface PresentBoardItem<Item> {
  item: Item;
  present: boolean;
  initial: boolean;
}

/** Removed items retain only their pixels; interactive nodes leave immediately. */
export function reconcileBoardPresence<Item>(
  previous: PresentBoardItem<Item>[],
  items: readonly Item[],
  getItemId: (item: Item) => string,
): PresentBoardItem<Item>[] {
  const ids = new Set(items.map((item) => getItemId(item)));
  const next = items.map((item) => ({
    item,
    present: true,
    initial: previous.find((entry) => getItemId(entry.item) === getItemId(item))?.initial ?? false,
  }));
  previous.forEach((entry, index) => {
    if (!ids.has(getItemId(entry.item)))
      next.splice(Math.min(index, next.length), 0, { ...entry, present: false });
  });
  return next;
}

export function BoardPresenceList<Item>({
  items,
  retainId,
  getItemId,
  children,
}: {
  items: readonly Item[];
  getItemId: (item: Item) => string;
  retainId?: string | null;
  children: (
    entry: PresentBoardItem<Item>,
    paintStyle: AnimatedStyle<ViewStyle>,
    onHeight: (height: number) => void,
  ) => ReactNode;
}) {
  const [state, setState] = useState(() => ({
    items,
    entries: items.map((item) => ({ item, present: true, initial: true })),
  }));
  if (state.items !== items) {
    setState({ items, entries: reconcileBoardPresence(state.entries, items, getItemId) });
  }
  return state.entries.map((entry) => (
    <BoardPresence
      key={getItemId(entry.item)}
      present={entry.present}
      initial={entry.initial}
      retain={getItemId(entry.item) === retainId}
      onExit={() =>
        setState((current) => ({
          ...current,
          entries: current.entries.filter(
            (item) => item.present || getItemId(item.item) !== getItemId(entry.item),
          ),
        }))
      }
    >
      {(paintStyle, onHeight) => children(entry, paintStyle, onHeight)}
    </BoardPresence>
  ));
}

/** A shared-value timeline avoids web layout-animation clones and frozen positions. */
function BoardPresence({
  present,
  initial,
  retain,
  onExit,
  children,
}: {
  present: boolean;
  initial: boolean;
  retain: boolean;
  onExit: () => void;
  children: (paintStyle: AnimatedStyle<ViewStyle>, onHeight: (height: number) => void) => ReactNode;
}) {
  const reduced = usePrefersReducedMotion();
  const progress = useSharedValue(initial || reduced ? 1 : 0);
  const height = useSharedValue(0);
  const exit = useRef(onExit);
  exit.current = onExit;
  useEffect(() => {
    progress.value = reduced
      ? Number(present)
      : withTiming(Number(present), {
          duration: DURATION,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        });
    return () => cancelAnimation(progress);
  }, [present, reduced, progress]);
  useEffect(() => {
    if (present || retain) return;
    const timer = setTimeout(() => exit.current(), reduced ? 0 : DURATION);
    return () => clearTimeout(timer);
  }, [present, reduced, retain]);
  const slotStyle = useAnimatedStyle(
    () => {
      const p = Math.min(1, Math.max(0, progress.value));
      return {
        height: height.value > 0 ? (height.value + 6) * p : UNSET,
        paddingBottom: 6 * p,
      };
    },
    IS_WEB ? [height, progress] : undefined,
  );
  // The card holds material controls, so on the web it only scales: its fade
  // and un-blur run through the slot's presence, never an opacity or filter
  // above the material. Native fades and blurs the card itself.
  const paintStyle = useAnimatedStyle<ViewStyle>(
    () => {
      const p = Math.min(1, Math.max(0, progress.value));
      const blur = 6 * (1 - p);
      return {
        ...(WEB ? null : { opacity: p, filter: [{ blur }] }),
        transform: [{ scale: 0.7 + 0.3 * p }],
      } satisfies ViewStyle;
    },
    IS_WEB ? [progress] : undefined,
  );
  const entered = useEnteredPresence(true);
  const presence = present && (initial || reduced || entered) ? 1 : 0;
  const presenceMs = reduced ? 0 : DURATION;
  const slot = useRef(null);
  useSurfacePresenceContent(slot, {
    presence,
    duration: presenceMs,
    easing: PRESENCE_EASING,
    blur: 6,
  });
  return (
    <AnimatedView
      ref={slot}
      layout={reduced ? undefined : LinearTransition.duration(260)}
      style={[SLOT, slotStyle, WEB ? surfacePresenceStyle(presence, presenceMs) : null]}
      pointerEvents={present || retain ? 'auto' : 'none'}
      aria-hidden={!present}
      accessibilityElementsHidden={!present}
      importantForAccessibility={present ? 'auto' : 'no-hide-descendants'}
      {...(WEB && !present && !retain ? { inert: true } : {})}
    >
      {children(paintStyle, (value) => {
        height.value = value;
      })}
    </AnimatedView>
  );
}
