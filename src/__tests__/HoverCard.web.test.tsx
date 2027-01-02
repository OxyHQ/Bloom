/**
 * @jest-environment jsdom
 */

/**
 * `HoverCard` on WEB, against the DOM react-native-web really produces: WHEN the
 * card appears (hover intent, keyboard focus, never a touch) and that it stays
 * up while the pointer travels onto it — including onto a `Pressable` inside,
 * which is the hover-lock trap `HoverCardPanel` documents.
 */
import type React from 'react';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { getByText, queryByText } from '@testing-library/dom';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

import { Pressable, Text } from 'react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { PlacementBoundaryContext } from '../overlay/placement-boundary';
import { PortalOutlet, PortalProvider } from '../portal';
import { HoverCardPresence } from '../hover-card/HoverCardPresence';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '../hover-card/HoverCard.web';
import { HOVER_CARD_CLOSE_DELAY, HOVER_CARD_OPEN_DELAY } from '../hover-card/constants';
import { UserHoverCard } from '../user-hover-card';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  jest.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  jest.useRealTimers();
});

function mount(ui: React.ReactElement) {
  act(() => {
    root.render(
      <BloomThemeProvider mode="light" colorPreset="oxy">
        <PortalProvider>
          {ui}
          <PortalOutlet />
        </PortalProvider>
      </BloomThemeProvider>,
    );
  });
}

/** React synthesises `onPointerEnter`/`Leave` from the bubbling over/out pair. */
function pointer(
  type: 'pointerover' | 'pointerout',
  target: Element,
  related: Element,
  pointerType = 'mouse',
) {
  const event = new MouseEvent(type, { bubbles: true, view: window, relatedTarget: related });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  act(() => {
    target.dispatchEvent(event);
  });
}

