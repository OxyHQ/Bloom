import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ForwardRefExoticComponent,
  type RefAttributes,
} from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type LayoutRectangle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  type SharedValue,
} from 'react-native-reanimated';
import type { BottomSheetProps } from './types';
import {
  outlinedSheetFrame,
  outlinedSheetExposure,
  originSheetOutline,
  originSheetTransform,
  type SheetCorners,
} from './origin-sheet-transform';
import { dataHook } from '../styles/data-hook';
import { ServerStyleSheet } from '../styles/ServerStyleSheet';
import { useSurfacePresenceProgress } from '../surface/use-surface-presence';
import { Z_INDEX } from '../styles/z-index';

// Keyboard focus belongs to the dialog, but its resting layout box is larger
// than its painted face during an origin transition. Paint the native ring on
// the face, which already owns the exact animated width, height and radii.
const sheetFocusCss = `
[data-bloom-origin-sheet]:focus-visible { outline: none; }
[data-bloom-origin-sheet]:focus-visible > [data-bloom-sheet-face] {
  outline: 2px solid Highlight;
  outline-color: -webkit-focus-ring-color;
  outline-offset: -2px;
}
/* The material and transformed body paint above the face's own decorations.
   Draw the system outline in that same shape, above both painted children. */
[data-bloom-origin-sheet]:focus-visible > [data-bloom-sheet-face]::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  border-radius: inherit;
  outline: inherit;
  outline-offset: inherit;
}
@media (forced-colors: active) {
  [data-bloom-origin-sheet]:focus-visible > [data-bloom-sheet-face] { outline-color: Highlight; }
}`;

type OriginMotion = {
  origin: LayoutRectangle;
  onReady: () => void;
  originReady?: boolean;
  outlined?: boolean;
  onCovered?: BottomSheetProps['onPresentationOriginCovered'];
  progress: SharedValue<number>;
  drag: SharedValue<number>;
  radius: number;
  fill: string;
  backgroundColor: string;
  material?: React.ReactNode;
  originFill?: string;
  detached?: boolean;
  presented?: boolean;
  renderOrigin?: BottomSheetProps['renderPresentationOrigin'];
  renderOutline?: BottomSheetProps['renderPresentationOutline'];
  corners: SheetCorners;
};

type ViewProps = Omit<ComponentProps<typeof Animated.View>, 'onLayout'> & {
  onLayout?: (event: LayoutChangeEvent) => void;
};
type CardProps = ViewProps & OriginMotion;

type SheetCardProps = ViewProps & { originMotion?: OriginMotion };
export const SheetCard: ForwardRefExoticComponent<
  SheetCardProps & RefAttributes<ComponentRef<typeof View>>
> = forwardRef<ComponentRef<typeof View>, SheetCardProps>(function SheetCard(
  { originMotion, ...props },
  ref,
) {
  return originMotion ? (
    <OriginSheetCard {...props} {...originMotion} ref={ref} />
  ) : (
    <Animated.View {...props} ref={ref} />
  );
});

