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
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { Button } from '../button';
import { Surface } from '../surface';
import {
  useAccessibilityFocus,
  useRestoreAccessibilityFocus,
} from '../hooks/use-accessibility-focus';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { useScreenContext } from '../screen/context';
import { ScreenScrollView } from '../screen/ScreenScrollView';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { keyboardDeckOffset, restingTop, stackMotion, unfoldAt } from './motion';
import type { SuggestionStackItem, SuggestionStackProps } from './types';

const GAP = 16;
const HEADING_GAP = 24;
const PLATE_OFFSET = 6;
const MIN_COVER = 72;
const RADIUS = 24;
const ESTIMATED_CARD_HEIGHT = 296;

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
      {typeof icon === 'string' ? (
        <Text variant="caption-1-regular" allowFontScaling={false} style={styles.icon}>
          {icon}
        </Text>
      ) : (
        icon
      )}
    </View>
  );
}

interface ItemProps {
  renderSummary?: SuggestionStackProps['renderSummary'];
  renderDetail?: SuggestionStackProps['renderDetail'];
  item: SuggestionStackItem;
  open: boolean;
  onSelect: (id: string) => void;
  focusOnReveal?: boolean;
  firstAction?: RefObject<ComponentRef<typeof View> | null>;
}

const CardContent = memo(function CardContent({
  item,
  open,
  onSelect,
  firstAction,
  focusOnReveal = false,
  renderDetail,
}: ItemProps) {
  const select = useCallback(() => onSelect(item.id), [item.id, onSelect]);
  const compiled = renderDetail?.(item, select, { hidden: !open, focusOnReveal });
  if (compiled != null) {
    return (
      <View
        collapsable={false}
        style={styles.detail}
        pointerEvents={open ? 'auto' : 'none'}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      >
        {compiled}
      </View>
    );
  }
  return (
    <View
      style={styles.detail}
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
    >
      <View style={styles.detailHeader}>
        <Text
          variant="title-3-semibold"
          accessibilityRole="header"
          style={[styles.copy, styles.title]}
        >
          {item.title}
        </Text>
        <Ornament icon={item.icon} />
      </View>
      <Text variant="title-3-regular" style={styles.copy}>
        {item.body}
      </Text>
      <Button
        ref={firstAction}
        appearance="outline"
        tone="neutral"
        size="lg"
        onPress={() => onSelect(item.id)}
        accessibilityLabel={item.actionLabel}
        tabIndex={open ? 0 : -1}
        textStyle={styles.actionLabel}
        style={styles.action}
      >
        {item.actionLabel}
      </Button>
    </View>
  );
});

/** The front summary opens with a tap. The other summaries belong to their own cards. */
function Summary({ item, renderSummary }: Pick<ItemProps, 'item' | 'renderSummary'>) {
  const theme = useTheme();
  const compiled = renderSummary?.(item);
  if (compiled != null) return <View style={styles.cover}>{compiled}</View>;
  return (
    <View style={styles.cover}>
      <Ornament icon={item.icon} />
      <View style={styles.coverText}>
        <Text variant="title-3-semibold" numberOfLines={1}>
          {item.title}
        </Text>
        <Text
          variant="title-3-regular"
          numberOfLines={1}
          style={{ color: theme.colors.textSecondary }}
        >
          {item.body}
        </Text>
      </View>
    </View>
  );
}

interface PlateProps extends ItemProps {
  index: number;
  zIndex: number;
  height: number;
  cover: number;
  offset: number;
  progress: SharedValue<number>;
  onHeight: (id: string, height: number) => void;
  onCoverHeight: (event: LayoutChangeEvent) => void;
  onCover: () => void;
  canExpand: boolean;
  coverRef?: RefObject<ComponentRef<typeof View> | null>;
  testID?: string;
}

/**
 * Two fixed rounded bounds intersect to reveal the material at its actual corner radius.
 * Counter-translation keeps the content registered to the top. Neither glyphs nor corners scale.
 */
