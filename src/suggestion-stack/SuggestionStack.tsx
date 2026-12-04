import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type RefObject,
} from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { Button } from '../button';
import { Card } from '../card';
import { useAccessibilityFocus } from '../hooks/use-accessibility-focus';
import { IS_WEB } from '../styles/platform';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { RiArrowRightSLine } from '../icons/remix/RiArrowRightSLine';
import { useScreenContext } from '../screen/context';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import type { SuggestionStackItem, SuggestionStackProps } from './types';

const GAP = 6;
const HEADING_GAP = 16;
const PLATE_OFFSET = 6;
const MIN_COVER = 60;

interface StackCardProps {
  item: SuggestionStackItem;
  index: number;
  zIndex: number;
  offset: number;
  height: number;
  cover: number;
  travel: number;
  scroll: SharedValue<number>;
  reduced: boolean;
  open: boolean;
  canExpand: boolean;
  firstAction?: RefObject<ComponentRef<typeof View> | null>;
  onCover: () => void;
  onSelect: (id: string) => void;
  onMeasure: (id: string, height: number) => void;
  onMeasureCover: (height: number) => void;
  testID?: string;
}

function fraction(y: number, travel: number, reduced: boolean) {
  'worklet';
  const t = Math.max(0, Math.min(1, y / travel));
  return reduced ? (t >= 0.5 ? 1 : 0) : t;
}

function layoutHeight(event: LayoutChangeEvent) {
  return Math.ceil(event.nativeEvent.layout.height);
}

function Ornament({ icon }: { icon: SuggestionStackItem['icon'] }) {
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {typeof icon === 'string' ? <Text variant="title-3-regular">{icon}</Text> : icon}
    </View>
  );
}

const StackCard = memo(function StackCard({
  item,
  index,
  zIndex,
  offset,
  height,
  cover,
  travel,
  scroll,
  reduced,
  open,
  canExpand,
  firstAction,
  onCover,
  onSelect,
  onMeasure,
  onMeasureCover,
  testID,
}: StackCardProps) {
  const theme = useTheme();
  const depth = Math.min(index, 2);
  const outline = useAnimatedStyle(() => {
    const t = fraction(scroll.value, travel, reduced);
    return {
      height: cover + (height - cover) * t,
      opacity: index > 2 ? t : 1,
      transform: [
        { translateY: (depth * PLATE_OFFSET - offset) * (1 - t) },
        { scaleX: 1 - depth * 0.035 * (1 - t) },
      ],
    };
  }, [cover, height, index, depth, offset, travel, reduced]);
  const detail = useAnimatedStyle(() => {
    const t = fraction(scroll.value, travel, reduced);
    return { opacity: Math.max(0, (t - 0.3) / 0.7) };
  }, [travel, reduced]);
  const summary = useAnimatedStyle(
    () => ({
      opacity: index === 0 ? Math.max(0, 1 - fraction(scroll.value, travel, reduced) / 0.55) : 0,
    }),
    [index, travel, reduced],
  );
  const measure = useCallback(
    (e: LayoutChangeEvent) => onMeasure(item.id, layoutHeight(e)),
    [item.id, onMeasure],
  );
  const measureCover = useCallback(
    (e: LayoutChangeEvent) => onMeasureCover(layoutHeight(e)),
    [onMeasureCover],
  );
  return (
    <Animated.View
      testID={testID}
      pointerEvents={open || index === 0 ? 'auto' : 'none'}
      accessibilityElementsHidden={!open && index !== 0}
      importantForAccessibility={!open && index !== 0 ? 'no-hide-descendants' : 'auto'}
      aria-hidden={!open && index !== 0}
      style={[styles.cardPosition, { top: offset, zIndex }, outline]}
    >
      <Card
        appearance="solid"
        radius="radius-20"
        elevation="none"
        border="hairline"
        style={styles.card}
      >
        <Animated.View
          style={[styles.detail, detail]}
          onLayout={measure}
          pointerEvents={open ? 'auto' : 'none'}
          aria-hidden={!open}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        >
          <Ornament icon={item.icon} />
          <Text variant="headline-semibold" accessibilityRole="header" style={styles.title}>
            {item.title}
          </Text>
          <Text variant="body-regular" style={{ color: theme.colors.textSecondary }}>
            {item.body}
          </Text>
          <Button
            ref={firstAction}
            appearance="subtle"
            size="sm"
            trailingIcon={RiArrowRightSLine}
            onPress={() => onSelect(item.id)}
            accessibilityLabel={item.actionLabel}
            tabIndex={open ? 0 : -1}
            style={styles.action}
          >
            {item.actionLabel}
          </Button>
        </Animated.View>
        {index === 0 ? (
          <Animated.View
            style={[styles.coverPosition, summary]}
            pointerEvents={open ? 'none' : 'auto'}
            accessibilityElementsHidden={open}
            importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
            aria-hidden={open}
          >
            <Pressable
              accessible
              onLayout={measureCover}
              tabIndex={open ? -1 : 0}
              focusable={!open}
              style={styles.cover}
              onPress={onCover}
              accessibilityRole="button"
              accessibilityLabel={[item.title, item.body].filter(Boolean).join('. ')}
              accessibilityState={canExpand ? { expanded: false } : undefined}
            >
              <Ornament icon={item.icon} />
              <View style={styles.coverText}>
                <Text variant="body-semibold" numberOfLines={1}>
                  {item.title}
                </Text>
                <Text
                  variant="body-2-regular"
                  numberOfLines={1}
                  style={{ color: theme.colors.textSecondary }}
                >
                  {item.body}
                </Text>
              </View>
            </Pressable>
          </Animated.View>
        ) : null}
      </Card>
    </Animated.View>
  );
});