const OriginSheetCard = forwardRef<ComponentRef<typeof View>, CardProps>(function OriginSheetCard(
  {
    origin,
    onReady,
    originReady = true,
    outlined: matchOutline,
    onCovered,
    progress,
    drag,
    radius,
    fill,
    backgroundColor,
    material,
    originFill,
    detached,
    presented,
    renderOrigin,
    renderOutline,
    corners,
    style,
    children,
    onLayout,
    ...props
  },
  ref,
) {
  const [bounds, setBounds] = useState<LayoutRectangle | null>(null);
  const physicalNode = useRef<HTMLElement | null>(null);
  const outlined = matchOutline ?? renderOutline !== undefined;
  const nativeStage = useRef<ComponentRef<typeof View>>(null);
  const attachNativeStage = useCallback(
    (node: ComponentRef<typeof View> | null) => {
      nativeStage.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  const commitBounds = useCallback((rect: LayoutRectangle) => {
    if (rect.width <= 0 || rect.height <= 0) return;
    setBounds((last) =>
      last?.x === rect.x &&
      last.y === rect.y &&
      last.width === rect.width &&
      last.height === rect.height
        ? last
        : rect,
    );
  }, []);
  const measureRestingNode = useCallback(() => {
    const node = physicalNode.current;
    if (!node) return;
    // offsetWidth and offsetTop are integers in CSS pixels. A fractional CSS
    // pixel is visible at high browser zoom. The outlined stage travels by
    // translation only, so its client rectangle minus that translation is
    // its precise resting rectangle in the launcher's window coordinates.
    const win = node.ownerDocument?.defaultView;
    if (outlined && win) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const transform = win.getComputedStyle(node).transform;
        const translation =
          transform && transform !== 'none' ? new win.DOMMatrixReadOnly(transform) : null;
        commitBounds({
          x: rect.left - (translation?.m41 ?? 0),
          y: rect.top - (translation?.m42 ?? 0),
          width: rect.width,
          height: rect.height,
        });
        return;
      }
    }
    commitBounds({
      x: node.offsetLeft,
      y: node.offsetTop,
      width: node.offsetWidth,
      height: node.offsetHeight,
    });
  }, [commitBounds, outlined]);
  // ResizeObserver reports size, so a responsive sheet can lose its detached
  // edge gap one render later without another RN layout event. Read the resting
  // position once at a placement/direction change and again after the style commit.
  useLayoutEffect(() => {
    if (!outlined || Platform.OS !== 'web' || !physicalNode.current) return;
    measureRestingNode();
    const frame = requestAnimationFrame(measureRestingNode);
    return () => cancelAnimationFrame(frame);
  }, [detached, presented, measureRestingNode, outlined]);
  // The button stays visible during mounting. Paint its exact bounds once
  // before starting the clock, even when the sheet's first render is expensive.
  const measured = bounds !== null;
  useEffect(() => {
    if (!measured) return;
    const frame = requestAnimationFrame(onReady);
    return () => cancelAnimationFrame(frame);
  }, [measured, onReady]);
  const measure = useCallback(
    (event: LayoutChangeEvent) => {
      // RN Web's layout event includes the active transform; read the resting
      // frame from the measured node. Native layout is untransformed.
      const node = (event.nativeEvent as { target?: HTMLElement }).target;
      if (Platform.OS === 'web' && node && node.offsetWidth > 0) {
        physicalNode.current = node;
        measureRestingNode();
      } else if (Platform.OS !== 'web' && nativeStage.current) {
        // measureInWindow is the space used by the launch button. RN's onLayout y
        // is relative to the sheet's parent and can be a full snap distance away.
        nativeStage.current.measureInWindow((x, y, width, height) =>
          commitBounds({ x, y, width, height }),
        );
      } else {
        commitBounds(event.nativeEvent.layout);
      }
      onLayout?.(event);
    },
    [onLayout, measureRestingNode, commitBounds],
  );
  const frameStyle = useAnimatedStyle(() => {
    if (!bounds) return outlined ? { transform: [] } : { opacity: 0, transform: [] };
    const p = progress.value;
    if (outlined) {
      const { translateX, translateY } = outlinedSheetFrame(origin, bounds, p, drag.value);
      return { transform: [{ translateX }, { translateY }] };
    }
    return {
      opacity: 1,
      transform: originSheetTransform(origin, bounds, p, drag.value),
    };
  }, [origin, bounds, progress, drag, outlined]);
  const coverStyle = useAnimatedStyle(
    () => ({
      opacity: Math.max(0, Math.min(1, (0.9 - progress.value) / 0.52)),
    }),
    [progress],
  );
  const revealStyle = useAnimatedStyle(
    () => ({
      opacity: Math.max(0, Math.min(1, (progress.value - 0.17) / 0.42)),
    }),
    [progress],
  );
  const paintReady = measured && originReady;
  const coveredObserver = useRef(onCovered);
  coveredObserver.current = onCovered;
  useLayoutEffect(() => {
    if (!paintReady) return;
    coveredObserver.current?.(true, 'surface');
    return () => coveredObserver.current?.(false, 'surface');
  }, [paintReady]);
  if (outlined) {
    // Reveal the prepared sheet in the same host commit that mounts the source
    // face. Its owner can now cover the real trigger without a missing frame.
    if (Platform.OS !== 'web') {
      return (
        <Animated.View
          {...props}
          ref={attachNativeStage}
          collapsable={false}
          pointerEvents="box-none"
          onLayout={measure}
          style={[style, styles.stage]}
        >
          <Animated.View
            pointerEvents="box-none"
            style={[styles.content, frameStyle, { opacity: paintReady ? 1 : 0 }]}
          >
            <OutlinedFace
              bounds={bounds}
              origin={origin}
              progress={progress}
              corners={corners}
              backgroundColor={backgroundColor}
              material={material}
              originFill={originFill ?? fill}
              renderOutline={renderOutline}
              renderOrigin={paintReady ? renderOrigin : undefined}
            >
              {children}
            </OutlinedFace>
          </Animated.View>
        </Animated.View>
      );
    }
    return (
      <>
        {Platform.OS === 'web' && (
          <ServerStyleSheet id="bloom-origin-sheet-focus" css={sheetFocusCss} />
        )}
        <Animated.View
          {...props}
          {...dataHook('bloomOriginSheet')}
          ref={ref}
          pointerEvents="box-none"
          onLayout={measure}
          style={[style, styles.stage, frameStyle, { opacity: paintReady ? 1 : 0 }]}
        >
          <OutlinedFace
            bounds={bounds}
            origin={origin}
            progress={progress}
            corners={corners}
            backgroundColor={backgroundColor}
            material={material}
            originFill={originFill ?? fill}
            renderOutline={renderOutline}
            renderOrigin={paintReady ? renderOrigin : undefined}
          >
            {children}
          </OutlinedFace>
        </Animated.View>
      </>
    );
  }
  return (
    <Animated.View {...props} ref={ref} onLayout={measure} style={[style, frameStyle]}>
      <Animated.View style={[styles.content, revealStyle]}>{children}</Animated.View>
      {bounds && (
        <Animated.View
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.cover,
            { borderRadius: radius, backgroundColor: renderOrigin ? 'transparent' : fill },
            coverStyle,
          ]}
        >
          {renderOrigin && (
            <View
              style={{
                width: origin.width,
                height: origin.height,
                transform: [
                  { scaleX: bounds.width / origin.width },
                  { scaleY: bounds.height / origin.height },
                ],
              }}
            >
              {renderOrigin({ width: origin.width, height: origin.height, progress })}
            </View>
          )}
        </Animated.View>
      )}
    </Animated.View>
  );
});
function OutlinedFace({
  bounds,
  origin,
  progress,
  corners,
  backgroundColor,
  material,
  originFill,
  renderOutline,
  renderOrigin,
  children,
}: Pick<
  OriginMotion,
  'origin' | 'progress' | 'corners' | 'renderOrigin' | 'material' | 'originFill'
> & {
  bounds: LayoutRectangle | null;
  renderOutline?: OriginMotion['renderOutline'];
  backgroundColor: ViewStyle['backgroundColor'];
  children: ViewProps['children'];
}) {
  const geometry = useDerivedValue(
    () => originSheetOutline(origin, bounds ?? origin, progress.value, corners),
    [origin, bounds, progress, corners],
  );
  // Keep the resting layout in flow. Opposing margins reserve its intrinsic
  // size exactly once while only the physical viewport shrinks and clips.
  const web = Platform.OS === 'web';
  const clip = useAnimatedStyle(() => {
    const g = geometry.value;
    const x = bounds ? (bounds.width - g.width) / 2 : 0,
      y = bounds ? (bounds.height - g.height) / 2 : 0;
    return {
      ...(web
        ? { left: x, right: x, top: y, bottom: y }
        : { marginLeft: x, marginRight: x, marginTop: y, marginBottom: y }),
      borderTopLeftRadius: g.radius,
      borderTopRightRadius: g.topRightRadius,
      borderBottomLeftRadius: g.bottomRadius,
      borderBottomRightRadius: g.bottomRightRadius,
    };
  }, [bounds, geometry, web]);
  const bodyRef = useRef<ComponentRef<typeof View>>(null);
  const materialRef = useRef<ComponentRef<typeof View>>(null);
  const contentPresence = useDerivedValue(
    () => outlinedSheetExposure(progress.value).content,
    [progress],
  );
  const materialPresence = useDerivedValue(
    () => outlinedSheetExposure(progress.value).material,
    [progress],
  );
  useSurfacePresenceProgress(bodyRef, contentPresence);
  useSurfacePresenceProgress(materialRef, materialPresence);
  const body = useAnimatedStyle(() => {
    const g = geometry.value;
    const x = bounds ? (bounds.width - g.width) / 2 : 0,
      y = bounds ? (bounds.height - g.height) / 2 : 0;
    const scale = bounds ? Math.min(1, g.width / bounds.width, g.height / bounds.height) : 1;
    return {
      ...(web
        ? {
            borderTopLeftRadius: g.radius / (scale || 1),
            borderTopRightRadius: g.topRightRadius / (scale || 1),
            borderBottomLeftRadius: g.bottomRadius / (scale || 1),
            borderBottomRightRadius: g.bottomRightRadius / (scale || 1),
          }
        : { marginLeft: -x, marginRight: -x, marginTop: -y, marginBottom: -y }),
      transform: [{ scale }],
      ...(web
        ? { visibility: contentPresence.value > 0 ? ('visible' as const) : ('hidden' as const) }
        : { opacity: contentPresence.value }),
    };
  }, [bounds, geometry, contentPresence, web]);
  const materialStyle = useAnimatedStyle(
    () => ({ opacity: materialPresence.value }),
    [materialPresence],
  );
  const tintStyle = useAnimatedStyle(
    () => ({
      opacity: outlinedSheetExposure(progress.value).tint,
    }),
    [progress],
  );
  const layer = useAnimatedStyle(() => {
    const g = geometry.value;
    const x = bounds ? (bounds.width - g.width) / 2 : 0,
      y = bounds ? (bounds.height - g.height) / 2 : 0;
    return { top: y, left: x, right: x, bottom: y };
  }, [bounds, geometry]);
  const fade = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(1, (1 - progress.value) / 0.55));
    return { opacity: t * t * (3 - 2 * t) };
  }, [progress]);
  // On the web the chat alone determines the resting size. The clipped material
  // travels independently, so resizing its glass never lays out the conversation again.
  const content = (
    <Animated.View ref={bodyRef} style={[styles.content, web && styles.clip, body]}>
      {children}
    </Animated.View>
  );
  return (
    <>
      <Animated.View
        {...dataHook('bloomSheetFace')}
        pointerEvents={web ? 'none' : 'auto'}
        style={[web ? StyleSheet.absoluteFill : styles.content, styles.clip, clip]}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor }, materialStyle]}
        />
        <Animated.View
          pointerEvents="none"
          ref={materialRef}
          style={[StyleSheet.absoluteFill, !web && materialStyle]}
        >
          {material}
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: originFill }, tintStyle]}
        />
        {!web && content}
      </Animated.View>
      {web && content}
      {bounds && (
        <Animated.View
          pointerEvents="none"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          style={[styles.outline, layer, fade]}
        >
          {renderOutline?.({
            geometry,
            progress,
            targetWidth: bounds.width,
            targetHeight: bounds.height,
          })}
          {renderOrigin && (
            <View style={[StyleSheet.absoluteFill, styles.center]}>
              <View style={{ width: origin.width, height: origin.height }}>
                {renderOrigin({ width: origin.width, height: origin.height, progress })}
              </View>
            </View>
          )}
        </Animated.View>
      )}
    </>
  );
}
const styles = StyleSheet.create({
  stage: { overflow: 'visible', backgroundColor: 'transparent' },
  clip: { overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  outline: { position: 'absolute', overflow: 'visible', zIndex: Z_INDEX.sheetHandle + 1 },
  content: { flexGrow: 1, flexShrink: 1, minHeight: 0 },
  cover: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: Z_INDEX.sheetHandle + 1,
  },
});
