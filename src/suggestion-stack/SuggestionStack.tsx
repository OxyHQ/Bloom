import {
  memo,
  useCallback,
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
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { Button } from '../button';
import { Card } from '../card';
import { useAccessibilityFocus } from '../hooks/use-accessibility-focus';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { RiArrowRightSLine } from '../icons/remix/RiArrowRightSLine';
import { useScreenContext } from '../screen/context';
import { ScreenScrollView } from '../screen/ScreenScrollView';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { stackMotion, unfoldAt } from './motion';
import type { SuggestionStackItem, SuggestionStackProps } from './types';

const GAP = 6;
const HEADING_GAP = 16;
const PLATE_OFFSET = 6;
const MIN_COVER = 60;
const VISIBLE_PLATES = 3;

function layoutHeight(event: LayoutChangeEvent) {
  return Math.ceil(event.nativeEvent.layout.height);
}

function Ornament({ icon }: { icon: SuggestionStackItem['icon'] }) {
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {typeof icon === 'string' ? <Text variant="title-3-regular">{icon}</Text> : icon}
    </View>
  );
}

interface ItemProps {
  item: SuggestionStackItem;
  open: boolean;
  onSelect: (id: string) => void;
  firstAction?: RefObject<ComponentRef<typeof View> | null>;
}

const CardContent = memo(function CardContent({ item, open, onSelect, firstAction }: ItemProps) {
  const theme = useTheme();
  return (
    <View
      style={styles.detail}
      pointerEvents={open ? 'auto' : 'none'}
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
    </View>
  );
});

function Cover({
  item,
  open,
  canExpand,
  onCover,
  onLayout,
}: {
  item: SuggestionStackItem;
  open: boolean;
  canExpand: boolean;
  onCover: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessible
      onLayout={onLayout}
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
  );
}

interface PlateProps extends ItemProps {
  index: number;
  height: number;
  cover: number;
  offset: number;
  progress: SharedValue<number>;
  onHeight: (id: string, height: number) => void;
  onCoverHeight: (event: LayoutChangeEvent) => void;
  onCover: () => void;
  canExpand: boolean;
  testID?: string;
}

/**
 * Only the three visible plates animate independently. Their full-sized text is laid out once.
 * A top-origin scale crops the card, and its inverse preserves glyph shapes inside the crop.
 */
