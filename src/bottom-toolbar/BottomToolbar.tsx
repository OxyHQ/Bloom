import { useScrollEdge } from '../screen/scroll-edge';
import { PROGRESSIVE_EDGE_LENGTH } from '../design-tokens/progressive-edge';
import React, { memo, useContext, useEffect, useId, useInsertionEffect, useState } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { remainingScrollDistance, useScrollMetricsValue } from '../layout/scroll-metrics';
import { BloomScope } from '../appearance';
import { FloatingControlScope, useFloatingControlMetrics } from '../layout/FloatingControlScope';
import { useBottomEdgeInset } from '../layout/bottom-edge';
import { ProgressiveBlur } from '../progressive-blur';
import { useScreenChromeBackdrop } from '../blur/blur-target';
import { EdgeScrim, SCRIM_CHROME_FRACTION, SCRIM_TAIL_RATIO } from '../top-toolbar/EdgeScrim';
import { BREAKPOINTS } from '../styles/breakpoints';
import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import { dataHook } from '../styles/data-hook';
import { WEB_POSITION_STICKY, type WebCssStyle } from '../styles/web-view-style';
import { useSurfaceFill } from '../styles/surface-levels';
import { Z_INDEX } from '../styles/z-index';
import { useTheme } from '../theme/use-theme';
import { ScreenBottomToolbarContext, useScreenContext } from '../screen/context';
import { BottomToolbarContext } from './context';
import type { BottomToolbarProps } from './types';
import { useDocumentAnchor } from './use-document-anchor';
import { useCssSafeAreaInsets, NO_SAFE_AREA_INSETS } from '../hooks/use-css-safe-area-insets';

const BAR_HEIGHT = 56;
const BOTTOM_TOOLBAR_LAYOUT_CSS = `
[data-bloom-bottom-toolbar] { --bloom-bottom-toolbar-inset: 16px; }
@container bloom-bottom-toolbar (min-width: ${BREAKPOINTS.sm}px) {
  [data-bloom-bottom-toolbar-row] { --bloom-bottom-toolbar-inset: 24px; }
}
`;
const BOTTOM_TOOLBAR_WEB_LAYOUT: WebCssStyle = {
  containerType: 'inline-size',
  containerName: 'bloom-bottom-toolbar',
};

