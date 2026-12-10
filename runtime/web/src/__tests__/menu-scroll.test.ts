/** @jest-environment jsdom */
// A menu never takes the scroll from what is under it. The anchored surface (`floating.ts`: Menu, ContextMenu and a select's list) is not modal: no layer
// over the page catches the wheel or a touch (the page under a catcher that is `position: fixed; inset: 0` cannot scroll when its scroller is a panel's column,
// the wheel's target being the catcher), no `inert`, no lock on the body (a dialog's, `overlay.ts`). A press outside closes it, and its click goes no further.
// The panel stays attached to its anchor, placed again once a frame while anything scrolls. The same in every host: the document, a Deck panel's column, a
// bounded column (the compact shell's).

import {
  Button,
  DeckPanel,
  Dialog,
  Item,
  Menu,
  m$presented,
  mount,
  ScrollView,
  $signal,
  Text,
  VStack,
} from '../index';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Child } from '../core';

const HOSTS: Record<string, (menu: Child, scroller: { el?: HTMLElement }) => Child> = {
  'the document': (menu) => VStack(menu),
  "a Deck panel's column": (menu) => DeckPanel(ScrollView(menu)),
  "the compact shell's column": (menu) => VStack(ScrollView(menu)),
};

const panel = () => document.querySelector<HTMLElement>('[role=menu]:not(.bl-floating-out)');
const press = (target: Element) => {
  target.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
};
const click = (target: Element) =>
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const frame = () => jest.advanceTimersByTime(32);

let top = 100;
beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML = '';
  document.body.removeAttribute('style');
  top = 100;
  // jsdom lays nothing out: a viewport for the panel to be placed in.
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
      const anchored = this.classList.contains('bl-menu-trigger');
      const y = anchored ? top : 0;
      return {
        left: 40,
        top: y,
        width: 36,
        height: 36,
        right: 76,
        bottom: y + 36,
        x: 40,
        y,
        toJSON() {},
      };
    },
  });
});
afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

describe.each(Object.entries(HOSTS))('a menu in %s', (_name, hostOf) => {
  function build() {
    const behind = document.createElement('button');
    let pressed = 0;
    behind.addEventListener('click', () => (pressed += 1));
    document.body.appendChild(behind);
    const root = document.createElement('div');
    document.body.appendChild(root);
    const dispose = mount(
      () => hostOf(Menu(Button(Text('More')), Item('Copy link'), Item('Pin')), {}) as never,
      root,
    );
    const trigger = root.querySelector<HTMLElement>('.bl-menu-trigger button')!;
    const scroller = (root.querySelector('.bl-scroll') as HTMLElement | null) ?? root;
    trigger.click();
    return { behind, root, trigger, scroller, pressed: () => pressed, dispose };
  }

  test('lays nothing over the page: no catcher layer, no inert, no lock on the body', () => {
    const { root, scroller, dispose } = build();
    expect(panel()).not.toBeNull();
    expect(document.querySelector('.bl-floating-backdrop')).toBeNull();
    // The panel is the one thing the menu adds to the document.
    const added = [...document.body.children].filter(
      (c) => !c.contains(root) && c.tagName === 'DIV',
    );
    expect(added).toEqual([panel()]);
    expect(root.hasAttribute('inert')).toBe(false);
    expect(root.hasAttribute('aria-hidden')).toBe(false);
    expect(document.body.style.overflow).not.toBe('hidden');
    expect(document.body.style.paddingRight).toBe('');
    // Nothing prevents the wheel or a touch drag on the scroller under it.
    for (const type of ['wheel', 'touchstart', 'touchmove'])
      expect(scroller.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }))).toBe(
        true,
      );
    expect(panel()).not.toBeNull();
    dispose();
  });

  test('the panel follows its anchor as the page scrolls, once a frame, and stays open', () => {
    const { trigger, scroller, dispose } = build();
    const before = panel()!.style.top;
    top = 40;
    for (let i = 0; i < 5; i++) scroller.dispatchEvent(new Event('scroll'));
    expect(panel()!.style.top).toBe(before);
    frame();
    // It grows out of its trigger: its top is the trigger's, wherever the scroll took it.
    expect(panel()!.style.top).toBe('40px');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    // The panel's own list scrolling moves nothing it is placed against.
    top = 10;
    panel()!.querySelector('.bl-menu-list')!.dispatchEvent(new Event('scroll'));
    frame();
    expect(panel()!.style.top).toBe('40px');
    dispose();
  });

  test('a press outside closes it and its click reaches nothing; a press inside does not close it', () => {
    const { behind, trigger, pressed, dispose } = build();
    press(panel()!.querySelector('.bl-menu-item')!);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    press(behind);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    click(behind);
    expect(pressed()).toBe(0);
    // The guard is spent: the next press and click are the page's.
    press(behind);
    click(behind);
    expect(pressed()).toBe(1);
    dispose();
  });

  test('a touch that turns into a scroll closes it, and the next tap is not swallowed', () => {
    const { behind, trigger, pressed, scroller, dispose } = build();
    press(scroller);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    // No click followed (the browser scrolled): the next press releases the guard.
    press(behind);
    click(behind);
    expect(pressed()).toBe(1);
    dispose();
  });

  test('a press on the trigger closes it (and does not open it again); Escape closes it', () => {
    const { trigger, dispose } = build();
    press(trigger);
    click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    trigger.click();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    dispose();
  });
});

describe('a dialog is modal', () => {
  test('it locks the page and makes it inert; a menu in it does not lock more, and a press outside the menu closes the menu alone', () => {
    const [shown, setShown] = $signal(true);
    const root = document.createElement('div');
    document.body.appendChild(root);
    const dispose = mount(
      () =>
        m$presented(Dialog(Menu(Button(Text('Actions')), Item('One'))), [shown, setShown]) as never,
      root,
    );
    const dialog = document.querySelector<HTMLElement>('[role=dialog]')!;
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(root.hasAttribute('inert')).toBe(true);
    dialog.querySelector<HTMLElement>('.bl-menu-trigger button')!.click();
    expect(panel()).not.toBeNull();
    expect(document.querySelector('.bl-floating-backdrop')).toBeNull();
    expect(document.documentElement.style.overflow).toBe('hidden');
    // The dialog's own backdrop, pressed outside the menu: the menu closes, the dialog stays.
    const backdrop = document.querySelector<HTMLElement>('.bl-dialog-backdrop')!;
    press(backdrop);
    click(backdrop);
    expect(panel()).toBeNull();
    expect(shown()).toBe(true);
    expect(document.documentElement.style.overflow).toBe('hidden');
    // Once the menu is gone the backdrop dismisses the dialog and releases the page.
    press(backdrop);
    click(backdrop);
    expect(shown()).toBe(false);
    jest.runAllTimers();
    expect(document.documentElement.style.overflow).not.toBe('hidden');
    expect(root.hasAttribute('inert')).toBe(false);
    dispose();
  });
});

describe('the stylesheet', () => {
  test('has no full-screen layer for an anchored surface: its rules are the panel and its motion', () => {
    const css = ['floating.css', 'menu.css', 'nodes.css']
      .map((file) => readFileSync(join(__dirname, '..', file), 'utf8'))
      .join('\n');
    expect(css).not.toMatch(/floating-backdrop/);
    // The only `position: fixed` rule of the floating family is the panel itself.
    const floating = readFileSync(join(__dirname, '..', 'floating.css'), 'utf8');
    expect(floating.match(/position:\s*fixed/g)).toHaveLength(1);
    expect(floating).not.toMatch(/inset:\s*0/);
  });
});