function advance(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

function PreviewProbe({
  show,
  load,
  release,
}: {
  show?: boolean;
  load: () => void;
  release: () => void;
}) {
  useEffect(() => {
    load();
    return () => {
      release();
    };
  }, [load, release]);
  return show ? (
    <HoverCardContent label="User">
      <Text>Profile card</Text>
    </HoverCardContent>
  ) : null;
}

const onOpenChange = jest.fn();

function card() {
  return (
    <HoverCard onOpenChange={onOpenChange}>
      <HoverCardTrigger testID="trigger">
        <Text>@nate</Text>
      </HoverCardTrigger>
      <HoverCardContent label="Nate">
        <Text>Profile card</Text>
        <Pressable onPress={() => {}}>
          <Text>Follow</Text>
        </Pressable>
      </HoverCardContent>
    </HoverCard>
  );
}

const trigger = () => getByText(container, '@nate').parentElement as HTMLElement;
const isOpen = () => queryByText(document.body, 'Profile card') !== null;

beforeEach(() => onOpenChange.mockClear());

describe('HoverCard (web)', () => {
  it('opens only after the open delay', () => {
    mount(card());
    pointer('pointerover', trigger(), document.body);
    advance(HOVER_CARD_OPEN_DELAY - 50);
    expect(isOpen()).toBe(false);
    advance(100);
    expect(isOpen()).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('does not open when the pointer only passes over the trigger', () => {
    mount(card());
    pointer('pointerover', trigger(), document.body);
    advance(100);
    pointer('pointerout', trigger(), document.body);
    advance(1000);
    expect(isOpen()).toBe(false);
    // Nothing opened, so nothing is reported closed either.
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('ignores a touch pointer', () => {
    mount(card());
    pointer('pointerover', trigger(), document.body, 'touch');
    advance(1000);
    expect(isOpen()).toBe(false);
  });

  it('stays open while the pointer is on the card, including on a Pressable in it', () => {
    mount(card());
    pointer('pointerover', trigger(), document.body);
    advance(HOVER_CARD_OPEN_DELAY);
    expect(isOpen()).toBe(true);

    const follow = getByText(document.body, 'Follow').parentElement as HTMLElement;
    pointer('pointerout', trigger(), follow);
    pointer('pointerover', follow, trigger());
    // Twice: a close would schedule the panel's exit timer, which must also run
    // before "still mounted" means "still open".
    advance(1000);
    advance(1000);
    expect(isOpen()).toBe(true);

    pointer('pointerout', follow, document.body);
    advance(HOVER_CARD_CLOSE_DELAY);
    // The panel's exit runs on a timer scheduled by the close itself.
    advance(1000);
    expect(isOpen()).toBe(false);
  });

  it('retains the original deferred preview through exit and releases it exactly once', () => {
    const acquired = jest.fn(),
      released = jest.fn();
    mount(
      <HoverCard>
        <HoverCardTrigger>
          <Text>@nate</Text>
        </HoverCardTrigger>
        <HoverCardPresence>
          <PreviewProbe show load={acquired} release={released} />
        </HoverCardPresence>
      </HoverCard>,
    );
    expect(acquired).not.toHaveBeenCalled();
    pointer('pointerover', trigger(), document.body);
    advance(HOVER_CARD_OPEN_DELAY);
    expect(acquired).toHaveBeenCalledTimes(1);
    pointer('pointerout', trigger(), document.body);
    advance(HOVER_CARD_CLOSE_DELAY);
    expect(released).not.toHaveBeenCalled();
    expect(isOpen()).toBe(true);
    advance(550);
    expect(released).toHaveBeenCalledTimes(1);
    expect(isOpen()).toBe(false);
  });

  it('drops a still-pending preview without needing the panel to arrive first', () => {
    const pending = jest.fn(),
      release = jest.fn();
    mount(
      <HoverCard>
        <HoverCardTrigger>
          <Text>@nate</Text>
        </HoverCardTrigger>
        <HoverCardPresence>
          <PreviewProbe load={pending} release={release} />
        </HoverCardPresence>
      </HoverCard>,
    );
    pointer('pointerover', trigger(), document.body);
    advance(HOVER_CARD_OPEN_DELAY);
    pointer('pointerout', trigger(), document.body);
    advance(HOVER_CARD_CLOSE_DELAY);
    expect(pending).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('draws the surface once: a UserHoverCard inside paints no border of its own', () => {
    mount(
      <HoverCard defaultOpen>
        <HoverCardTrigger>
          <Text>@nate</Text>
        </HoverCardTrigger>
        <HoverCardContent label="Nate">
          <UserHoverCard displayName="Nate Isern" username="nate" testID="user-card" />
        </HoverCardContent>
      </HoverCard>,
    );
    const userCard = document.querySelector('[data-testid="user-card"]') as HTMLElement;
    expect(userCard).not.toBeNull();
    expect(getComputedStyle(userCard).borderTopWidth).not.toBe('1px');
    expect(getComputedStyle(userCard).paddingTop).not.toBe('15px');
  });
});

describe('linked previews', () => {
  const opened = jest.fn();
  const borrowed = jest.fn();
  const firstColumn = { current: null };
  const otherColumn = { current: null };

  function row(sameColumn = true, showName = true, id = 'profile:nate@one.test') {
    return (
      <>
        <PlacementBoundaryContext.Provider value={firstColumn}>
          <HoverCard groupId="profile:nate@one.test" onOpenChange={opened}>
            <HoverCardTrigger testID="head">
              <Text>Avatar</Text>
            </HoverCardTrigger>
            <HoverCardContent label="Preview">
              <Text>Original</Text>
            </HoverCardContent>
          </HoverCard>
        </PlacementBoundaryContext.Provider>
        {showName ? (
          <PlacementBoundaryContext.Provider value={sameColumn ? firstColumn : otherColumn}>
            <HoverCard groupId={id} onOpenChange={borrowed}>
              <HoverCardTrigger testID="name">
                <Text>Name</Text>
              </HoverCardTrigger>
              <HoverCardContent label="Name">
                <Text>Another</Text>
              </HoverCardContent>
            </HoverCard>
          </PlacementBoundaryContext.Provider>
        ) : null}
      </>
    );
  }
  const anchor = (testId: string) => {
    const target = container.querySelector(`[data-testid="${testId}"]`);
    if (!target) throw Error('Missing anchor');
    return target;
  };
  const preview = () => document.querySelector('[role="dialog"]');
  function move(from: Element, to: Element) {
    pointer('pointerout', from, document.body);
    advance(70);
    pointer('pointerover', to, document.body);
  }
  beforeEach(() => {
    opened.mockClear();
    borrowed.mockClear();
  });

  it('hands over one mounted panel, its description and intent in both directions', () => {
    mount(row());
    const a = anchor('head'),
      b = anchor('name');
    pointer('pointerover', a, document.body);
    advance(HOVER_CARD_OPEN_DELAY);
    const original = preview();
    expect(original?.id).toBeTruthy();
    for (const [from, to] of [
      [a, b],
      [b, a],
      [a, b],
    ] as const) {
      move(from, to);
      expect(from.getAttribute('aria-expanded')).toBe('false');
      expect(from.hasAttribute('aria-describedby')).toBe(false);
      expect(to.getAttribute('aria-expanded')).toBe('true');
      expect(to.getAttribute('aria-describedby')).toBe(original?.id);
      advance(900);
      expect(preview()).toBe(original);
      expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    }
    expect(borrowed).not.toHaveBeenCalled();
    expect(opened.mock.calls).toEqual([[true]]);
    move(b, getByText(document.body, 'Original'));
    advance(900);
    expect(preview()).toBe(original);
    act(() => {
      b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    advance(600);
    expect(preview()).toBeNull();
    expect(b.getAttribute('aria-expanded')).toBe('false');
    expect(opened.mock.calls).toEqual([[true], [false]]);
  });

  it('moves by the inverse placement delta and reverses from the live position', () => {
    mount(row());
    const a = anchor('head'),
      b = anchor('name');
    const box = (x: number) => new DOMRect(x, 90, 40, 40);
    a.getBoundingClientRect = () => box(150);
    b.getBoundingClientRect = () => box(450);
    let visibleOffset = 0;
    const cancel = jest.fn(() => {
      visibleOffset = 0;
    });
    const animate = jest.fn(() => ({ playState: 'running', cancel }));
    const prior = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true });
    try {
      pointer('pointerover', a, document.body);
      advance(HOVER_CARD_OPEN_DELAY);
      const panel = preview();
      if (!panel) throw new Error('missing preview');
      panel.getBoundingClientRect = () => box(visibleOffset);
      move(a, b);
      const options = { duration: 180, easing: 'ease-out' };
      expect(animate).toHaveBeenCalledWith(
        [{ translate: '-300px 0px' }, { translate: '0px 0px' }],
        options,
      );
      visibleOffset = -80;
      move(b, a);
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(animate).toHaveBeenLastCalledWith(
        [{ translate: '220px 0px' }, { translate: '0px 0px' }],
        options,
      );
    } finally {
      if (prior) Object.defineProperty(HTMLElement.prototype, 'animate', prior);
      else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    }
  });

  it.each([
    [false, 'profile:nate@one.test'],
    [true, 'profile:nate@two.test'],
  ] as const)('does not transfer outside the current boundary or identity (%s, %s)', (same, id) => {
    mount(row(same, true, id));
    const a = anchor('head'),
      b = anchor('name');
    pointer('pointerover', a, document.body);
    advance(HOVER_CARD_OPEN_DELAY);
    move(a, b);
    advance(HOVER_CARD_OPEN_DELAY - 5);
    expect(borrowed).not.toHaveBeenCalled();
    expect(opened).toHaveBeenLastCalledWith(false);
    advance(20);
    expect(borrowed.mock.calls).toEqual([[true]]);
    expect(getByText(document.body, 'Another')).toBeTruthy();
  });

  it('cancels a pending preview on press and dismisses one borrowed by a disappearing target', () => {
    mount(row());
    const a = anchor('head'),
      b = anchor('name');
    pointer('pointerover', a, document.body);
    act(() => {
      a.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    });
    advance(900);
    expect(opened).not.toHaveBeenCalled();
    pointer('pointerover', a, document.body);
    advance(HOVER_CARD_OPEN_DELAY);
    move(a, b);
    mount(row(true, false));
    advance(800);
    expect(opened.mock.calls).toEqual([[true], [false]]);
    expect(preview()).toBeNull();
  });
  it('ignores scrolling inside the card but dismisses when the feed scrolls', () => {
    mount(row());
    const a = anchor('head'),
      b = anchor('name');
    pointer('pointerover', a, document.body);
    advance(HOVER_CARD_OPEN_DELAY);
    move(a, b);
    act(() => {
      getByText(document.body, 'Original').dispatchEvent(new Event('scroll'));
    });
    expect(opened.mock.calls).toEqual([[true]]);
    act(() => {
      container.dispatchEvent(new Event('scroll'));
    });
    advance(600);
    expect(opened.mock.calls).toEqual([[true], [false]]);
    expect(preview()).toBeNull();
  });
});
