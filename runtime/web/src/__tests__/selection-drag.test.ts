/** @jest-environment jsdom */
import { mount } from '../core';
import { m$onSelectionDrag, m$selectionItem, selectionStarts } from '../selection-drag';

const pointer = (
  target: EventTarget,
  type: string,
  options: MouseEventInit = {},
  pointerId = 7,
) => {
  const event = Object.assign(
    new MouseEvent(type, { bubbles: true, cancelable: true, clientY: 70, ...options }),
    { pointerId, pointerType: 'mouse', isPrimary: pointerId === 7 },
  ) as PointerEvent;
  target.dispatchEvent(event);
  return event;
};

function grid() {
  const row = (key: string) => m$selectionItem(document.createElement('button'), key);
  const a = row('a');
  const b = row('b');
  const c = row('c');
  const list = document.createElement('main');
  list.append(a, b, c);
  const handler = jest.fn();
  const dispose = mount(() => m$onSelectionDrag(list, handler), document.body);
  return { list, a, b, c, handler, dispose };
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  document.body.replaceChildren();
  jest.useRealTimers();
});

test('the host holds the range as rows recycle, then suppresses only the synthetic press', () => {
  const { list, a, b, c, handler, dispose } = grid();
  const previous = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  const hit = jest.fn().mockReturnValueOnce(c).mockReturnValueOnce(c).mockReturnValue(b);
  Object.defineProperty(document, 'elementFromPoint', { value: hit, configurable: true });
  try {
    const start = pointer(a, 'pointerdown');
    expect(selectionStarts.has(start)).toBe(true);
    jest.advanceTimersByTime(450);
    expect(list.hasAttribute('data-selecting-range')).toBe(true);
    a.remove();
    for (const clientY of [210, 220, 160]) pointer(list, 'pointermove', { clientY });
    pointer(list, 'pointerup');
    expect(handler.mock.calls).toEqual([
      ['a', 'began'],
      ['c', 'changed'],
      ['b', 'changed'],
      ['b', 'ended'],
    ]);
    expect(list.hasAttribute('data-selecting-range')).toBe(false);
    expect(pointer(b, 'click', { detail: 1 }).defaultPrevented).toBe(true);
    expect(pointer(b, 'click', { detail: 1 }).defaultPrevented).toBe(false);
  } finally {
    if (previous) Object.defineProperty(document, 'elementFromPoint', previous);
    else Reflect.deleteProperty(document, 'elementFromPoint');
    dispose();
  }
});

test('the original touch target can leave the row when a hold reveals selection controls', () => {
  const { a, list, dispose } = grid();
  const body = document.createElement('span');
  a.append(body);
  const move = () => {
    const event = new Event('touchmove', { bubbles: true, cancelable: true });
    body.dispatchEvent(event);
    return event.defaultPrevented;
  };
  try {
    pointer(body, 'pointerdown');
    expect(move()).toBe(false);
    jest.advanceTimersByTime(450);
    body.remove();
    expect(move()).toBe(true);
    pointer(list, 'pointerup');
    expect(move()).toBe(false);
  } finally {
    dispose();
  }
});

test('scroll, swipe, short tap and another finger before the hold do not start selection', () => {
  const { a, handler, dispose } = grid();
  for (const options of [{ clientX: 14 }, { clientY: 86 }]) {
    pointer(a, 'pointerdown');
    pointer(a, 'pointermove', options);
    jest.advanceTimersByTime(500);
    pointer(a, 'pointerup', options);
  }
  pointer(a, 'pointerdown');
  pointer(a, 'pointerup');
  pointer(a, 'pointerdown');
  pointer(a, 'pointerdown', {}, 8);
  jest.advanceTimersByTime(500);
  expect(handler).not.toHaveBeenCalled();
  dispose();
});

