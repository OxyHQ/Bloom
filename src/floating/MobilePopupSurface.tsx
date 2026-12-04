import { type ComponentRef, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ScrollArea } from '../layout/ScrollArea';
import { ScrollMetricsContext } from '../layout/scroll-metrics';
import { useKeyboardMetrics } from '../hooks/use-keyboard-metrics';
import { Portal, usePortalProviderPresent } from '../portal/Portal';
import { resolveDropdownPlacement, type DropdownAnchor } from '../overlay/dropdown-placement';
import type { PopupSurfaceProps } from '../platform-surface/types';

/** A window-local anchor for mobile hosts without a platform popup or a Lens menu. */
export function MobilePopupSurface({
  anchorRef,
  anchorClearance,
  side,
  align,
  sideOffset,
  alignOffset,
  children,
  label,
  onDismiss,
  testID,
}: PopupSurfaceProps) {
  const { width, height } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext);
  const hasPortal = usePortalProviderPresent();
  const keyboard = useKeyboardMetrics({ timing: 'will' });
  const overlay = useRef<ComponentRef<typeof View>>(null);
  const [frame, setFrame] = useState({ x: 0, y: 0, width, height });
  const [anchor, setAnchor] = useState<DropdownAnchor>();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useLayoutEffect(() => {
    let live = true;
    const trigger = anchorRef?.current;
    if (trigger) {
      trigger.measureInWindow((x, y, w, h) => {
        if (!live) return;
        if (!w || !h) dismiss.current('closed');
        else setAnchor({ left: x, right: x + w, top: y, bottom: y + h });
      });
    } else dismiss.current('closed');
    return () => {
      live = false;
    };
  }, [anchorRef, width, height, frame, keyboard.top]);

  useEffect(() => {
    if (!hasPortal) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      dismiss.current('closed');
      return true;
    });
    return () => back.remove();
  }, [hasPortal]);

  const bounds = {
    left: Math.max(frame.x, insets?.left ?? 0),
    right: Math.min(frame.x + frame.width, width - (insets?.right ?? 0)),
    top: Math.max(frame.y, insets?.top ?? 0),
    bottom: Math.min(
      frame.y + frame.height,
      height - (insets?.bottom ?? 0),
      keyboard.top ?? Infinity,
    ),
  };
  const horizontal = side === 'top' || side === 'bottom';
  const messageBounds =
    anchor && horizontal && anchorClearance
      ? {
          ...anchor,
          top: anchor.top - anchorClearance.above,
          bottom: anchor.bottom + anchorClearance.below,
        }
      : undefined;
  const placementAnchor =
    messageBounds &&
    Math.max(messageBounds.top - bounds.top, bounds.bottom - messageBounds.bottom) >=
      size.height + sideOffset + 8
      ? messageBounds
      : anchor;
  const availableHeight =
    placementAnchor && horizontal
      ? Math.min(
          bounds.bottom - bounds.top - 16,
          Math.max(placementAnchor.top - bounds.top, bounds.bottom - placementAnchor.bottom) -
            sideOffset -
            8,
        )
      : bounds.bottom - bounds.top - 16;
  const position =
    placementAnchor && size.width
      ? resolveDropdownPlacement({
          anchor: {
            left: placementAnchor.left + (horizontal ? alignOffset : 0),
            right: placementAnchor.right + (horizontal ? alignOffset : 0),
            top: placementAnchor.top + (horizontal ? 0 : alignOffset),
            bottom: placementAnchor.bottom + (horizontal ? 0 : alignOffset),
          },
          align,
          side,
          size,
          bounds,
          offset: sideOffset,
          gutter: 8,
        })
      : undefined;

  const content = (
    <View
      ref={overlay}
      collapsable={false}
      onLayout={() =>
        overlay.current?.measureInWindow((x, y, w, h) => {
          if (w && h)
            setFrame((previous) =>
              previous.x === x && previous.y === y && previous.width === w && previous.height === h
                ? previous
                : { x, y, width: w, height: h },
            );
        })
      }
      style={StyleSheet.absoluteFill}
      accessibilityViewIsModal
      onAccessibilityEscape={() => onDismiss('closed')}
    >
      <Pressable
        accessible={false}
        importantForAccessibility="no"
        style={StyleSheet.absoluteFill}
        onPress={() => onDismiss('outside-press')}
      />
      <ScrollMetricsContext.Provider value={null}>
        <ScrollArea
          testID={testID}
          accessibilityLabel={label}
          bounces={false}
          scrollbar="never"
          onLayout={({ nativeEvent: { layout } }) =>
            setSize((previous) =>
              previous.width === layout.width && previous.height === layout.height
                ? previous
                : { width: layout.width, height: layout.height },
            )
          }
          style={{
            position: 'absolute',
            maxWidth: bounds.right - bounds.left - 16,
            maxHeight: Math.max(1, availableHeight),
            opacity: position ? 1 : 0,
            left: (position?.left ?? bounds.left) - frame.x,
            top: (position?.top ?? bounds.top) - frame.y,
          }}
        >
          {children}
        </ScrollArea>
      </ScrollMetricsContext.Provider>
    </View>
  );
  // The app window owns the focused editor. Opening a new native window can dismiss its IME.
  if (hasPortal) return <Portal>{content}</Portal>;
  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => onDismiss('closed')}
    >
      {content}
    </Modal>
  );
}
