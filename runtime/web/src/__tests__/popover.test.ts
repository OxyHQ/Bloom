/** @jest-environment jsdom */
// `.popover($open, Popover { … })` on the DOM (`popover.ts`): its binding alone presents it, a press outside and Escape write it false, a press
// on its view leaves it open, it never takes focus from the text field it hangs from, and it is placed against `.side` of the view, as wide
// as the view, flipped when there is no room.

import {
  $signal,
  m$alignOffset,
  m$frame,
  m$label,
  m$popover,
  m$side,
  m$sideOffset,
  m$testID,
  Popover,
  Text,
} from '../index';
import { root } from '../reactive';

const panels = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.bl-popover')).filter(
    (p) => !p.classList.contains('bl-floating-out'),
  );
const flush = async () => {
  jest.advanceTimersByTime(1);
  await Promise.resolve();
};

/** The anchor's box, by test: a text area 300 wide, at 100 across and `anchorTop` down. */
let anchorTop = 500;

beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML = '';
  anchorTop = 500;
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: 1000,
  });
  Object.defineProperty(document.documentElement, 'clientHeight', {
    configurable: true,
    value: 800,
  });
  Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    value(this: Element) {
      const anchored = this.localName === 'textarea';
      const [left, top, width, height] = anchored ? [100, anchorTop, 300, 60] : [0, 0, 0, 0];
      return {
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        x: left,
        y: top,
        toJSON() {},
      };
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 300 });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 120 });
});
afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  document.body.innerHTML = '';
});

function mount(side: 'top' | 'bottom' = 'top', chain = (p: HTMLElement) => p) {
  const [open, setOpen] = $signal(false);
  const field = document.createElement('textarea');
  let dispose = () => {};
  root((stop) => {
    dispose = stop;
    m$popover(
      field,
      [open, setOpen] as const,
      chain(m$sideOffset(m$side(Popover(Text('@ada'), Text('@alan')), side), 'xs')),
    );
  });
  document.body.append(field);
  return { field, open, setOpen, dispose };
}

test('the binding presents it and takes it down', async () => {
  const { setOpen } = mount();
  expect(panels()).toHaveLength(0);
  setOpen(true);
  await flush();
  expect(panels()).toHaveLength(1);
  expect(panels()[0].textContent).toContain('@ada');
  setOpen(false);
  await flush();
  expect(panels()).toHaveLength(0);
});

test('it hangs over its view on `.side(.top)`, as wide as its content, `.sideOffset` away', async () => {
  const { setOpen } = mount('top');
  setOpen(true);
  await flush();
  const panel = panels()[0];
  // Its content's width (SwiftUI's popover), never the view's: a picker or a card wider than its trigger is not cut off at it.
  expect(panel.style.width).toBe('');
  expect(panel.style.left).toBe('100px');
  // Over the view: it hangs from its bottom edge, `xs` (4) above the view's top (800 - 500 + 4).
  expect(panel.style.bottom).toBe('304px');
  expect(panel.style.top).toBe('');
});

test('it flips under its view when there is no room over it', async () => {
  anchorTop = 40;
  const { setOpen } = mount('top');
  setOpen(true);
  await flush();
  const panel = panels()[0];
  expect(panel.style.top).toBe('104px');
  expect(panel.style.bottom).toBe('');
});

test('a press outside writes the binding false; a press on its view leaves it open', async () => {
  const { field, open, setOpen } = mount();
  setOpen(true);
  await flush();
  field.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(open()).toBe(true);
  const outside = document.createElement('div');
  document.body.append(outside);
  outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(open()).toBe(false);
});

test('Escape writes the binding false', async () => {
  const { field, open, setOpen } = mount();
  setOpen(true);
  await flush();
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(open()).toBe(false);
});

test('the text field keeps its focus: opening takes none, Tab is not taken, a press on a row is not a focus change', async () => {
  const { field, open, setOpen } = mount();
  field.focus();
  setOpen(true);
  await flush();
  expect(document.activeElement).toBe(field);
  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  field.dispatchEvent(tab);
  expect(tab.defaultPrevented).toBe(false);
  expect(open()).toBe(true);
  const row = panels()[0].querySelector('.bl-popover-content > *') as HTMLElement;
  const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  row.dispatchEvent(press);
  expect(press.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(field);
});

test("`.frame(width: .full)`: as wide as the view it hangs from (a select's list under its field)", async () => {
  const { setOpen } = mount('bottom', (p) => m$frame(p, { width: 'full' }) as HTMLElement);
  setOpen(true);
  await flush();
  const panel = panels()[0];
  expect(panel.style.width).toBe('300px');
});

test('its label, test id, offset along the view and own width', async () => {
  const { setOpen } = mount(
    'bottom',
    (p) =>
      m$frame(m$testID(m$label(m$alignOffset(p, 'sm'), 'Suggestions'), 'mentions'), {
        width: 200,
      }) as HTMLElement,
  );
  setOpen(true);
  await flush();
  const panel = panels()[0];
  expect(panel.getAttribute('aria-label')).toBe('Suggestions');
  expect(panel.getAttribute('data-testid')).toBe('mentions');
  expect(panel.getAttribute('role')).toBe('dialog');
  // Its own width: not the view's.
  expect(panel.style.width).toBe('200px');
  // Under the view, shifted `sm` (8) along it.
  expect(panel.style.top).toBe('564px');
  expect(panel.style.left).toBe('108px');
});

test('the view going away takes it down and leaves its binding as it is', async () => {
  const { open, setOpen, dispose } = mount();
  setOpen(true);
  await flush();
  dispose();
  expect(panels()).toHaveLength(0);
  expect(open()).toBe(true);
});

test('an alignment that changes while it is shown places it again, and one set with its binding is never a step behind', async () => {
  // A panel 200 wide on the 300 wide view at 100: at its start 100, its centre 150, its end 200.
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 200 });
  const [align, setAlign] = $signal<string>('start');
  const [open, setOpen] = $signal(false);
  const field = document.createElement('textarea');
  root(() => {
    m$popover(
      field,
      [open, setOpen] as const,
      m$frame(m$side(Popover(Text('@ada')), 'bottom', align), { width: 200 }) as HTMLElement,
    );
  });
  document.body.append(field);
  // Opened and aligned to the view's end in one update: at its end, never first at its start.
  setAlign('end');
  setOpen(true);
  await flush();
  expect(panels()[0].style.left).toBe('200px');
  // Moved to the centre while shown: placed again.
  setAlign('center');
  await flush();
  expect(panels()[0].style.left).toBe('150px');
});