test('cancellation restores the old selection, shift-click extends, and controls retain their press', () => {
  const { a, b, c, handler, dispose } = grid();
  for (const end of ['pointercancel', 'Escape']) {
    pointer(a, 'pointerdown');
    jest.advanceTimersByTime(450);
    if (end === 'Escape') {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: end, cancelable: true }));
    } else pointer(a, end);
    expect(handler).toHaveBeenLastCalledWith('a', 'cancelled');
  }
  pointer(c, 'pointerdown', { shiftKey: true });
  b.setAttribute('aria-haspopup', 'menu');
  expect(selectionStarts.has(pointer(b, 'pointerdown'))).toBe(false);
  jest.advanceTimersByTime(500);
  expect(handler).toHaveBeenCalledTimes(5);
  expect(handler).toHaveBeenLastCalledWith('c', 'extend');
  dispose();
});

test('motion before recognition cannot open a row on release, or swallow the next tap', () => {
  const { a, handler, dispose } = grid();
  try {
    pointer(a, 'pointerdown');
    pointer(a, 'pointermove', { clientY: 96 });
    pointer(a, 'pointerup', { clientY: 96 });
    expect(pointer(a, 'click', { detail: 1 }).defaultPrevented).toBe(true);
    const rect = jest.spyOn(a, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 180, 54));
    pointer(a, 'pointerdown', { clientY: 44 });
    rect.mockReturnValue(new DOMRect(0, 100, 180, 54));
    jest.advanceTimersByTime(450);
    expect(handler).not.toHaveBeenCalled();
    pointer(a, 'pointerup', { clientY: 44 });
    pointer(a, 'pointerdown');
    pointer(a, 'pointerup');
    expect(pointer(a, 'click', { detail: 1 }).defaultPrevented).toBe(false);
  } finally {
    dispose();
  }
});

test('a resting hold stays put, a vertical drag in the side inset follows the last column', () => {
  const { list, a, b, handler, dispose } = grid();
  const previous = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  const hit = jest.fn((x: number, y: number) => (x >= 140 && y > 80 ? b : null));
  Object.defineProperty(document, 'elementFromPoint', { value: hit, configurable: true });
  try {
    const bounds = jest
      .spyOn(list, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 0, 700, 420));
    pointer(a, 'pointerdown', { clientX: 175, clientY: 24 });
    jest.advanceTimersByTime(450);
    pointer(list, 'pointermove', { clientX: 178, clientY: 28 });
    expect(hit).not.toHaveBeenCalled();
    expect(bounds).not.toHaveBeenCalled();
    pointer(list, 'pointermove', { clientX: 44, clientY: 109 });
    pointer(list, 'pointerup');
    expect(bounds).toHaveBeenCalledTimes(1);
    expect(hit.mock.calls).toEqual([
      [44, 109],
      [175, 109],
    ]);
    expect(handler.mock.calls).toEqual([
      ['a', 'began'],
      ['b', 'changed'],
      ['b', 'ended'],
    ]);
  } finally {
    if (previous) Object.defineProperty(document, 'elementFromPoint', previous);
    else Reflect.deleteProperty(document, 'elementFromPoint');
    dispose();
  }
});

test('Escape rolls back a live range before the selection toolbar sees Escape', () => {
  const { a, handler, dispose } = grid();
  const exitSelection = jest.fn();
  document.addEventListener('keydown', exitSelection, true);
  const pressEscape = () =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  try {
    pointer(a, 'pointerdown');
    jest.advanceTimersByTime(450);
    expect(pressEscape()).toBe(false);
    expect(handler.mock.calls).toEqual([
      ['a', 'began'],
      ['a', 'cancelled'],
    ]);
    expect(exitSelection).not.toHaveBeenCalled();
    pointer(a, 'pointerup');
    expect(pressEscape()).toBe(true);
    expect(exitSelection).toHaveBeenCalledTimes(1);
  } finally {
    document.removeEventListener('keydown', exitSelection, true);
    dispose();
  }
});
