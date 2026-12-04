import { useRef, useState, type ComponentType, type ComponentRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WEB_POSITION_STICKY } from '../styles/web-view-style';
import { Z_INDEX } from '../styles/z-index';
import { usePaintedSurfaceFill } from '../surface/use-painted-surface-fill';
import {
  canStickScrollChrome,
  stickyFooterTranslation,
  scrollChromeFadeHeight,
} from './scroll-surface-sticky';
import Animated, { useAnimatedStyle, useAnimatedScrollHandler } from 'react-native-reanimated';
import { EdgeScrim } from '../top-toolbar/EdgeScrim';
import { useTheme } from '../theme/use-theme';
import { parseRgba } from '../theme/color-utils';
import { ScrollMetricsProvider, useScrollMetricsValue } from './scroll-metrics';
import type { ScrollAreaProps, ScrollSurfaceProps } from './types';

/** A nested scroll surface owns its metrics; it never drives an enclosing screen's chrome. */
export function createScrollSurface(ScrollArea: ComponentType<ScrollAreaProps>) {
  function Content({
    children,
    stickyHeader,
    insetScrollbarForStickyHeader,
    stickyFooter,
    hostStyle,
    fadeColor,
    matchSurfacePaint = false,
    fadeHeight = 24,
    testID,
    surface = 'secondary',
    scrollRef,
    label,
    fadeBottom = false,
    animatedHandler,
    contentContainerStyle,
    onLayout,
    scrollIndicatorInsets,
    ...props
  }: ScrollSurfaceProps) {
    const { colors } = useTheme();
    const host = useRef<ComponentRef<typeof View>>(null);
    const [viewport, setViewport] = useState(0);
    const [headerHeight, setHeaderHeight] = useState(0);
    const [footerHeight, setFooterHeight] = useState(0);
    const hasChrome = stickyHeader != null || stickyFooter != null;
    const sticky = hasChrome && canStickScrollChrome(viewport, headerHeight, footerHeight);
    const color =
      fadeColor ??
      (surface === 'full'
        ? colors.background
        : surface === 'primary'
          ? colors.card
          : colors.backgroundSecondary);
    const paintedColor = usePaintedSurfaceFill(host, color, matchSurfacePaint);
    const edgeDepth = hasChrome
      ? scrollChromeFadeHeight(fadeHeight, viewport, sticky ? headerHeight + footerHeight : 0)
      : fadeHeight;
    const radius = StyleSheet.flatten(hostStyle)?.borderRadius;
    // Select the UI-thread metrics binding on native, without a JS observer.
    const handler = useAnimatedScrollHandler({}, []);
    const pinTopEdge = sticky && headerHeight > 0;
    const pinBottomEdge = sticky && footerHeight > 0;
    const topEdge = (
      <ScrollSurfaceEdge
        color={paintedColor}
        depth={edgeDepth}
        chromeHeight={pinTopEdge ? headerHeight : 0}
        testID={testID ? `${testID}-fade-top` : undefined}
      />
    );
    const bottomEdge = fadeBottom ? (
      <ScrollSurfaceEdge
        color={paintedColor}
        depth={edgeDepth}
        chromeHeight={pinBottomEdge ? footerHeight : 0}
        testID={testID ? `${testID}-fade-bottom` : undefined}
        bottom
      />
    ) : null;
    const viewportOverlay =
      !pinTopEdge || (fadeBottom && !pinBottomEdge) ? (
        <View
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFill, { overflow: 'hidden', borderRadius: radius }]}
        >
          {pinTopEdge ? null : topEdge}
          {pinBottomEdge ? null : bottomEdge}
        </View>
      ) : null;
    return (
      <View
        ref={host}
        style={[{ position: 'relative', minHeight: 0 }, hostStyle]}
        testID={testID ? `${testID}-viewport` : undefined}
      >
        <ScrollArea
          ref={scrollRef}
          testID={testID}
          accessibilityLabel={label}
          style={{ height: '100%' }}
          {...props}
          scrollIndicatorInsets={
            insetScrollbarForStickyHeader &&
            sticky &&
            !props.horizontal &&
            headerHeight > 0 &&
            (Platform.OS === 'web'
              ? props.scrollbar !== 'never'
              : (props.showsVerticalScrollIndicator ??
                (props.scrollbar === 'scroll' || props.scrollbar === 'always')))
              ? {
                  ...scrollIndicatorInsets,
                  top: Math.max(scrollIndicatorInsets?.top ?? 0, headerHeight),
                }
              : scrollIndicatorInsets
          }
          viewportOverlay={viewportOverlay}
          contentContainerStyle={
            hasChrome ? [{ flexGrow: 1 }, contentContainerStyle] : contentContainerStyle
          }
          onLayout={(event) => {
            if (hasChrome) setViewport(event.nativeEvent.layout.height);
            onLayout?.(event);
          }}
          {...(hasChrome
            ? {
                removeClippedSubviews: false,
                stickyHeaderIndices:
                  Platform.OS !== 'web' && sticky && stickyHeader != null ? [0] : [],
              }
            : {})}
          animatedHandler={animatedHandler ?? handler}
        >
          {hasChrome
            ? [
                <ScrollChrome
                  key="header"
                  edge="top"
                  enabled={sticky}
                  testID={testID ? `${testID}-sticky-header` : undefined}
                  onHeight={setHeaderHeight}
                >
                  {pinTopEdge ? topEdge : null}
                  {stickyHeader}
                </ScrollChrome>,
                <View key="body" style={{ flexGrow: 1, flexShrink: 0 }}>
                  {children}
                </View>,
                <ScrollChrome
                  key="footer"
                  edge="bottom"
                  fill={fadeBottom ? undefined : paintedColor}
                  enabled={sticky}
                  testID={testID ? `${testID}-sticky-footer` : undefined}
                  onHeight={setFooterHeight}
                >
                  {pinBottomEdge ? bottomEdge : null}
                  {stickyFooter}
                </ScrollChrome>,
              ]
            : children}
        </ScrollArea>
      </View>
    );
  }
  return function ScrollSurface(props: ScrollSurfaceProps) {
    return (
      <ScrollMetricsProvider>
        <Content {...props} />
      </ScrollMetricsProvider>
    );
  };
}

