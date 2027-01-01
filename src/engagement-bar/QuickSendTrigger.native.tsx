import { Pressable } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useRestoreAccessibilityFocus } from '../hooks/use-accessibility-focus';
import { HOLD_MS } from './quick-hold';
import { useQuickSend, type QuickSendProps } from './use-quick-send';

/** Let the scroll view win until the platform recognizes a stationary hold. */
export function QuickSendTrigger(props: QuickSendProps) {
  const { source, active, suppressPress, trigger, panel, open, disabled } = useQuickSend(props);
  useRestoreAccessibilityFocus(!!panel, source);
  const gesture = usePanGesture({
    runOnJS: true,
    enabled: !disabled,
    activateAfterLongPress: HOLD_MS,
    maxPointers: 1,
    onBegin: () => {
      suppressPress(false);
    },
    onActivate: ({ absoluteX, absoluteY }) => {
      open({ x: absoluteX, y: absoluteY });
    },
    onUpdate: ({ absoluteX, absoluteY }) => active.current?.pointer({ x: absoluteX, y: absoluteY }),
    onTouchesDown: ({ numberOfTouches }) => {
      if (numberOfTouches > 1) active.current?.dismiss();
    },
    onDeactivate: ({ absoluteX, absoluteY, canceled }) => {
      if (canceled) active.current?.dismiss();
      else active.current?.pointer({ x: absoluteX, y: absoluteY }, true);
    },
  });
  return (
    <>
      <GestureDetector gesture={gesture} touchAction="pan-y">
        <Pressable {...trigger} />
      </GestureDetector>
      {panel}
    </>
  );
}
