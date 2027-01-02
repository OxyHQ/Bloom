import { useRef } from 'react';
import type { GestureResponderEvent, PointerEvent, ViewProps } from 'react-native';
import { IS_WEB } from '../../styles/platform';

/** One hit surface for cartesian plots. A scrubbable plot also reads a
 * stationary finger on the web and yields a vertical drag to its scroll view. */
export function usePlotPointer(
  track: (x: number, y: number) => void,
  clear: () => void,
  scrub = false,
): ViewProps {
  const pressed = useRef<number | null>(null);
  const move = (event: PointerEvent) => {
    const { offsetX, offsetY, pointerId, pointerType } = event.nativeEvent;
    if (scrub && pointerType === 'touch' && pointerId !== pressed.current) return;
    track(offsetX, offsetY);
  };
  const leave = () => {
    pressed.current = null;
    clear();
  };
  const touch = (event: GestureResponderEvent) =>
    track(event.nativeEvent.locationX, event.nativeEvent.locationY);
  const base = { onPointerMove: move, onPointerLeave: leave };
  if (!IS_WEB) {
    return {
      ...base,
      onStartShouldSetResponder: () => true,
      onMoveShouldSetResponder: () => true,
      onResponderTerminationRequest: () => scrub,
      onResponderGrant: touch,
      onResponderMove: touch,
      onResponderRelease: leave,
      onResponderTerminate: leave,
    };
  }
  if (!scrub) return base;
  const release = (event: PointerEvent) => {
    if (event.nativeEvent.isPrimary !== false) leave();
  };
  return {
    onPointerMove: move,
    onPointerLeave: release,
    onPointerDown: (event) => {
      if (event.nativeEvent.isPrimary === false) return;
      pressed.current = event.nativeEvent.pointerId;
      move(event);
    },
    onPointerUp: (event) => {
      if (event.nativeEvent.isPrimary === false) return;
      if (event.nativeEvent.pointerType !== 'mouse') leave();
      else pressed.current = null;
    },
    onPointerCancel: release,
    onBlur: leave,
  };
}
