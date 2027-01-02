import { IS_WEB } from '../styles/platform';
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
  scrollTo,
  useAnimatedRef,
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
import { coveredTop, deckPhase, detailAt, restingTop, stackMotion, unfoldAt } from './motion';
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
  actionDisabled: boolean;
  onSelect: (id: string) => void;
  focusOnReveal?: boolean;
  firstAction?: RefObject<ComponentRef<typeof View> | null>;
}

const CardContent = memo(function CardContent({
  item,
  open,
  actionDisabled,
  onSelect,
  firstAction,
  focusOnReveal = false,
  renderDetail,
}: ItemProps) {
  const select = useCallback(() => {
    if (open && !actionDisabled) onSelect(item.id);
  }, [open, actionDisabled, item.id, onSelect]);
  return (
    <View
      collapsable={false}
      style={styles.detail}
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
    >
      {renderDetail?.(item, select, { hidden: !open, focusOnReveal, actionDisabled }) ?? (
        <>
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
            onPress={select}
            disabled={actionDisabled}
            accessibilityLabel={item.actionLabel}
            tabIndex={open ? 0 : -1}
            textStyle={styles.actionLabel}
            style={styles.action}
          >
            {item.actionLabel}
          </Button>
        </>
      )}
    </View>
  );
});

/** Only the front card has an exposed cover. */
function Summary({
  item,
  renderSummary,
  compact,
}: Pick<ItemProps, 'item' | 'renderSummary'> & { compact: boolean }) {
  const theme = useTheme();
  const summary = renderSummary?.(item);
  const cover = [styles.cover, compact && styles.compactCover];
  if (summary != null) return <View style={cover}>{summary}</View>;
  return (
    <View style={cover}>
      <Ornament icon={item.icon} />
      <View style={styles.coverText}>
        <Text variant="title-3-semibold" numberOfLines={1} style={compact && styles.compactLabel}>
          {item.title}
        </Text>
        <Text
          variant="title-3-regular"
          numberOfLines={1}
          style={[{ color: theme.colors.textSecondary }, compact && styles.compactLabel]}
        >
          {item.body}
        </Text>
      </View>
    </View>
  );
}

