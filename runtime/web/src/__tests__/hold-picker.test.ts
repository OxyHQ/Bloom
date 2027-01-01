/** @jest-environment jsdom */
import { Button, HoldOption, HoldPicker, mount, Text } from '../index';

const dialog = () => document.querySelector<HTMLElement>('.bl-hold-tray');
const pointer = (node: EventTarget, type: string, x = 4, primary = true) => {
  const event = new MouseEvent(type, {
    bubbles: true,
    clientX: x,
    clientY: 4,
    buttons: type === 'pointerup' ? 0 : 1,
  });
  Object.assign(event, { isPrimary: primary, pointerId: primary ? 9 : 11 });
  node.dispatchEvent(event);
};
const key = (node: EventTarget, key: string, shiftKey = false) => {
  node.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, shiftKey }),
  );
};
const click = (node: EventTarget) =>
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

let target: HTMLElement | null;
const oldHit = document.elementFromPoint;
let remove: () => void;

function setup() {
  jest.useFakeTimers();
  target = null;
  document.elementFromPoint = () => target;
  const host = document.body.appendChild(document.createElement('main'));
  const tap = jest.fn();
  const first = jest.fn();
  const second = jest.fn();
  const tray = jest.fn(() => {
    const row = document.createElement('div');
    row.append(HoldOption(Text('A'), 'Aria', first), HoldOption(Text('N'), 'Nina', second));
    return row;
  });
  remove = mount(() => HoldPicker(Button(Text('Plane')), 'Send', tap, tray), host);
  const trigger = host.querySelector('button')!;
  trigger.getBoundingClientRect = () => new DOMRect(0, 0, 48, 48);
  const hold = () => {
    pointer(trigger, 'pointerdown');
    jest.advanceTimersByTime(550);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    return dialog()!.querySelectorAll('button');
  };
  return { trigger, hold, tray, tap, first, second };
}

afterEach(() => {
  remove();
  document.body.replaceChildren();
  document.elementFromPoint = oldHit;
  jest.useRealTimers();
});

it('loads nothing on a tap, scroll or interrupted hold', () => {
  const { trigger, tap, tray } = setup();
  click(trigger);
  expect(tap).toHaveBeenCalledTimes(1);
  pointer(trigger, 'pointerdown');
  pointer(trigger, 'pointermove', 60);
  jest.advanceTimersByTime(550);
  pointer(trigger, 'pointercancel');
  pointer(trigger, 'pointerdown');
  pointer(trigger, 'pointercancel');
  jest.advanceTimersByTime(550);
  expect(tray).not.toHaveBeenCalled();
  expect(dialog()).toBeNull();
});

it('follows a finger and sends once, with no trailing compatibility click', () => {
  const { trigger, tap, first, second, hold } = setup();
  const options = hold();
  target = options[0]!;
  pointer(document, 'pointermove', 75);
  expect(target.hasAttribute('data-aimed')).toBe(true);
  target = options[1]!;
  pointer(document, 'pointermove', 128);
  expect(options[0]!.hasAttribute('data-aimed')).toBe(false);
  pointer(document, 'pointerup', 128);
  click(trigger);
  click(options[1]!);
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
  expect(tap).not.toHaveBeenCalled();
  expect(dialog()).toBeNull();
});

it('lifting at the trigger keeps the tray for a deliberate second press', () => {
  const { trigger, tap, hold, first } = setup();
  const options = hold();
  pointer(trigger, 'pointerup');
  click(trigger);
  expect(tap).not.toHaveBeenCalled();
  expect(dialog()).not.toBeNull();
  click(options[0]!);
  expect(first).toHaveBeenCalledTimes(1);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});

it.each(['outside', 'changed', 'cancel', 'pinch', 'late', 'blur'])(
  'never sends on a %s release',
  (reason) => {
    const { hold, first, second, tap } = setup();
    const options = hold();
    target = options[0]!;
    if (reason !== 'late') pointer(document, 'pointermove', 75);
    if (reason === 'outside') target = null;
    if (reason === 'changed') target = options[1]!;
    if (reason === 'cancel') pointer(document, 'pointercancel');
    if (reason === 'pinch') pointer(document, 'pointerdown', 80, false);
    if (reason === 'blur') window.dispatchEvent(new Event('blur'));
    pointer(document, 'pointerup', 75);
    expect(dialog()).toBeNull();
    for (const action of [first, second, tap]) expect(action).not.toHaveBeenCalled();
  },
);

it('names the choices, traverses them by keyboard, restores focus and disposes with the trigger', () => {
  const { trigger, first, second, tray } = setup();
  trigger.focus();
  key(trigger, 'F10', true);
  expect(dialog()?.getAttribute('role')).toBe('dialog');
  const choices = dialog()!.querySelectorAll('button');
  expect(choices[0]!.getAttribute('aria-label')).toBe('Aria');
  key(dialog()!, 'Home');
  key(dialog()!, 'ArrowRight');
  expect(document.activeElement).toBe(choices[1]);
  key(dialog()!, 'Escape');
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(trigger);
  trigger.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  expect(tray).toHaveBeenCalledTimes(2);
  remove();
  remove = () => {};
  expect(dialog()).toBeNull();
  expect(first).not.toHaveBeenCalled();
  expect(second).not.toHaveBeenCalled();
});
