import { useLayoutEffect, useState, type ReactNode } from 'react';
import { Dimensions, type LayoutRectangle } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useDerivedValue,
} from 'react-native-reanimated';
import { observeSize } from '../floating/use-anchor-rect';
import { afterLayout, measureWindow } from '../layout/measure-window';
import { IS_WEB } from '../styles/platform';
import { sheetOutline, visibleOrigin } from './origin-geometry';
import type { BottomSheetProps } from './types';

type Origin = BottomSheetProps['origin'];

class PressOrigin {
  readonly viewport = Dimensions.get('window');
  readonly frame: ReturnType<typeof measureWindow>;
  constructor(private readonly ref: NonNullable<Origin>) {
    this.frame = measureWindow(ref.current);
  }
  get current() {
    return this.ref.current;
  }
}

/**
 * Preserve the control as it was pressed, before an async import or a label
 * change. The live ref is still used to find the destination when closing.
 */
export function captureSheetOrigin(origin: NonNullable<Origin>): NonNullable<Origin> {
  return origin.current ? new PressOrigin(origin) : origin;
}

/** Capture each presentation after the launcher ref commits. Never retain its host. */
export function useSheetOrigin(
  origin: Origin,
  rendered: boolean,
  visible: boolean,
  reduced: boolean,
  width: number,
  height: number,
) {
  const [snapshot, setSnapshot] = useState<{ origin: Origin; rect: LayoutRectangle | null }>();
  const request = rendered && !reduced ? origin : undefined;
  useLayoutEffect(() => {
    if (!request) {
      setSnapshot(undefined);
      return;
    }
    let active = true;
    const initial =
      visible &&
      request instanceof PressOrigin &&
      request.viewport.width === width &&
      request.viewport.height === height;
    const update = (rect: LayoutRectangle | null) => {
      if (active)
        setSnapshot({ origin: request, rect: visibleOrigin(rect, width, height) ? rect : null });
    };
    // Minimize can change the label and add adjacent controls. Start the
    // close immediately, then follow the live trigger's layout only for
    // the fold. Native reads it once after layout, never once per frame.
    let cancel: (() => void) | undefined;
    if (visible) {
      void (initial ? request.frame : measureWindow(request.current)).then(update);
    } else {
      const measure = () => void measureWindow(request.current).then(update);
      const observer = IS_WEB && observeSize(request.current, measure);
      cancel = observer ? () => observer.disconnect() : afterLayout(measure);
    }
    return () => {
      active = false;
      cancel?.();
    };
  }, [request, visible, width, height]);
  if (!request) return null;
  return snapshot?.origin === request ? snapshot.rect : undefined;
}

interface FrameProps {
  children: ReactNode;
  source: LayoutRectangle | null | undefined;
  windowWidth: number;
  windowHeight: number;
  detached: boolean;
  radius: number;
  panel: SharedValue<LayoutRectangle | null>;
  keyboard: SharedValue<number>;
  offset: SharedValue<number>;
  progress: SharedValue<number>;
}

/**
 * A window on the real sheet. Only the crop changes size. Its child keeps the
 * dimensions of the window so the editor, lists and focus never reflow.
 * The backdrop and keyboard stay in window coordinates outside the crop.
 */
export function SheetOriginFrame({
  children,
  source,
  windowWidth,
  windowHeight,
  detached,
  radius,
  panel,
  keyboard,
  offset,
  progress,
}: FrameProps) {
  const frame = useDerivedValue(
    () => {
      const rect = panel.value;
      const t = progress.value;
      // Pans (including Android back) already have a position. Do not pull
      // against the finger or redirect a downward release to the header.
      if (!source || !rect || rect.width <= 0 || rect.height <= 0 || offset.value > 0 || t >= 1)
        return null;
      const y = rect.y - keyboard.value;
      const to = { x: rect.x, y, width: rect.width, height: rect.height };
      const outline = sheetOutline(source, to, t, radius, detached);
      const midY = y + rect.height / 2;
      return {
        ...outline,
        innerX: (windowWidth / 2 - rect.x - rect.width / 2) * outline.scale,
        innerY: (outline.height - windowHeight) / 2 + (windowHeight / 2 - midY) * outline.scale,
      };
    },
    IS_WEB
      ? [panel, progress, source, offset, windowHeight, keyboard, detached, windowWidth, radius]
      : undefined,
  );
  const clip = useAnimatedStyle(
    () => {
      const box = frame.value;
      const w = box?.width ?? windowWidth;
      return {
        opacity: source === undefined || (source && !panel.value) ? 0 : 1,
        width: w,
        height: box?.height ?? windowHeight,
        borderTopLeftRadius: box?.topRadius ?? 0,
        borderTopRightRadius: box?.topRadius ?? 0,
        borderBottomLeftRadius: box?.bottomRadius ?? 0,
        borderBottomRightRadius: box?.bottomRadius ?? 0,
        transform: [
          { translateX: box ? box.x + (w - windowWidth) / 2 : 0 },
          { translateY: box?.y ?? 0 },
        ],
      };
    },
    IS_WEB ? [frame, windowWidth, windowHeight, source, panel] : undefined,
  );
  const content = useAnimatedStyle(
    () => {
      const box = frame.value;
      return {
        transform: [
          { translateX: box?.innerX ?? 0 },
          { translateY: box?.innerY ?? 0 },
          { scale: box?.scale ?? 1 },
        ],
      };
    },
    IS_WEB ? [frame] : undefined,
  );

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[{ position: 'absolute', top: 0, alignSelf: 'center', overflow: 'hidden' }, clip]}
    >
      <Animated.View
        pointerEvents="box-none"
        style={[
          {
            position: 'absolute',
            top: 0,
            alignSelf: 'center',
            width: windowWidth,
            height: windowHeight,
          },
          content,
        ]}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}
