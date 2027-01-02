import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ComponentRef,
} from 'react';
import {
  findNodeHandle,
  Platform,
  useWindowDimensions,
  type LayoutRectangle,
  type View,
} from 'react-native';
import {
  getScreenKeyboardComponents,
  type ScreenKeyboardComponents,
} from '../screen/keyboard-components';
import { createChatViewport } from './ChatViewportBase';

type AvoidingProps = ComponentPropsWithoutRef<ScreenKeyboardComponents['KeyboardAvoidingView']>;
const MAX_READS = 3;

/**
 * Android can report an empty native view after Yoga already delivered a
 * usable local frame. The controller's automaticOffset accepts that origin
 * and never reads it again until another layout. Keep its animation and feed
 * it the measured translation from parent coordinates to window coordinates.
 */
function AndroidAvoidingView({ enabled = true, ...props }: AvoidingProps) {
  const integration = getScreenKeyboardComponents();
  const { KeyboardAvoidingView, KeyboardControllerNative: controller } = integration;
  const useControllerDimensions = integration.useWindowDimensions ?? useWindowDimensions;
  const { width, height } = useControllerDimensions();
  const target = useRef<ComponentRef<typeof View> | null>(null);
  const layout = useRef<LayoutRectangle | null>(null);
  const revision = useRef(0);
  const retry = useRef<number | null>(null);
  const [offset, setOffset] = useState(0);

  const cancel = useCallback(() => {
    revision.current++;
    if (retry.current !== null) cancelAnimationFrame(retry.current);
    retry.current = null;
  }, []);

  const measure = useCallback(() => {
    cancel();
    const node = target.current;
    const local = layout.current;
    if (!enabled || !node || !local || local.width <= 0 || local.height <= 0) return;
    const version = revision.current;
    const current = () => revision.current === version && target.current === node;
    let attempts = 0;
    const again = () => {
      if (current() && attempts < MAX_READS) retry.current = requestAnimationFrame(read);
    };
    const accept = (rect: LayoutRectangle) => {
      if (!current()) return;
      // Rotation can return a non-empty frame from the previous orientation.
      // Native pixel rounding and Yoga's fractional dimensions can differ.
      const matches =
        rect.width > 0 &&
        rect.height > 0 &&
        Math.abs(rect.width - local.width) <= 1 &&
        Math.abs(rect.height - local.height) <= 1;
      // The controller already adds local.y. A sheet may have both offsets.
      const translation = rect.y - local.y;
      if (matches && Number.isFinite(translation)) setOffset(translation);
      else again();
    };
    function read() {
      if (!current()) return;
      retry.current = null;
      attempts++;
      // Prefer the controller's own window space, including provider margins.
      const tag = controller?.viewPositionInWindow && findNodeHandle(node);
      if (controller?.viewPositionInWindow && tag != null) {
        void controller.viewPositionInWindow(tag).then(accept, again);
      } else {
        node?.measureInWindow?.((x, y, width, height) => accept({ x, y, width, height }));
      }
    }
    read();
  }, [cancel, controller, enabled]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A native window resize can move the viewport without another local layout.
  useLayoutEffect(() => {
    measure();
    return cancel;
  }, [cancel, measure, width, height]);

  return (
    <KeyboardAvoidingView
      {...props}
      ref={target}
      enabled={enabled}
      automaticOffset={false}
      keyboardVerticalOffset={offset}
      onLayout={(event) => {
        layout.current = event.nativeEvent.layout;
        measure();
      }}
      onFocusCapture={measure}
    />
  );
}

const android = { KeyboardAvoidingView: AndroidAvoidingView };
export const ChatViewport = createChatViewport(() =>
  Platform.OS === 'android' ? android : getScreenKeyboardComponents(),
);