const Plate = memo(function Plate({
  item,
  index,
  height,
  cover,
  offset,
  progress,
  open,
  onSelect,
  firstAction,
  onHeight,
  onCoverHeight,
  onCover,
  canExpand,
  testID,
}: PlateProps) {
  const place = useAnimatedStyle(() => {
    const t = progress.value;
    return {
      transform:
        t === 1
          ? []
          : [
              { translateY: (index * PLATE_OFFSET - offset) * (1 - t) },
              { scaleX: 1 - index * 0.035 * (1 - t) },
            ],
    };
  }, [index, offset]);
  const paper = useAnimatedStyle(() => {
    const scale = cover / height + (1 - cover / height) * progress.value;
    return { transform: progress.value === 1 ? [] : [{ scaleY: scale }] };
  }, [cover, height]);
  const content = useAnimatedStyle(() => {
    const t = progress.value;
    const scale = cover / height + (1 - cover / height) * t;
    return {
      opacity: Math.max(0, (t - 0.3) / 0.7),
      transform: t === 1 ? [] : [{ scaleY: 1 / scale }],
    };
  }, [cover, height]);
  const summary = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - progress.value / 0.55) }));
  const measure = useCallback(
    (event: LayoutChangeEvent) => onHeight(item.id, layoutHeight(event)),
    [item.id, onHeight],
  );
  return (
    <Animated.View
      testID={testID}
      style={[{ zIndex: VISIBLE_PLATES - index }, place]}
      pointerEvents={open || index === 0 ? 'auto' : 'none'}
      accessibilityElementsHidden={!open && index !== 0}
      importantForAccessibility={!open && index !== 0 ? 'no-hide-descendants' : 'auto'}
    >
      <Animated.View style={[styles.topOrigin, paper]}>
        <Card
          appearance="solid"
          radius="radius-20"
          elevation="none"
          border="hairline"
          style={styles.card}
          onLayout={measure}
        >
          <Animated.View style={[styles.topOrigin, content]}>
            <CardContent item={item} onSelect={onSelect} open={open} firstAction={firstAction} />
          </Animated.View>
        </Card>
      </Animated.View>
      {index === 0 && !open ? (
        <Animated.View style={[styles.coverPosition, summary]}>
          <Cover
            item={item}
            open={open}
            canExpand={canExpand}
            onCover={onCover}
            onLayout={onCoverHeight}
          />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
});

/** A scrollable deck. Its initial gesture unfolds the cover before moving the list up. */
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
  const screen = useScreenContext();
  const clearance = Math.max(0, topInset ?? screen?.overlayHeaderHeight ?? 0) + 16;
  const ref = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const scroll = useSharedValue(0);
  const [viewport, setViewport] = useState(0);
  const [heading, setHeading] = useState(70);
  const [cover, setCover] = useState(MIN_COVER);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [focusAction, setFocusAction] = useState(false);
  const requested = useRef(false);
  const deckUnfolded = useRef(false);
  const firstAction = useAccessibilityFocus<ComponentRef<typeof View>>(focusAction);
  const record = useCallback((id: string, h: number) => {
    if (h > 0) setHeights((previous) => (previous[id] === h ? previous : { ...previous, [id]: h }));
  }, []);
  const measureCover = useCallback((event: LayoutChangeEvent) => {
    const h = layoutHeight(event);
    if (h > 0) setCover(h);
  }, []);
  const top = Math.max(
    16,
    Math.min(
      Math.round(viewport * 0.39),
      viewport - heading - HEADING_GAP - cover - 2 * PLATE_OFFSET,
    ),
  );
  const { unfold, offset, stop } = stackMotion(
    viewport,
    top + heading + HEADING_GAP,
    clearance,
    reduced,
  );
  const openingStops = useMemo(() => [0, stop], [stop]);
  const progress = useDerivedValue(
    () => unfoldAt(scroll.value, unfold, reduced),
    [unfold, reduced],
  );
  const onScroll = useAnimatedScrollHandler(
    (event) => {
      scroll.value = Math.max(0, Math.min(stop, event.contentOffset.y));
    },
    [stop],
  );
  const changePhase = useCallback((phase: number) => {
    deckUnfolded.current = phase >= 2;
    setOpen(phase >= 2);
    if (phase === 0) {
      setBrowsing(false);
      setFocusAction(false);
      requested.current = false;
    } else if (phase === 3 && requested.current) {
      requested.current = false;
      setBrowsing(true);
      setFocusAction(true);
    }
  }, []);
  useAnimatedReaction(
    () => {
      if (scroll.value <= 1) return 0;
      if (scroll.value >= stop - 1) return 3;
      return progress.value >= 0.6 ? 2 : 1;
    },
    (phase, last) => {
      if (phase !== last) runOnJS(changePhase)(phase);
    },
    [stop],
  );
  const beginGesture = useCallback(() => {
    if (deckUnfolded.current) setBrowsing(true);
  }, []);
  const first = items[0]?.id;
  const activate = useCallback(() => {
    if (items.length === 1 && first != null) {
      onSelect(first);
      return;
    }
    requested.current = true;
    ref.current?.scrollTo({ y: stop, animated: !reduced });
  }, [items.length, first, onSelect, stop, reduced]);
  const compensate = useAnimatedStyle(() => {
    const t = progress.value;
    return { transform: t === 1 ? [] : [{ translateY: -(1 - t) * offset }] };
  }, [offset]);
  // The heading travels behind overlay controls once the cards are open.
  // Finish its fade before the controls and the text occupy the same pixels.
  const headingVisibility = useAnimatedStyle(() => {
    const y = top + offset * progress.value - scroll.value;
    return { opacity: Math.max(0, Math.min(1, (y - (clearance - 16)) / 24)) };
  }, [top, offset, clearance]);
  let leadingHeight = 0;
  const plates = items.slice(0, VISIBLE_PLATES).map((item, index) => {
    const height = heights[item.id] ?? Math.max(156, cover);
    const plateOffset = leadingHeight;
    leadingHeight += height + GAP;
    return (
      <Plate
        key={item.id}
        item={item}
        index={index}
        open={open}
        onSelect={onSelect}
        height={height}
        cover={cover}
        offset={plateOffset}
        progress={progress}
        onHeight={record}
        onCoverHeight={measureCover}
        firstAction={index === 0 ? firstAction : undefined}
        onCover={activate}
        canExpand={items.length > 1}
        testID={testID && `${testID}-card-${item.id}`}
      />
    );
  });
  const rest = useAnimatedStyle(() => {
    const t = progress.value;
    return {
      opacity: Math.max(0, (t - 0.55) / 0.45),
      transform: t === 1 ? [] : [{ translateY: -(leadingHeight - 2 * PLATE_OFFSET) * (1 - t) }],
    };
  }, [leadingHeight]);
  // On native a Screen provides the frame and chrome while its scrolling child
  // registers the single physical viewport. An isolated showcase has no frame to bind.
  const Scroller = screen ? ScreenScrollView : Animated.ScrollView;
  return (
    <Scroller
      ref={ref}
      testID={testID}
      onLayout={(e) => setViewport(layoutHeight(e))}
      style={[styles.viewport, style]}
      keyboardShouldPersistTaps="handled"
      onTouchStart={beginGesture}
      snapToOffsets={browsing ? undefined : openingStops}
      scrollEventThrottle={16}
      {...(screen ? { handler: onScroll } : { onScroll })}
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      scrollEnabled={items.length > 0}
      contentContainerStyle={[
        styles.content,
        viewport > 0 && items.length > 1 && !browsing
          ? { height: viewport + stop, overflow: 'hidden' }
          : undefined,
      ]}
    >
      <View
        style={[
          styles.column,
          { paddingTop: top + offset, minHeight: items.length ? viewport + stop : viewport },
        ]}
      >
        <Animated.View style={compensate}>
          <Animated.View
            style={[styles.heading, headingVisibility]}
            onLayout={(e) => setHeading(layoutHeight(e))}
          >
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
          </Animated.View>
          <View style={styles.cards}>
            {plates}
            {items.length > VISIBLE_PLATES ? (
              <Animated.View
                style={[styles.cards, rest]}
                pointerEvents={open ? 'auto' : 'none'}
                accessibilityElementsHidden={!open}
                importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
              >
                {items.slice(VISIBLE_PLATES).map((item) => (
                  <Card
                    key={item.id}
                    testID={testID && `${testID}-card-${item.id}`}
                    appearance="solid"
                    radius="radius-20"
                    elevation="none"
                    border="hairline"
                    style={styles.card}
                  >
                    <CardContent item={item} open={open} onSelect={onSelect} />
                  </Card>
                ))}
              </Animated.View>
            ) : null}
          </View>
        </Animated.View>
      </View>
    </Scroller>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, minHeight: 0 },
  content: { alignItems: 'center' },
  column: { width: '100%', maxWidth: 620, paddingHorizontal: 16, paddingBottom: 20 },
  heading: { alignItems: 'center', marginBottom: HEADING_GAP, gap: 4 },
  cards: { gap: GAP },
  topOrigin: { transformOrigin: 'center top' },
  card: { padding: 0, overflow: 'hidden' },
  detail: { padding: 16, alignItems: 'flex-start', gap: 6 },
  greeting: { fontSize: 22, lineHeight: 26, textAlign: 'center' },
  title: { marginTop: 2 },
  action: { alignSelf: 'flex-start', marginTop: 4 },
  coverPosition: { position: 'absolute', top: 0, left: 0, right: 0 },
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