/** Page-local controls floating over a bounded scroller, above app navigation. */
function BottomToolbarComponent({
  children,
  actions,
  variant = 'standard',
  bottomInset,
  safeArea,
  position = 'absolute',
  scrim: scrimProp = 'always',
  scrimExtent = 'toolbar',
  edgeEffect = 'scrim',
  scrimColor,
  scrollThreshold = 20,
  contentContainerStyle,
  style,
  testID,
}: BottomToolbarProps) {
  // The soft edges are the native renderers': React draws no veil for them.
  const scrim = scrimProp === 'soft' || scrimProp === 'softToolbar' ? 'none' : scrimProp;
  const theme = useTheme();
  const { size: floatingSize } = useFloatingControlMetrics();
  useInsertionEffect(() => {
    if (Platform.OS === 'web')
      adoptStyleSheet('bloom-bottom-toolbar-layout', BOTTOM_TOOLBAR_LAYOUT_CSS);
  }, []);
  const transparentEdge = useScrollEdge() === 'none';
  const screen = useScreenContext();
  const bottomToolbarScreen = useContext(ScreenBottomToolbarContext);
  const positionedByScreen = screen != null && screen === bottomToolbarScreen;
  const keyboardProgress = screen?.keyboardMotion?.progress;
  const keyboardEdge =
    positionedByScreen && screen.keyboardChat ? (screen.keyboardChatOffset ?? 0) : 0;
  const inFlow = position === 'inline' || position === 'sticky';
  const documentAnchor = useDocumentAnchor(!positionedByScreen && position === 'document');
  const metrics = useScrollMetricsValue();
  const threshold = Math.max(1, Number.isFinite(scrollThreshold) ? scrollThreshold : 20);
  const fill = useSurfaceFill() ?? theme.colors.background;
  const occupied = useBottomEdgeInset();
  const rawBottom = position === 'inline' ? 0 : (bottomInset ?? occupied);
  const bottom = Number.isFinite(rawBottom) ? Math.max(0, rawBottom) : 0;
  const insets = useCssSafeAreaInsets(useContext(SafeAreaInsetsContext) ?? NO_SAFE_AREA_INSETS);
  const padBottom = (safeArea ?? Platform.OS !== 'web') && bottom === 0 ? (insets?.bottom ?? 0) : 0;
  const windowWidth = useWindowDimensions().width;
  const [wide, setWide] = useState(windowWidth >= BREAKPOINTS.sm);
  // Measure the row, not the outer box: a safe-area change can then update the
  // published clearance immediately rather than waiting for another onLayout.
  const [rowHeight, setRowHeight] = useState(BAR_HEIGHT);
  const height = rowHeight + padBottom;
  const backdrop = useScreenChromeBackdrop();
  const edgeFade = scrimExtent === 'edge';
  const fadeHeight =
    edgeEffect === 'blur'
      ? height + PROGRESSIVE_EDGE_LENGTH
      : edgeFade
        ? Math.min(rowHeight, BAR_HEIGHT) + padBottom
        : height * (1 + SCRIM_TAIL_RATIO);
  // The native sticky row clears the navigation area at rest and meets the
  // keyboard when open. Extend just this paint from its upper edge, following
  // the same progress in the compositor without changing the row or scroller.
  const scrimStyle = useAnimatedStyle(() => {
    const opacity =
      scrim === 'auto' ? Math.min(1, remainingScrollDistance(metrics) / threshold) : 1;
    if (keyboardEdge <= 0 || fadeHeight <= 0) return { opacity };
    const progress = Math.max(0, Math.min(1, keyboardProgress?.value ?? 0));
    const extension = keyboardEdge * (1 - progress);
    // Growing only the absolute band keeps sampled text at its window coordinates.
    return { opacity, height: fadeHeight + extension, bottom: -extension };
  }, [metrics, scrim, threshold, keyboardEdge, keyboardProgress, fadeHeight]);
  const sideInset =
    Platform.OS === 'web'
      ? ('var(--bloom-bottom-toolbar-inset, 16px)' as ViewStyle['paddingLeft'])
      : wide
        ? 24
        : 16;
  const store = useContext(BottomToolbarContext);
  const id = useId();
  useEffect(() => {
    if (positionedByScreen || inFlow) return;
    store?.claim(id, height + bottom);
    return () => store?.release(id);
  }, [store, id, height, bottom, positionedByScreen, inFlow]);

  const onLayout = (event: LayoutChangeEvent) => {
    const layout = event.nativeEvent.layout;
    if (Platform.OS !== 'web' && Number.isFinite(layout.width))
      setWide(layout.width >= BREAKPOINTS.sm);
    if (Number.isFinite(layout.height)) setRowHeight(Math.max(0, layout.height));
  };

  const controls = (
    <>
      {children != null ? (
        <View pointerEvents="box-none" style={styles.content}>
          {children}
        </View>
      ) : null}
      {actions != null ? (
        <View
          pointerEvents="box-none"
          style={styles.actions}
          testID={testID ? `${testID}-actions` : undefined}
        >
          {actions}
        </View>
      ) : null}
    </>
  );
  return (
    <>
      {documentAnchor.enabled ? (
        <View
          ref={documentAnchor.ref}
          onLayout={documentAnchor.measure}
          pointerEvents="none"
          style={{ height: 0, width: '100%' }}
          testID={testID ? `${testID}-anchor` : undefined}
        />
      ) : null}
      <View
        testID={testID}
        {...dataHook('bloomBottomToolbar')}
        pointerEvents="box-none"
        style={[
          styles.container,
          Platform.OS === 'web' ? BOTTOM_TOOLBAR_WEB_LAYOUT : undefined,
          positionedByScreen || inFlow
            ? {
                position:
                  !positionedByScreen && position === 'sticky' && Platform.OS === 'web'
                    ? WEB_POSITION_STICKY
                    : 'relative',
                left: undefined,
                right: undefined,
                bottom:
                  !positionedByScreen && position === 'sticky' && Platform.OS === 'web'
                    ? bottom
                    : undefined,
                paddingBottom: padBottom,
              }
            : { bottom, paddingBottom: padBottom },
          // An in-flow bottom toolbar is laid out beside its siblings, so it has nothing to float over.
          // A raised level would also lift it out of the surface that holds it: on Android the
          // elevation is drawn above every non-elevated surface that overlaps it, so a bottom toolbar
          // in a drawer showed through the page sliding over that drawer (predictive back, reveal).
          // A web sticky bottom toolbar does float over the scroller it is pinned to, so it keeps its level.
          inFlow && !(position === 'sticky' && Platform.OS === 'web') && !positionedByScreen
            ? { zIndex: undefined, elevation: undefined }
            : undefined,
          documentAnchor.style,
          style,
        ]}
      >
        {!transparentEdge && scrim !== 'none' ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.scrim, { height: fadeHeight }, scrimStyle]}
            testID={testID ? `${testID}-scrim` : undefined}
          >
            {edgeEffect === 'blur' ? (
              <ProgressiveBlur
                style={StyleSheet.absoluteFill}
                blurTarget={backdrop}
                direction="bottom"
                testID={testID && `${testID}-edge-blur`}
              />
            ) : (
              <EdgeScrim
                edge="bottom"
                opaqueFraction={
                  edgeFade ? padBottom / Math.max(1, fadeHeight) : SCRIM_CHROME_FRACTION
                }
                color={scrimColor ?? fill}
                testID={testID ? `${testID}-scrim-gradient` : undefined}
              />
            )}
          </Animated.View>
        ) : null}
        <View
          onLayout={onLayout}
          {...dataHook('bloomBottomToolbarRow')}
          pointerEvents="box-none"
          style={[
            styles.row,
            { paddingLeft: sideInset, paddingRight: sideInset },
            contentContainerStyle,
          ]}
          testID={testID ? `${testID}-row` : undefined}
        >
          {variant === 'floating' ? (
            <FloatingControlScope bottomToolbar size={floatingSize}>
              {controls}
            </FloatingControlScope>
          ) : (
            <BloomScope>{controls}</BloomScope>
          )}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: Z_INDEX.floating,
    ...(Platform.OS !== 'web' ? { elevation: Z_INDEX.floating } : {}),
  },
  scrim: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  row: {
    minHeight: BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    paddingBottom: 8,
  },
  content: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, flexShrink: 1 },
});

export const BottomToolbar = memo(BottomToolbarComponent);
BottomToolbar.displayName = 'BottomToolbar';