/** A scrollable deck. An upward scroll opens its cover and continues into the same list. */
export function SuggestionStack({
  greeting,
  subtitle,
  items,
  onSelect,
  style,
  topInset,
  testID,
}: SuggestionStackProps) {
  const theme = useTheme();
  const reduced = usePrefersReducedMotion();
  const ref = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const scroll = useSharedValue(0);
  const [open, setOpen] = useState(false);
  // While the cover unfolds the scroll range ends at the first readable card.
  // Momentum from that gesture cannot carry the user past it. A new gesture
  // extends the range to the remainder of the same list.
  const [browsing, setBrowsing] = useState(false);
  const atOpenStop = useRef(false);
  const pendingWheel = useRef<{ node: HTMLElement; from: number; distance: number } | null>(null);
  const screen = useScreenContext();
  const clearance = Math.max(0, topInset ?? screen?.overlayHeaderHeight ?? 0) + 16;
  const [focusAction, setFocusAction] = useState(false);
  const requested = useRef(false);
  const firstAction = useAccessibilityFocus<ComponentRef<typeof View>>(focusAction);
  const changePhase = useCallback((phase: number) => {
    atOpenStop.current = phase === 3;
    setOpen(phase >= 2);
    if (phase === 0) {
      setBrowsing(false);
      setFocusAction(false);
      requested.current = false;
    } else if (phase === 3 && requested.current) {
      // Programmatic opening has no pending fling; keyboard and assistive
      // navigation can continue directly to every action, including offscreen ones.
      requested.current = false;
      setBrowsing(true);
      setFocusAction(true);
    }
  }, []);
  const beginGesture = useCallback(() => {
    if (atOpenStop.current) setBrowsing(true);
  }, []);
  useEffect(() => {
    if (!IS_WEB) return;
    const node = ref.current?.getScrollableNode?.() as HTMLElement | undefined;
    if (!node?.addEventListener) return;
    let previousWheel = -Infinity;
    const wheel = (event: WheelEvent) => {
      const fresh = event.timeStamp - previousWheel > 200;
      previousWheel = event.timeStamp;
      if (!fresh || event.deltaY <= 0 || !atOpenStop.current) return;
      if (node.scrollTop >= node.scrollHeight - node.clientHeight - 1) {
        // The browser consumes this event against the old, capped extent before React
        // commits the full list. Keep the distance for a discrete mouse-wheel notch.
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientHeight : 1;
        pendingWheel.current = { node, from: node.scrollTop, distance: event.deltaY * unit };
      }
      beginGesture();
    };
    const key = (event: KeyboardEvent) => {
      if (!event.repeat && ['ArrowDown', 'PageDown', 'End', ' ', 'Tab'].includes(event.key))
        beginGesture();
    };
    node.addEventListener('wheel', wheel, { passive: true });
    node.addEventListener('keydown', key);
    return () => {
      node.removeEventListener('wheel', wheel);
      node.removeEventListener('keydown', key);
    };
  }, [beginGesture]);
  useEffect(() => {
    const wheel = pendingWheel.current;
    pendingWheel.current = null;
    if (!browsing || !wheel) return;
    const frame = requestAnimationFrame(() => {
      if (Math.abs(wheel.node.scrollTop - wheel.from) < 1) {
        wheel.node.scrollTop = wheel.from + wheel.distance;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [browsing]);
  useEffect(() => {
    if (focusAction && IS_WEB)
      (firstAction.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
  }, [focusAction, firstAction]);
  const [viewport, setViewport] = useState(0);
  const [heading, setHeading] = useState(70);
  const [cover, setCover] = useState(MIN_COVER);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const record = useCallback((id: string, h: number) => {
    if (h > 0) setHeights((last) => (last[id] === h ? last : { ...last, [id]: h }));
  }, []);
  const recordCover = useCallback((h: number) => {
    if (h > 0) setCover(h);
  }, []);
  // Keep the greeting in the reading area even when large text wraps or the keyboard opens.
  const top = Math.max(
    16,
    Math.min(
      Math.round(viewport * 0.39),
      viewport - heading - HEADING_GAP - cover - 2 * PLATE_OFFSET,
    ),
  );
  const travel = Math.max(1, top + heading + HEADING_GAP - clearance);
  const stops = useMemo(() => [0, travel], [travel]);
  const onScroll = useAnimatedScrollHandler((event) => {
    scroll.value = Math.max(0, event.contentOffset.y);
  });
  useAnimatedReaction(
    () => {
      if (scroll.value <= 1) return 0;
      if (scroll.value >= travel - 1) return 3;
      return fraction(scroll.value, travel, reduced) >= 0.6 ? 2 : 1;
    },
    (next, last) => {
      if (next !== last) runOnJS(changePhase)(next);
    },
    [travel, reduced],
  );
  const expand = useCallback(() => {
    requested.current = true;
    ref.current?.scrollTo({ y: travel, animated: !reduced });
  }, [travel, reduced]);
  const first = items[0]?.id;
  const activateCover = useCallback(() => {
    if (items.length === 1 && first != null) onSelect(first);
    else expand();
  }, [items.length, first, onSelect, expand]);
  let end = 0;
  const cards = items.map((item, index) => {
    const height = heights[item.id] ?? Math.max(156, cover);
    const offset = end;
    end += height + GAP;
    return (
      <StackCard
        key={item.id}
        item={item}
        index={index}
        zIndex={items.length - index}
        height={height}
        offset={offset}
        cover={cover}
        scroll={scroll}
        travel={travel}
        reduced={reduced}
        open={open}
        canExpand={items.length > 1}
        firstAction={index === 0 ? firstAction : undefined}
        onCover={activateCover}
        onSelect={onSelect}
        onMeasure={record}
        onMeasureCover={recordCover}
        testID={testID && `${testID}-card-${item.id}`}
      />
    );
  });
  return (
    <Animated.ScrollView
      ref={ref}
      testID={testID}
      onLayout={(e) => setViewport(layoutHeight(e))}
      style={[styles.viewport, style]}
      keyboardShouldPersistTaps="handled"
      onTouchStart={beginGesture}
      onScrollBeginDrag={IS_WEB ? undefined : beginGesture}
      snapToOffsets={IS_WEB || browsing ? undefined : stops}
      disableIntervalMomentum={!browsing}
      scrollEventThrottle={16}
      onScroll={onScroll}
      scrollEnabled={items.length > 0}
      contentContainerStyle={[
        styles.content,
        viewport > 0 && items.length > 1 && !browsing
          ? { height: viewport + travel, overflow: 'hidden' }
          : undefined,
      ]}
    >
      <View
        style={[
          styles.column,
          { paddingTop: top, minHeight: items.length ? viewport + travel : viewport },
        ]}
      >
        <View style={styles.heading} onLayout={(e) => setHeading(layoutHeight(e))}>
          <Text variant="title-2-regular" accessibilityRole="header" style={styles.greeting}>
            {greeting}
          </Text>
          {subtitle ? (
            <Text
              variant="title-2-regular"
              style={[styles.greeting, { color: theme.colors.textSecondary }]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        <View style={{ height: Math.max(0, end - GAP) }}>{cards}</View>
      </View>
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, minHeight: 0 },
  content: { alignItems: 'center' },
  column: { width: '100%', maxWidth: 620, paddingHorizontal: 16, paddingBottom: 20 },
  heading: { alignItems: 'center', marginBottom: HEADING_GAP, gap: 4 },
  cardPosition: { position: 'absolute', left: 0, right: 0 },
  card: { flex: 1, padding: 0, overflow: 'hidden' },
  detail: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    padding: 16,
    alignItems: 'flex-start',
    gap: 6,
  },
  greeting: { fontSize: 22, lineHeight: 26, textAlign: 'center' },
  title: { marginTop: 2 },
  action: { alignSelf: 'flex-start', marginTop: 4 },
  coverPosition: { position: 'absolute', left: 0, right: 0, top: 0 },
  cover: {
    minHeight: MIN_COVER,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  coverText: { flex: 1, minWidth: 0 },
});