const AnimatedChrome = Animated.createAnimatedComponent(View);
function ScrollChrome({
  children,
  edge,
  enabled,
  fill,
  testID,
  onHeight,
}: {
  children: React.ReactNode;
  edge: 'top' | 'bottom';
  enabled: boolean;
  fill?: string;
  testID?: string;
  onHeight: (height: number) => void;
}) {
  const metrics = useScrollMetricsValue();
  const footerStyle = useAnimatedStyle(
    () => ({
      transform: [
        {
          translateY:
            edge === 'bottom'
              ? stickyFooterTranslation(
                  metrics?.scrollY.value ?? 0,
                  metrics?.viewportHeight.value ?? 0,
                  metrics?.contentHeight.value ?? -1,
                  enabled,
                )
              : 0,
        },
      ],
    }),
    [edge, enabled, metrics?.scrollY, metrics?.viewportHeight, metrics?.contentHeight],
  );
  const baseStyle = {
    flexShrink: 0,
    zIndex: enabled ? Z_INDEX.raised : 0,
    backgroundColor: enabled ? fill : undefined,
  };
  const layout = (event: import('react-native').LayoutChangeEvent) =>
    onHeight(event.nativeEvent.layout.height);
  return Platform.OS === 'web' ? (
    <View
      testID={testID}
      onLayout={layout}
      style={[baseStyle, enabled ? { position: WEB_POSITION_STICKY, [edge]: 0 } : undefined]}
    >
      {children}
    </View>
  ) : (
    <AnimatedChrome testID={testID} onLayout={layout} style={[baseStyle, footerStyle]}>
      {children}
    </AnimatedChrome>
  );
}

function ScrollSurfaceEdge({
  color,
  depth,
  chromeHeight,
  testID,
  bottom = false,
}: {
  color: string;
  depth: number;
  chromeHeight: number;
  testID?: string;
  bottom?: boolean;
}) {
  // The last row of controls straddles the ramp. The short tail reaches just
  // into the list, while the solid end protects any additional rows of chrome.
  const height = chromeHeight ? chromeHeight + Math.min(depth, chromeHeight) / 4 : depth;
  const solid = Math.max(0, chromeHeight - 2 * depth);
  const metrics = useScrollMetricsValue();
  const viewportHeight = metrics?.viewportHeight;
  const contentHeight = metrics?.contentHeight;
  const scrollY = metrics?.scrollY;
  // EdgeScrim accepts an opaque color; preserve a caller's alpha on the layer.
  const parsed = parseRgba(color);
  const opaqueColor = parsed ? `rgb(${parsed.r}, ${parsed.g}, ${parsed.b})` : color;
  const alpha = parsed?.a ?? 1;
  const style = useAnimatedStyle(() => {
    const viewport = viewportHeight?.value ?? 0;
    const content = contentHeight?.value ?? -1;
    const range = Math.max(0, content - viewport);
    const offset = Math.max(0, Math.min(scrollY?.value ?? 0, range));
    const distance = bottom ? range - offset : offset;
    return {
      opacity:
        viewport > 0 && content >= 0 && range > 1 && distance > 1
          ? Math.min(1, distance / Math.max(1, depth)) * alpha
          : 0,
    };
  }, [viewportHeight, contentHeight, scrollY, bottom, depth, alpha]);
  return (
    <Animated.View
      testID={testID}
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { position: 'absolute', left: 0, right: 0, [bottom ? 'bottom' : 'top']: 0, height },
        style,
      ]}
    >
      <EdgeScrim
        color={opaqueColor}
        edge={bottom ? 'bottom' : 'top'}
        opaqueFraction={height > 0 ? solid / height : 0}
      />
    </Animated.View>
  );
}
