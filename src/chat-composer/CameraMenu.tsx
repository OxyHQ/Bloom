import { type ComponentRef, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard, type LayoutRectangle, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomSheet, BottomSheetProps } from '../bottom-sheet';
import { captureSurfaceOrigin } from '../bottom-sheet/SheetOrigin';
import type { Button } from '../button';
import { useAccessibilityFocus } from '../hooks/use-accessibility-focus';
import { useCssSafeAreaInsets } from '../hooks/use-css-safe-area-insets';
import { useDirectionProps, useIsRtl } from '../hooks/use-is-rtl';
import { useKeyboardMetrics } from '../hooks/use-keyboard-metrics';
import { measureWindow } from '../layout/measure-window';
import { resolveDropdownPlacement } from '../overlay/dropdown-placement';
import { usePopover } from '../popover/context';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { AttachmentCameraSheet } from './AttachmentCameraSheet';
import { resolveChatComposerPalette } from './shared';
import type { AttachmentCamera, AttachmentMenuItem, AttachmentMenuProps } from './types';

export interface CameraParts {
  BottomSheet: typeof BottomSheet;
  Button: typeof Button;
  camera: AttachmentCamera;
  label: string;
  testID?: string;
}

type MenuProps = CameraParts &
  Pick<AttachmentMenuProps, 'recent' | 'style'> & {
    items: readonly AttachmentMenuItem[];
    onSelect: (item: AttachmentMenuItem) => void;
  };

const radius = 32;
const padding = 10;
const rowHeight = 58;

function MenuRows({
  items,
  Button,
  onSelect,
  recent,
  testID,
}: Pick<MenuProps, 'items' | 'Button' | 'recent' | 'testID'> & {
  onSelect?: MenuProps['onSelect'];
}) {
  const palette = resolveChatComposerPalette(useTheme());
  const direction = useDirectionProps();
  const focus = useAccessibilityFocus<ComponentRef<typeof View>>(Boolean(onSelect));
  return (
    <View ref={focus} {...direction} testID={testID} style={{ padding, flexGrow: 1 }}>
      {recent}
      {items.map((item) => {
        const row = (
          <View
            key={item.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              minHeight: rowHeight,
              width: '100%',
              paddingHorizontal: 6,
            }}
          >
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: palette.hover,
              }}
            >
              <item.icon width={23} height={23} fill={item.color ?? palette.text} />
            </View>
            <Text variant="title-3-medium" style={{ flexShrink: 1, color: palette.text }}>
              {item.label}
            </Text>
          </View>
        );
        // Only paint icons and labels in the outgoing clip. A second set of
        // buttons would be reachable by Tab even under a pointerEvents="none" parent.
        return onSelect ? (
          <Button
            key={item.id}
            appearance="plain"
            tone="neutral"
            disabled={item.disabled}
            accessibilityLabel={item.label}
            paddingHorizontal={0}
            style={{
              padding: 0,
              height: 'auto',
              minHeight: rowHeight,
              width: '100%',
              borderRadius: 24,
            }}
            testID={testID && `${testID}-${item.id}`}
            onPress={() => onSelect(item)}
          >
            {row}
          </Button>
        ) : (
          row
        );
      })}
    </View>
  );
}

type Selection = { origin: BottomSheetProps['origin']; label: string };

export function CameraMenu({
  items,
  label,
  testID,
  camera,
  Button,
  BottomSheet,
  onSelect,
  recent,
  style,
}: MenuProps) {
  const { anchorRef, setOpen } = usePopover();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useCssSafeAreaInsets(useSafeAreaInsets());
  const rtl = useIsRtl();
  const palette = resolveChatComposerPalette(useTheme());
  const panel = useRef<LayoutRectangle | null>(null);
  // null is the list already revealed by the reverse transition.
  const [selection, setSelection] = useState<Selection | null>();
  const keyboard = useKeyboardMetrics({ enabled: !selection });
  const [anchor, setAnchor] = useState<LayoutRectangle | null>();
  const [measuredHeight, setMeasuredHeight] = useState<number>();
  useLayoutEffect(() => {
    // On iOS dismissing the keyboard moves the composer without resizing the
    // window. Remeasure its trigger after that move as well as on rotation.
    if (keyboard.visible) Keyboard.dismiss();
    let live = true;
    void measureWindow(anchorRef.current).then((rect) => {
      if (live) setAnchor(rect && rect.x < width && rect.y < height ? rect : null);
    });
    return () => {
      live = false;
    };
  }, [anchorRef, width, height, keyboard.visible]);

  if (selection)
    return (
      <AttachmentCameraSheet
        {...selection}
        camera={camera}
        Button={Button}
        BottomSheet={BottomSheet}
        testID={testID && `${testID}-viewfinder`}
        onDismiss={(back) => (back ? setSelection(null) : setOpen(false))}
      />
    );
  if (anchor === undefined) return null;

  const gutter = 12;
  const bounds = {
    left: insets.left,
    top: insets.top,
    right: width - insets.right,
    bottom: height - insets.bottom,
  };
  const maxHeight = Math.max(1, bounds.bottom - bounds.top - gutter * 2);
  const menuWidth = Math.min(
    Math.max(248, 224 * fontScale),
    Math.max(1, bounds.right - bounds.left - gutter * 2),
  );
  const menuHeight = Math.min(maxHeight, measuredHeight ?? items.length * rowHeight + padding * 2);
  const { left, top } = resolveDropdownPlacement({
    anchor: anchor
      ? {
          left: anchor.x,
          top: anchor.y,
          right: anchor.x + anchor.width,
          bottom: anchor.y + anchor.height,
        }
      : { left: bounds.left, right: bounds.right, top: bounds.bottom, bottom: bounds.bottom },
    bounds,
    size: { width: menuWidth, height: menuHeight },
    gutter,
    offset: anchor ? Math.min(8, 10 - anchor.height) : 8,
    side: 'top',
    align: rtl ? 'end' : 'start',
  });

  function select(item: AttachmentMenuItem) {
    if (item.id !== 'camera') return onSelect(item);
    const frame = panel.current;
    setSelection({
      label: item.label,
      origin: frame
        ? captureSurfaceOrigin(anchorRef, {
            frame,
            radius,
            backgroundColor: palette.surface,
            content: <MenuRows Button={Button} items={items} />,
          })
        : anchorRef,
    });
  }
  return (
    <BottomSheet
      open
      origin={selection === null ? undefined : anchorRef}
      accessibilityLabel={label}
      onDismiss={() => setOpen(false)}
      showHandle={false}
      enablePanDownToClose={false}
      backdrop={{ dimOpacity: 0, blurIntensity: 0 }}
      material="flat"
      transition={{ duration: selection === null ? 0 : 200 }}
      maxHeightRatio={maxHeight / Math.max(1, height)}
      style={[
        {
          left,
          right: width - left - menuWidth,
          bottom: height - top - menuHeight,
          maxWidth: menuWidth,
          borderRadius: radius,
          borderBottomLeftRadius: radius,
          borderBottomRightRadius: radius,
          backgroundColor: palette.surface,
        },
        style,
      ]}
      onLayout={({ nativeEvent: { layout } }) => {
        panel.current = layout;
        setMeasuredHeight(layout.height);
      }}
    >
      <MenuRows Button={Button} onSelect={select} recent={recent} items={items} testID={testID} />
    </BottomSheet>
  );
}