const Plate = memo(function Plate({
  item,
  index,
  zIndex,
  height,
  cover,
  offset,
  progress,
  open,
  onSelect,
  firstAction,
  focusOnReveal = false,
  renderDetail,
  renderSummary,
  onHeight,
  onCoverHeight,
  onCover,
  canExpand,
  coverRef,
  testID,
}: PlateProps) {
  const depth = Math.min(index, 2);
  const place = useAnimatedStyle(() => {
    const t = progress.value;
    return {
      opacity: index > 2 && t === 0 ? 0 : 1,
      transform:
        t === 1
          ? []
          : [
              { translateY: (restingTop(index, PLATE_OFFSET) - offset) * (1 - t) },
              { scaleX: 1 - depth * 0.035 * (1 - t) },
            ],
    };
  }, [depth, index, offset, progress]);
  const clip = useAnimatedStyle(
    () => ({
      transform:
        progress.value === 1 ? [] : [{ translateY: -(height - cover) * (1 - progress.value) }],
    }),
    [cover, height, progress],
  );
  const content = useAnimatedStyle(
    () => ({
      opacity: Math.max(0, Math.min(1, (progress.value - 0.42) / 0.53)),
      transform:
        progress.value === 1 ? [] : [{ translateY: (height - cover) * (1 - progress.value) }],
    }),
    [cover, height, progress],
  );
  const summary = useAnimatedStyle(
    () => ({ opacity: Math.max(0, Math.min(1, (0.5 - progress.value) / 0.46)) }),
    [progress],
  );
  const measure = useCallback(
    (event: LayoutChangeEvent) => onHeight(item.id, layoutHeight(event)),
    [item.id, onHeight],
  );
  return (
    <Animated.View
      testID={testID}
      style={[styles.cardClip, { zIndex }, place]}
      pointerEvents={open || index === 0 ? 'auto' : 'none'}
      accessibilityElementsHidden={!open && index !== 0}
      importantForAccessibility={!open && index !== 0 ? 'no-hide-descendants' : 'auto'}
    >
      <Animated.View style={clip}>
        <Surface radius={RADIUS} style={styles.cardClip} onLayout={measure}>
          <Animated.View style={content}>
            <CardContent
              item={item}
              onSelect={onSelect}
              open={open}
              firstAction={firstAction}
              focusOnReveal={focusOnReveal}
              renderDetail={renderDetail}
            />
          </Animated.View>
        </Surface>
      </Animated.View>
      {!open ? (
        <Animated.View
          style={[styles.coverPosition, summary]}
          pointerEvents={index === 0 ? 'auto' : 'none'}
        >
          {index === 0 ? (
            <Pressable
              ref={coverRef}
              accessible
              focusable
              onLayout={onCoverHeight}
              onPress={onCover}
              accessibilityRole="button"
              accessibilityLabel={[item.title, item.body].filter(Boolean).join('. ')}
              accessibilityState={canExpand ? { expanded: false } : undefined}
            >
              <Summary item={item} renderSummary={renderSummary} />
            </Pressable>
          ) : (
            <Summary item={item} renderSummary={renderSummary} />
          )}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
});

/** A scrollable deck. Its initial gesture unfolds the cover before moving the list up. */
export function SuggestionStack({
  greeting,
  subtitle,
  renderHeading,
  renderSummary,
  renderDetail,
  items,
  onSelect,
  onReadingChange,
  style,
  topInset,
  testID,
}: SuggestionStackProps) {
  const theme = useTheme();
  const reduced = usePrefersReducedMotion();
  const screen = useScreenContext();
  const clearance = Math.max(0, topInset ?? screen?.overlayTopToolbarHeight ?? 0) + 16;
  const ref = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const scroll = useSharedValue(0);
  const reading = useSharedValue(false);
  const readingListener = useRef(onReadingChange);
  useEffect(() => {
    readingListener.current = onReadingChange;
  }, [onReadingChange]);
  useEffect(
    () => () => {
      readingListener.current?.(false);
      readingListener.current = undefined;
    },
    [],
  );
  const notifyReading = useCallback((value: boolean) => readingListener.current?.(value), []);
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
  const coverRef = useRef<ComponentRef<typeof View>>(null);
  useRestoreAccessibilityFocus(focusAction, coverRef);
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
  const first = items[0]?.id;
  const coverTop = top + heading + HEADING_GAP;
  const { unfold, stop } = stackMotion(
    coverTop,
    clearance,
    heights[first ?? ''] ?? ESTIMATED_CARD_HEIGHT,
    cover,
  );
  const openingStops = useMemo(() => [0, stop], [stop]);
  const progress = useDerivedValue(
    () => unfoldAt(scroll.value, unfold, reduced),
    [unfold, reduced, scroll],
  );
  const keyboard = screen?.keyboardMotion;
  const footerHeight = screen?.keyboardBottomToolbarHeight ?? 0;
  const restInset = screen?.keyboardChatOffset ?? 0;
  const deckHeight = heading + (items.length ? HEADING_GAP + cover + 2 * PLATE_OFFSET : 0);
  const welcomePosition = useAnimatedStyle(
    () => ({
      transform: [
        {
          translateY: keyboard
            ? keyboardDeckOffset(
                top,
                viewport,
                clearance,
                footerHeight,
                deckHeight,
                restInset,
                -keyboard.height.value,
                keyboard.progress.value,
                progress.value,
              )
            : 0,
        },
      ],
    }),
    [
      keyboard,
      keyboard?.height,
      keyboard?.progress,
      top,
      viewport,
      clearance,
      footerHeight,
      deckHeight,
      restInset,
      progress,
    ],
  );
  const trackReading = onReadingChange !== undefined && items.length > 0;
  const onScroll = useAnimatedScrollHandler(
    (event) => {
      const offset = Math.max(0, event.contentOffset.y);
      scroll.value = Math.min(stop, offset);
      const pastFirstCard = offset > coverTop;
      if (trackReading && pastFirstCard !== reading.value) {
        reading.value = pastFirstCard;
        runOnJS(notifyReading)(pastFirstCard);
      }
    },
    [coverTop, notifyReading, reading, scroll, stop, trackReading],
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
      return progress.value >= 0.92 ? 2 : 1;
    },
    (phase, last) => {
      if (phase !== last) runOnJS(changePhase)(phase);
    },
    [changePhase, progress, scroll, stop],
  );
  const beginGesture = useCallback(() => {
    if (deckUnfolded.current) setBrowsing(true);
  }, []);
  const activate = useCallback(() => {
    if (items.length === 1 && first != null) {
      onSelect(first);
      return;
    }
    requested.current = true;
    ref.current?.scrollTo({ y: stop, animated: !reduced });
  }, [items.length, first, onSelect, stop, reduced]);
  // The heading and each card follow the same platform scroll position from the first point.
  const headingVisibility = useAnimatedStyle(
    () => ({
      opacity: Math.max(0, Math.min(1, (top - scroll.value - (clearance - 16)) / 24)),
    }),
    [top, clearance, scroll],
  );
  // Bound independently animated surfaces by the number of compact rows the viewport can reveal.
  const animatedCount = Math.min(items.length, Math.max(3, Math.ceil(viewport / cover) + 1));
  let leadingHeight = 0;
  const plates = items.slice(0, animatedCount).map((item, index) => {
    const height = heights[item.id] ?? Math.max(ESTIMATED_CARD_HEIGHT, cover);
    const plateOffset = leadingHeight;
    leadingHeight += height + GAP;
    return (
      <Plate
        key={item.id}
        item={item}
        index={index}
        zIndex={animatedCount - index}
        open={open}
        onSelect={onSelect}
        height={height}
        cover={cover}
        offset={plateOffset}
        progress={progress}
        onHeight={record}
        onCoverHeight={measureCover}
        renderSummary={renderSummary}
        renderDetail={renderDetail}
        firstAction={index === 0 ? firstAction : undefined}
        coverRef={index === 0 ? coverRef : undefined}
        focusOnReveal={index === 0 && focusAction}
        onCover={activate}
        canExpand={items.length > 1}
        testID={testID && `${testID}-card-${item.id}`}
      />
    );
  });
  const rest = useAnimatedStyle(() => {
    const t = progress.value;
    return {
      opacity: t,
      transform: t === 1 ? [] : [{ translateY: -(leadingHeight - 2 * PLATE_OFFSET) * (1 - t) }],
    };
  }, [leadingHeight, progress]);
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
          { paddingTop: top, minHeight: items.length ? viewport + stop : viewport },
        ]}
      >
        <Animated.View style={welcomePosition}>
          <Animated.View
            style={[styles.heading, headingVisibility]}
            onLayout={(e) => setHeading(layoutHeight(e))}
          >
            {renderHeading?.() ?? (
              <>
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
              </>
            )}
          </Animated.View>
          <View style={styles.cards}>
            {plates}
            {items.length > animatedCount ? (
              <Animated.View
                style={[styles.cards, rest]}
                pointerEvents={open ? 'auto' : 'none'}
                accessibilityElementsHidden={!open}
                importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
              >
                {items.slice(animatedCount).map((item) => (
                  <Surface
                    key={item.id}
                    testID={testID && `${testID}-card-${item.id}`}
                    radius={RADIUS}
                    style={styles.cardClip}
                  >
                    <CardContent
                      item={item}
                      open={open}
                      onSelect={onSelect}
                      renderDetail={renderDetail}
                    />
                  </Surface>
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
  cardClip: { borderRadius: RADIUS, overflow: 'hidden' },
  detail: { padding: 20, gap: 16 },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { fontSize: 20, lineHeight: 30 },
  icon: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  greeting: { fontSize: 22, lineHeight: 26, textAlign: 'center' },
  title: { flex: 1, minWidth: 0 },
  action: { alignSelf: 'stretch', minHeight: 48 },
  actionLabel: { fontSize: 18, lineHeight: 24 },
  coverPosition: { position: 'absolute', top: 0, left: 0, right: 0 },
  cover: {
    minHeight: MIN_COVER,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  coverText: { flex: 1, minWidth: 0 },
});
