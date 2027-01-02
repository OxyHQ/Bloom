import { useLayoutEffect, useRef } from 'react';
import { Pressable } from 'react-native';
import type { PointerEvent, KeyDownEvent } from 'react-native';
import { HOLD_MS, moved, type QuickHold } from './quick-hold';
import { useQuickSend, type QuickSendProps } from './use-quick-send';

const point = (event: { clientX: number; clientY: number }) => ({
  x: event.clientX,
  y: event.clientY,
});

/** Capture begins only after recognition. Scrolling, a second contact or a
 * canceled pointer can win the first half-second without opening anything. */
export function QuickSendTrigger(props: QuickSendProps) {
  const { active, suppressPress, trigger, panel, open, disabled } = useQuickSend(props);
  const pending = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => pending.current?.(), []);

  function start(event: PointerEvent) {
    const { button, isPrimary, pointerId } = event.nativeEvent;
    if (disabled || button !== 0 || isPrimary === false || active.current) return;
    const source = event.currentTarget as unknown as HTMLElement;
    const owner = source.ownerDocument;
    const win = owner.defaultView;
    if (!win) return;
    pending.current?.();
    suppressPress(false);
    const origin = point(event.nativeEvent);
    const controller = new AbortController();
    const listen = { capture: true, signal: controller.signal };
    let hold: QuickHold | undefined;
    const timer = setTimeout(() => {
      if (!source.isConnected) {
        cancel();
        return;
      }
      if (source.hasPointerCapture?.(pointerId) === false) {
        try {
          source.setPointerCapture(pointerId);
        } catch {
          cancel();
          return;
        }
      }
      hold = open(origin);
      if (!hold) {
        cancel();
        return;
      }
      hold.signal.addEventListener('abort', clear, { once: true });
    }, HOLD_MS);
    function blockScroll(e: TouchEvent) {
      if (hold && e.cancelable) e.preventDefault();
    }
    function clear() {
      clearTimeout(timer);
      pending.current = null;
      hold?.signal.removeEventListener('abort', clear);
      controller.abort();
    }
    function cancel() {
      suppressPress(true);
      clear();
      hold?.dismiss();
    }
    function move(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointerId) return;
      if (hold) hold.pointer(point(e));
      else if (moved(origin, point(e))) cancel();
    }
    function end(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointerId) return;
      clear();
      if (hold) {
        // Chrome synthesizes a fresh click under a lifted touch. That can hit
        // the backdrop or a different control after a successful dismissal.
        if (e.pointerType === 'touch') {
          const consume = (event: TouchEvent) => event.preventDefault();
          owner.addEventListener('touchend', consume, {
            capture: true,
            once: true,
            passive: false,
          });
          win?.setTimeout(() => owner.removeEventListener('touchend', consume, true), 0);
        }
        hold.pointer(point(e), true);
      } else if (moved(origin, point(e))) suppressPress(true);
    }
    pending.current = cancel;
    owner.addEventListener('touchmove', blockScroll, { ...listen, passive: false });
    owner.addEventListener('pointerdown', cancel, listen);
    owner.addEventListener('pointermove', move, listen);
    owner.addEventListener('pointerup', end, listen);
    owner.addEventListener('pointercancel', cancel, listen);
    owner.addEventListener('scroll', cancel, listen);
    win.addEventListener('blur', cancel, { signal: controller.signal });
  }

  const handlers = {
    'aria-haspopup': panel ? ('dialog' as const) : (trigger['aria-haspopup'] ?? 'dialog'),
    onPointerDown: start,
    onContextMenu: (event: React.SyntheticEvent) => {
      if (pending.current || active.current) event.preventDefault();
    },
    onKeyDown: (event: KeyDownEvent) => {
      // A composed menu trigger already handles ArrowUp on its anchor.
      // Shift+F10 and ContextMenu still reach the recipient picker.
      if (event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.repeat)
        return;
      const { key, shiftKey } = event.nativeEvent;
      if (key === 'Enter' || key === ' ') suppressPress(false);
      if (disabled || !(key === 'ArrowUp' || key === 'ContextMenu' || (key === 'F10' && shiftKey)))
        return;
      event.preventDefault();
      event.stopPropagation();
      open();
    },
  };
  return (
    <>
      <Pressable {...trigger} {...handlers} />
      {panel}
    </>
  );
}
