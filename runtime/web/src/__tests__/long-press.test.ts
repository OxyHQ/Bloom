/** @jest-environment jsdom */
import { $r, $signal, m$onLongPress, m$onPress, mount, ZStack } from '../index';

function pointer(node: EventTarget, type: string, x = 10) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 5 });
  Object.assign(event, { isPrimary: true, pointerId: 7 });
  node.dispatchEvent(event);
}

const click = (node: EventTarget) =>
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

it('holds once, suppresses the following tap, and cancels on scrolling, touch cancellation and unmount', () => {
  jest.useFakeTimers();
  const host = document.body.appendChild(document.createElement('div'));
  const open = jest.fn();
  const hold = jest.fn();
  const [handler, setHandler] = $signal<(() => void) | undefined>(undefined);
  const remove = mount(
    () =>
      m$onPress(
        m$onLongPress(
          ZStack(),
          $r(() => handler()),
        ),
        open,
      ),
    host,
  );
  const map = host.firstElementChild!;
  try {
    pointer(map, 'pointerdown');
    jest.advanceTimersByTime(550);
    pointer(map, 'pointerup');
    expect(map.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }))).toBe(
      true,
    );
    click(map);
    expect(open).toHaveBeenCalledTimes(1);
    setHandler(hold);
    pointer(map, 'pointerdown');
    jest.advanceTimersByTime(550);
    pointer(map, 'pointerup');
    expect(map.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }))).toBe(
      false,
    );
    click(map);
    expect(hold).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
    pointer(map, 'pointerdown');
    pointer(map, 'pointermove', 40);
    jest.advanceTimersByTime(550);
    pointer(map, 'pointerup');
    pointer(map, 'pointerdown');
    pointer(map, 'pointercancel');
    jest.advanceTimersByTime(550);
    expect(hold).toHaveBeenCalledTimes(1);
    pointer(map, 'pointerdown');
    pointer(map, 'pointerup');
    click(map);
    expect(open).toHaveBeenCalledTimes(2);
    pointer(map, 'pointerdown');
    remove();
    jest.advanceTimersByTime(550);
    expect(hold).toHaveBeenCalledTimes(1);
  } finally {
    host.remove();
    jest.useRealTimers();
  }
});

it('opens only the innermost enabled hold when controls are nested', () => {
  jest.useFakeTimers();
  const host = document.body.appendChild(document.createElement('div'));
  const outer = jest.fn();
  const inner = jest.fn();
  const remove = mount(() => {
    const root = m$onLongPress(ZStack(), outer);
    root.append(m$onLongPress(ZStack(), inner));
    return root;
  }, host);
  try {
    const child = host.firstElementChild!.firstElementChild!;
    pointer(child, 'pointerdown');
    jest.advanceTimersByTime(550);
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  } finally {
    remove();
    host.remove();
    jest.useRealTimers();
  }
});

it("takes a mouse's right click as the hold, once, and only for the innermost", () => {
  const host = document.body.appendChild(document.createElement('div'));
  const outer = jest.fn();
  const inner = jest.fn();
  const remove = mount(() => {
    const root = m$onLongPress(ZStack(), outer);
    root.append(m$onLongPress(ZStack(), inner));
    return root;
  }, host);
  try {
    const child = host.firstElementChild!.firstElementChild!;
    const event = new Event('contextmenu', { bubbles: true, cancelable: true });
    child.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    // A touch browser's own contextmenu after its long press is not a second run.
    const touch = new Event('contextmenu', { bubbles: true, cancelable: true });
    Object.defineProperty(touch, 'pointerType', { value: 'touch' });
    child.dispatchEvent(touch);
    expect(inner).toHaveBeenCalledTimes(1);
  } finally {
    remove();
    host.remove();
  }
});