interface PlateProps extends ItemProps {
  compact: boolean;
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
  compact,
  item,
  index,
  zIndex,
  height,
  cover,
  offset,
  progress,
  open,
  actionDisabled,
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
  const place = useAnimatedStyle(
    () => {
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
    },
    IS_WEB ? [depth, index, offset, progress] : undefined,
  );
  const mask = useAnimatedStyle(
    () => ({
      transform: [{ translateY: coveredTop(index, progress.value, cover, GAP, PLATE_OFFSET) }],
    }),
    IS_WEB ? [cover, index, progress] : undefined,
  );
  const clip = useAnimatedStyle(
    () => {
      const t = progress.value;
      return {
        transform:
          t === 1
            ? []
            : [
                {
                  translateY:
                    -(height - cover) * (1 - t) - coveredTop(index, t, cover, GAP, PLATE_OFFSET),
                },
              ],
      };
    },
    IS_WEB ? [cover, height, index, progress] : undefined,
  );
  const content = useAnimatedStyle(
    () => ({
      opacity: detailAt(progress.value),
      transform:
        progress.value === 1 ? [] : [{ translateY: (height - cover) * (1 - progress.value) }],
    }),
    IS_WEB ? [cover, height, progress] : undefined,
  );
  const summary = useAnimatedStyle(
    () => ({ opacity: 1 - detailAt(progress.value) }),
    IS_WEB ? [progress] : undefined,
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
      <Animated.View style={[styles.mask, mask]}>
        <Animated.View style={clip}>
          <Surface radius={RADIUS} style={styles.cardClip} onLayout={measure}>
            <Animated.View style={content}>
              <CardContent
                item={item}
                onSelect={onSelect}
                open={open}
                actionDisabled={actionDisabled}
                firstAction={firstAction}
                focusOnReveal={focusOnReveal}
                renderDetail={renderDetail}
              />
            </Animated.View>
          </Surface>
        </Animated.View>
      </Animated.View>
      {!open && index === 0 ? (
        <Animated.View style={[styles.coverPosition, summary]}>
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
            <Summary item={item} renderSummary={renderSummary} compact={compact} />
          </Pressable>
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
  actionDisabled = false,
  embedded = false,
  footer,
  onReadingChange,
  style,
  topInset,
  testID,
}: SuggestionStackProps) {
  const theme = useTheme();
  const reduced = usePrefersReducedMotion();
  const parent = useScreenContext();
  const screen = embedded ? null : parent;
  // ScreenScrollView adds the frame insets to its physical scroll content.
  const header = screen?.topInsetHandled === false ? screen.topInset : 0;
  const bottom = screen?.bottomInsetHandled === false ? screen.bottomInset : 0;
  const clearance = Math.max(0, topInset ?? screen?.overlayHeaderHeight ?? header) + 16;
  const canExpand = items.length > 1 || footer != null || actionDisabled;
  const ref = useAnimatedRef<ComponentRef<typeof Animated.ScrollView>>();
  const scroll = useSharedValue(0);
  const folding = useSharedValue(false);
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
  const [restoreFocus, setRestoreFocus] = useState(true);
  const requested = useRef(false);
  const deckUnfolded = useRef(false);
  const firstAction = useAccessibilityFocus<ComponentRef<typeof View>>(focusAction);
  const coverRef = useRef<ComponentRef<typeof View>>(null);
  useRestoreAccessibilityFocus(focusAction, coverRef, restoreFocus);
  const record = useCallback((id: string, h: number) => {
    if (h > 0) setHeights((previous) => (previous[id] === h ? previous : { ...previous, [id]: h }));
  }, []);
  const measureCover = useCallback((event: LayoutChangeEvent) => {
    const h = layoutHeight(event);
    if (h > 0) setCover(h);
  }, []);
  const overlay = screen?.headerOverlays ? clearance - 16 : 0;
  const visibleHeight = Math.max(0, viewport - header - bottom - overlay);
  const room = visibleHeight - heading - cover - 2 * PLATE_OFFSET;
  const compact = visibleHeight > 0 && visibleHeight < 218;
  const gap = compact ? 8 : HEADING_GAP;
  const top =
    overlay + Math.max(6, Math.min(Math.round(visibleHeight * 0.39), Math.round((room - gap) / 2)));
  const first = items[0]?.id;
  const coverTop = header + top + heading + gap;
  const { unfold, stop } = stackMotion(
    coverTop,
    clearance,
    heights[first ?? ''] ?? ESTIMATED_CARD_HEIGHT,
    cover,
  );
  const openingStops = useMemo(() => [0, stop], [stop]);
  const progress = useDerivedValue(
    () => unfoldAt(scroll.value, unfold, reduced),
    IS_WEB ? [unfold, reduced, scroll] : undefined,
  );
  const trackReading = onReadingChange !== undefined && items.length > 0;
  const onScroll = useAnimatedScrollHandler(
    (event) => {
      const offset = Math.max(0, event.contentOffset.y);
      scroll.value = offset;
      if (offset <= 1) folding.value = false;
      const pastFirstCard = offset > coverTop;
      if (trackReading && pastFirstCard !== reading.value) {
        reading.value = pastFirstCard;
        runOnJS(notifyReading)(pastFirstCard);
      }
    },
    IS_WEB ? [coverTop, notifyReading, reading, scroll, folding, trackReading] : undefined,
  );
  // Keep the same line under the header when a keyboard changes the available height.
  // Only compensate an open deck. Selecting an item already scrolls back to the cover.
  useAnimatedReaction(
    () => stop,
    (next, previous) => {
      if (previous == null || next === previous || folding.value) return;
      const y = scroll.value;
      if (y > 1 && y >= previous - 1) scrollTo(ref, 0, Math.max(next, y + next - previous), false);
    },
    IS_WEB ? [folding, ref, scroll, stop] : undefined,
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
    () => deckPhase(scroll.value, stop, progress.value),
    (phase, last) => {
      if (phase !== last) runOnJS(changePhase)(phase);
    },
    IS_WEB ? [changePhase, progress, scroll, stop] : undefined,
  );
  const beginGesture = useCallback(() => {
    folding.value = false;
    if (deckUnfolded.current) setBrowsing(true);
  }, [folding]);
  const select = useCallback(
    (id: string) => {
      if (actionDisabled) return;
      // The host may move focus straight to its editor. Folding must not move it back.
      requested.current = false;
      folding.value = true;
      setRestoreFocus(false);
      setFocusAction(false);
      ref.current?.scrollTo({ y: 0, animated: !reduced });
      onSelect(id);
    },
    [actionDisabled, folding, onSelect, reduced, ref],
  );
  const activate = useCallback(() => {
    if (!canExpand && first != null) {
      select(first);
      return;
    }
    setRestoreFocus(true);
    folding.value = false;
    requested.current = true;
    ref.current?.scrollTo({ y: stop, animated: !reduced });
  }, [canExpand, first, select, stop, reduced, folding, ref]);
  // The heading and each card follow the same platform scroll position from the first point.
  const headingVisibility = useAnimatedStyle(
    () => ({
      opacity: reduced
        ? 1 - progress.value
        : Math.max(0, Math.min(1, (top - scroll.value) / Math.min(24, top))),
    }),
    IS_WEB ? [top, scroll, reduced, progress] : undefined,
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
        compact={compact}
        item={item}
        index={index}
        zIndex={animatedCount - index}
        open={open}
        onSelect={select}
        actionDisabled={actionDisabled}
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
        canExpand={canExpand}
        testID={testID && `${testID}-card-${item.id}`}
      />
    );
  });
  const rest = useAnimatedStyle(
    () => {
      const t = progress.value;
      return {
        opacity: t,
        transform: t === 1 ? [] : [{ translateY: -(leadingHeight - 2 * PLATE_OFFSET) * (1 - t) }],
      };
    },
    IS_WEB ? [leadingHeight, progress] : undefined,
  );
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
      scrollEnabled={items.length > 0 || footer != null}
      contentContainerStyle={[
        styles.content,
        viewport > 0 && items.length > 0 && canExpand && !browsing
          ? { height: viewport + stop, overflow: 'hidden' }
          : undefined,
      ]}
    >
      <View
        style={[
          styles.column,
          {
            paddingTop: top,
            minHeight: items.length ? viewport + stop - header - bottom : visibleHeight,
          },
        ]}
      >
        <View>
          <Animated.View
            style={[styles.heading, { marginBottom: gap }, headingVisibility]}
            accessibilityElementsHidden={open}
            importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
            onLayout={(e) => setHeading(layoutHeight(e))}
          >
            {renderHeading?.() ?? (
              <>
                <Text
                  variant="title-2-regular"
                  accessibilityRole="header"
                  style={[styles.greeting, compact && styles.compactLabel]}
                >
                  {greeting}
                </Text>
                {subtitle ? (
                  <Text
                    variant="title-2-regular"
                    style={[
                      styles.greeting,
                      compact && styles.compactLabel,
                      { color: theme.colors.textSecondary },
                    ]}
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
                      onSelect={select}
                      actionDisabled={actionDisabled}
                      renderDetail={renderDetail}
                    />
                  </Surface>
                ))}
              </Animated.View>
            ) : null}
            {footer != null && (
              <View
                style={{ opacity: open || !items.length ? 1 : 0 }}
                pointerEvents={open || !items.length ? 'auto' : 'none'}
                accessibilityElementsHidden={!open && items.length > 0}
                importantForAccessibility={open || !items.length ? 'auto' : 'no-hide-descendants'}
              >
                {footer}
              </View>
            )}
          </View>
        </View>
      </View>
    </Scroller>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, minHeight: 0 },
  content: { alignItems: 'center' },
  column: { width: '100%', maxWidth: 620, paddingHorizontal: 16, paddingBottom: 20 },
  heading: { alignItems: 'center', gap: 4 },
  mask: { overflow: 'hidden' },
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
  compactCover: { minHeight: 60, paddingVertical: 6 },
  compactLabel: { fontSize: 18, lineHeight: 20 },
});
