/** @jest-environment jsdom */
// The nodes a whole app asks of the DOM: a scroll area, a gradient, tabs, the AI chat's turns, a context menu, the ambient field and the
// welcome deck, and a ZStack's alignment.

import {
  $r,
  $signal,
  AiChatAssistantMessage,
  AiChatMessageLine,
  AiChatUserMessage,
  AmbientField,
  Button,
  ContextMenu,
  EmptyView,
  Image,
  Item,
  LinearGradient,
  m$alignment,
  m$axis,
  m$count,
  m$disabled,
  m$icon,
  m$pressOpenTab,
  m$scrollbar,
  m$style,
  mount,
  ScrollArea,
  SuggestionStack,
  TabItem,
  Tabs,
  Text,
  ZStack,
} from '../index';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ambientLevel, deckWheelTarget } from '../app-nodes';

const host = () => {
  const e = document.createElement('div');
  document.body.appendChild(e);
  return e;
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));

describe('ScrollArea', () => {
  it('is the scroll region, a row across and without its bar when asked', () => {
    const h = host();
    mount(
      (() => m$scrollbar(m$axis(ScrollArea(Text('a'), Text('b')), 'horizontal'), 'never')) as never,
      h,
    );
    const area = h.querySelector('.bl-scroll.bl-scroll-area') as HTMLElement;
    expect(area.children).toHaveLength(2);
    expect(area.classList.contains('bl-scroll-area-horizontal')).toBe(true);
    // The stylesheet draws the bar, or not, from this attribute (page.css).
    expect(area.getAttribute('data-scrollbar')).toBe('never');
  });

  it('offers a grab only while a horizontal strip overflows and leaves taps and keyboard clicks alone', () => {
    const h = host();
    mount((() => m$axis(ScrollArea(Text('photo')), 'horizontal')) as never, h);
    const strip = h.querySelector<HTMLElement>('.bl-scroll-area')!;
    const card = strip.firstElementChild!;
    let content = 260;
    Object.defineProperties(strip, {
      scrollWidth: { get: () => content },
      clientWidth: { value: 260 },
    });
    const click = jest.fn();
    card.addEventListener('click', click);
    const tap = (detail: number) =>
      card.dispatchEvent(new MouseEvent('click', { detail, bubbles: true, cancelable: true }));
    strip.dispatchEvent(new Event('pointerenter'));
    expect(strip.dataset.blDragScroll).toBeUndefined();
    expect(tap(1)).toBe(true);
    content = 420;
    strip.dispatchEvent(new Event('pointerenter'));
    expect(strip.dataset.blDragScroll).toBe('grab');
    card.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 90 }));
    expect(strip.dataset.blDragScroll).toBe('grabbing');
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 50 }));
    expect(strip.scrollLeft).toBe(40);
    window.dispatchEvent(new MouseEvent('mouseup'));
    expect(strip.dataset.blDragScroll).toBe('grab');
    expect(tap(1)).toBe(false);
    expect(tap(0)).toBe(true);
    expect(click).toHaveBeenCalledTimes(2);
    content = 200;
    strip.dispatchEvent(new Event('pointerenter'));
    expect(strip.dataset.blDragScroll).toBeUndefined();
  });
});

describe('LinearGradient', () => {
  it('runs from the start anchor to the end one through its colours', () => {
    const h = host();
    mount((() => LinearGradient(['clear', 'black'], 'top', 'bottom')) as never, h);
    const layer = h.querySelector('.bl-gradient') as HTMLElement;
    expect(layer.style.backgroundImage).toBe('linear-gradient(180deg, transparent, #000)');
  });

  it('turns a role with an opacity into a mix of it', () => {
    const h = host();
    mount(
      (() => LinearGradient(['background/60', 'background'], 'leading', 'trailing')) as never,
      h,
    );
    expect((h.querySelector('.bl-gradient') as HTMLElement).style.backgroundImage).toContain(
      '90deg',
    );
  });
});

describe('Tabs', () => {
  it('marks the chosen tab, chooses on a press and counts', async () => {
    const [chosen, choose] = $signal('a');
    const h = host();
    mount(
      (() =>
        m$style(
          Tabs(
            [$r(() => chosen()) as never, choose as never],
            m$count(TabItem('a', 'All'), 3),
            TabItem('b', 'Unread'),
          ),
          'pill',
        )) as never,
      h,
    );
    await settle();
    const tabs = h.querySelectorAll<HTMLElement>('.bl-tabitem');
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    expect(tabs[0]?.querySelector('.bl-tabitem-count')?.textContent).toBe('3');
    expect(h.querySelector('.bl-tabs')?.classList.contains('bl-tabs-pill')).toBe(true);
    tabs[1]?.click();
    await settle();
    // The tab pressed is marked before the app has it, and the app has it once that is painted.
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('false');
    expect(chosen()).toBe('a');
    await painted();
    expect(chosen()).toBe('b');
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');
  });

  it('reselects on a press of the open tab with `.pressOpenTab(.reselect)`, never telling the app its value again', async () => {
    const [chosen, set] = $signal('a');
    const told: string[] = [];
    const choose = (id: string) => {
      told.push(id);
      set(id);
    };
    const h = host();
    mount(
      (() =>
        m$pressOpenTab(
          Tabs(
            [$r(() => chosen()) as never, choose as never],
            TabItem('a', 'All'),
            TabItem('b', 'Unread'),
          ),
          'reselect',
        )) as never,
      h,
    );
    await settle();
    const tabs = h.querySelectorAll<HTMLElement>('.bl-tabitem');
    tabs[0]?.click();
    await painted();
    expect(told).toEqual([]);
    tabs[1]?.click();
    await painted();
    expect(told).toEqual(['b']);
    tabs[1]?.click();
    await painted();
    expect(told).toEqual(['b']);
  });

  it("holds no glyph until it has one: a text tab's label is its first child, so it keeps no gap before it", () => {
    const plain = TabItem('a', 'All');
    expect(plain.querySelector('.bl-tabitem-icon')).toBeNull();
    expect(plain.firstElementChild?.className).toBe('bl-tabitem-label');
    const drawn = m$icon(TabItem('b', 'Media'), 'M0 0h24v24H0z');
    expect(drawn.firstElementChild?.className).toBe('bl-tabitem-icon');
    expect(drawn.querySelector('.bl-tabitem-icon svg')).not.toBeNull();
  });
});

describe('the AI chat turns', () => {
  it('draws what the person wrote on a card at the end, and the reply in the page', () => {
    const h = host();
    mount(
      (() =>
        ZStack(
          AiChatUserMessage(AiChatMessageLine('hello'), { animate: false }),
          AiChatAssistantMessage(AiChatMessageLine('hi there'), { animate: true }),
        )) as never,
      h,
    );
    const user = h.querySelector('.bl-chat-user') as HTMLElement;
    expect(user.querySelector('.bl-chat-user-card .bl-chat-line-text')?.textContent).toBe('hello');
    expect(user.classList.contains('bl-chat-reveal')).toBe(false);
    const reply = h.querySelector('.bl-chat-assistant') as HTMLElement;
    expect(reply.textContent).toBe('hi there');
    expect(reply.classList.contains('bl-chat-reveal')).toBe(true);
  });
});

describe('ContextMenu', () => {
  it.each(['F10', 'ContextMenu'])(
    'keeps the row as the only tab stop and returns focus after %s',
    (key) => {
      const h = host();
      const remove = mount(() => ContextMenu(Button(Text('Open row')), Item('Copy')), h);
      try {
        const row = h.querySelector('button') as HTMLButtonElement;
        const anchor = h.querySelector('.bl-context-anchor') as HTMLElement;
        expect(anchor.tabIndex).toBe(-1);
        expect(anchor.hasAttribute('role')).toBe(false);
        expect(h.querySelectorAll('button,[tabindex="0"]')).toHaveLength(1);
        row.setAttribute('aria-expanded', 'false');
        const press = jest.fn();
        row.addEventListener('click', press);
        row.focus();
        const event = new KeyboardEvent('keydown', {
          key,
          shiftKey: key === 'F10',
          bubbles: true,
          cancelable: true,
        });
        row.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(document.activeElement?.textContent).toBe('Copy');
        expect(row.getAttribute('aria-expanded')).toBe('false');
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
          }),
        );
        expect(document.activeElement).toBe(row);
        expect(press).not.toHaveBeenCalled();
      } finally {
        remove();
        h.remove();
      }
    },
  );

  it('preserves the native menu on an editor inside a row', () => {
    const h = host();
    const input = document.createElement('input');
    const remove = mount(() => ContextMenu(input, Item('Copy')), h);
    try {
      const event = new KeyboardEvent('keydown', {
        key: 'F10',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(
        input.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
      ).toBe(true);
    } finally {
      remove();
      h.remove();
    }
  });

  it('removes a plain view from the tab order while the menu is disabled', async () => {
    const [off, setOff] = $signal(false);
    const h = host();
    const remove = mount(() => m$disabled(ContextMenu(Text('Status'), Item('Copy')), $r(off)), h);
    try {
      const row = h.querySelector('.bl-text') as HTMLElement;
      expect(row.tabIndex).toBe(0);
      expect(row.getAttribute('aria-keyshortcuts')).toBe('Shift+F10');
      setOff(true);
      await settle();
      expect(row.tabIndex).toBe(-1);
      expect(row.hasAttribute('aria-keyshortcuts')).toBe(false);
      expect(
        row.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }),
        ),
      ).toBe(true);
      setOff(false);
      await settle();
      expect(row.tabIndex).toBe(0);
    } finally {
      remove();
      h.remove();
    }
  });

  it('keeps the view and opens its menu from a right click', async () => {
    const h = host();
    const remove = mount(() => ContextMenu(Text('turn'), Item('Copy')), h);
    try {
      expect(h.querySelector('.bl-context-menu')?.textContent).toContain('turn');
      expect(h.querySelector<HTMLElement>('.bl-text')?.tabIndex).toBe(0);
      const anchor = h.querySelector('.bl-context-anchor') as HTMLElement;
      anchor.getBoundingClientRect = () => ({ left: 6, top: -4 }) as DOMRect;
      const event = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 10,
        clientY: 12,
      });
      h.querySelector('.bl-text')?.dispatchEvent(event);
      await settle();
      expect(event.defaultPrevented).toBe(true);
      expect(anchor.style.left).toBe('4px');
      expect(anchor.style.top).toBe('16px');
      expect(document.querySelector('[role="menu"]')?.textContent).toContain('Copy');
    } finally {
      remove();
      h.remove();
    }
  });
});

describe('AmbientField and alignment', () => {
  it('draws three blobs that take no touch, and a ZStack puts its content where it is told', () => {
    const h = host();
    mount(
      (() => m$alignment(ZStack(AmbientField({ intensity: 0.5 })), 'bottom-trailing')) as never,
      h,
    );
    const field = h.querySelector('.bl-ambient') as HTMLElement;
    expect(field.querySelectorAll('.bl-ambient-blob')).toHaveLength(3);
    expect(field.style.getPropertyValue('--bl-ambient-opacity')).toBe('0.5');
    expect((h.querySelector('.bl-z') as HTMLElement).dataset.alignment).toBe('bottom-trailing');
  });
});

describe('AmbientField at rest', () => {
  it('drifts after it appears and after a touch on its screen, then keeps its place', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
    try {
      const h = host();
      mount((() => ZStack(AmbientField({ intensity: 1 }))) as never, h);
      const field = h.querySelector('.bl-ambient') as HTMLElement;
      await Promise.resolve();
      expect(field.hasAttribute('data-awake')).toBe(true);
      jest.advanceTimersByTime(4500);
      expect(field.hasAttribute('data-awake')).toBe(false);
      field.parentElement?.dispatchEvent(new Event('pointerdown'));
      expect(field.hasAttribute('data-awake')).toBe(true);
      jest.advanceTimersByTime(4500);
      expect(field.hasAttribute('data-awake')).toBe(false);
      // A background's field (alone in its underlay) wakes on a touch on the view it is drawn under.
      const view = document.createElement('div');
      const underlay = document.createElement('div');
      underlay.className = 'bl-underlay';
      const content = document.createElement('button');
      view.append(underlay, content);
      document.body.append(view);
      underlay.append(AmbientField({ intensity: 1 }) as unknown as Node);
      const under = underlay.querySelector('.bl-ambient') as HTMLElement;
      await Promise.resolve();
      jest.advanceTimersByTime(4500);
      expect(under.hasAttribute('data-awake')).toBe(false);
      content.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      expect(under.hasAttribute('data-awake')).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('answers the voice: the louder level swells, pulses and brightens the blobs, and keeps it drifting while there is one', async () => {
    const h = host();
    const [levels, setLevels] = $signal({ intensity: 1, input: 0, output: 0 });
    mount((() => ZStack(AmbientField(levels))) as never, h);
    const field = h.querySelector('.bl-ambient') as HTMLElement;
    expect(field.style.getPropertyValue('--bl-ambient-level')).toBe('0');
    expect(field.hasAttribute('data-live')).toBe(false);
    // Each blob paints its colour in its swell.
    expect(field.querySelectorAll('.bl-ambient-blob > .bl-ambient-swell')).toHaveLength(3);
    setLevels({ intensity: 1, input: 0.2, output: 0.7 });
    await Promise.resolve();
    expect(field.style.getPropertyValue('--bl-ambient-level')).toBe('0.7');
    expect(field.hasAttribute('data-live')).toBe(true);
    setLevels({ intensity: 1, input: 0, output: 0 });
    await Promise.resolve();
    expect(field.hasAttribute('data-live')).toBe(false);
    expect(ambientLevel(0.4, undefined)).toBe(0.4);
    expect(ambientLevel(3, 0)).toBe(1);
    expect(ambientLevel(-1, null)).toBe(0);
    // The level is eased by the field (a registered number with a transition), and the pulse beats only while there is a voice.
    const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain('@property --bl-ambient-level { syntax: "<number>";');
    expect(css).toContain('transition: --bl-ambient-level 0.12s linear;');
    expect(css).toContain(
      '.bl-ambient[data-live] { animation: bl-ambient-pulse 0.9s ease-in-out infinite alternate; }',
    );
    expect(css).toContain(
      'scale: calc( 1 + var(--bl-ambient-level) * (0.3 * var(--bl-ambient-reach) + 0.3 * (var(--bl-ambient-pulse) - 0.5)) );',
    );
  });

  it('drifts only while awake: no rule of the field animates forever unpaused', () => {
    const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
    const blob = /\.bl-ambient-blob \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(blob).toContain('infinite');
    expect(blob).toContain('animation-play-state: running, paused');
    expect(css).toContain(
      '.bl-ambient[data-awake] .bl-ambient-blob, .bl-ambient[data-live] .bl-ambient-blob { animation-play-state: running; }',
    );
  });
});

describe('deckWheelTarget', () => {
  it('opens the deck on a turn forward, folds it on a turn back, and leaves the open deck to the page', () => {
    expect(deckWheelTarget(0, 100, 300)).toBe(300);
    expect(deckWheelTarget(120, 4, 300)).toBe(300);
    expect(deckWheelTarget(300, 100, 300)).toBeNull();
    expect(deckWheelTarget(700, 100, 300)).toBeNull();
    expect(deckWheelTarget(300, -100, 300)).toBe(0);
    expect(deckWheelTarget(180, -100, 300)).toBe(0);
    expect(deckWheelTarget(0, -100, 300)).toBeNull();
    expect(deckWheelTarget(700, -100, 300)).toBeNull();
    expect(deckWheelTarget(0, 100, 0)).toBeNull();
  });
});

describe('SuggestionStack', () => {
  it('draws the greeting over the cards and chooses by their action', () => {
    const picked: string[] = [];
    const h = host();
    mount(
      (() =>
        SuggestionStack(
          [
            { id: 'a', icon: 'A', title: 'First', body: 'one', actionLabel: 'Go' },
            { id: 'b', icon: 'B', title: 'Second', body: 'two', actionLabel: 'Go on' },
          ],
          { greeting: 'Hello', subtitle: 'Pick one', onSelect: (id: string) => picked.push(id) },
        )) as never,
      h,
    );
    expect(h.querySelector('h1')?.textContent).toBe('Hello');
    expect(h.querySelectorAll('.bl-suggestion-item')).toHaveLength(2);
    h.querySelectorAll<HTMLElement>('.bl-suggestion-action .bl-button')[1]?.click();
    expect(picked).toEqual(['b']);
  });

  it('uses the supplied header, cover and action for the same card, including a live replacement', async () => {
    const picked: string[] = [];
    const h = host();
    const card = (id: string) => ({
      id,
      icon: 'A',
      title: 'Title',
      body: 'Detail',
      actionLabel: 'Read',
    });
    const [items, change] = $signal([card('one')]);
    const dispose = mount(
      (() =>
        SuggestionStack(items, {
          greeting: 'Default',
          heading: Text('Today'),
          summary: (item) => Text(`Cover ${item.id}`),
          detail: (item, choose) => {
            const action = Button(`Open ${item.id}`);
            action.addEventListener('click', choose);
            return action;
          },
          onSelect: (id) => picked.push(id),
        })) as never,
      h,
    );
    try {
      expect(h.querySelector('.bl-suggestion-heading')?.textContent).toBe('Today');
      expect(h.querySelector('button.bl-suggestion-summary')?.textContent).toBe('Cover one');
      const action = () => h.querySelector<HTMLButtonElement>('.bl-suggestion-detail .bl-button');
      action()?.click();
      change([card('two')]);
      await Promise.resolve();
      expect(action()?.textContent).toBe('Open two');
      action()?.click();
      expect(picked).toEqual(['one', 'two']);
      expect(h.querySelectorAll('.bl-suggestion-item')).toHaveLength(1);
    } finally {
      dispose();
    }
  });

  it('says the reading once the first card has scrolled out of the page, and ends it when it leaves', () => {
    const seen: boolean[] = [];
    let report: ((entries: Partial<IntersectionObserverEntry>[]) => void) | undefined;
    const real = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
      constructor(cb: (entries: Partial<IntersectionObserverEntry>[]) => void) {
        report = cb;
      }
      observe() {}
      disconnect() {}
    };
    const h = host();
    const dispose = mount(
      (() =>
        SuggestionStack([{ id: 'a', icon: 'A', title: 'First', body: 'one', actionLabel: 'Go' }], {
          greeting: 'Hello',
          onSelect: () => undefined,
          onReadingChange: (now: boolean) => seen.push(now),
        })) as never,
      h,
    );
    const at = (top: number, isIntersecting: boolean) =>
      report?.([{ isIntersecting, boundingClientRect: { top } as DOMRectReadOnly }]);
    at(300, true);
    at(-40, false);
    at(-90, false);
    at(20, true);
    at(-40, false);
    dispose();
    expect(seen).toEqual([true, false, true, false]);
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = real;
  });

  it('marks the top snap position of its opening before the column that holds the cards', () => {
    const h = host();
    mount(
      (() =>
        SuggestionStack([{ id: 'a', icon: 'A', title: 'First', body: 'one', actionLabel: 'Go' }], {
          greeting: 'Hello',
          onSelect: () => undefined,
        })) as never,
      h,
    );
    const deck = h.querySelector('.bl-suggestion-deck') as HTMLElement;
    expect(deck.firstElementChild?.classList.contains('bl-suggestion-home')).toBe(true);
    expect(deck.children[1]?.classList.contains('bl-suggestion-column')).toBe(true);
  });
});

describe('Image', () => {
  it('draws a bare name as the picture the app packs under it, a relative path under the app base, and an address as it is', () => {
    (globalThis as { __bloomApp?: unknown }).__bloomApp = {
      base: '/app/',
      resources: { welcome: 'resources/welcome.webp' },
    };
    const h = host();
    mount(
      (() =>
        ZStack(
          Image('welcome'),
          Image('https://example.com/a.png'),
          Image('unknown'),
          Image('assets/logo.png'),
          Image('/root.png'),
          Image('data:image/png;base64,AA=='),
        )) as never,
      h,
    );
    const sources = [...h.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    // Never the document's `<base>`: a sensitive page is served without one (`base-uri 'none'`).
    expect(sources).toEqual([
      '/app/resources/welcome.webp',
      'https://example.com/a.png',
      'unknown',
      '/app/assets/logo.png',
      '/root.png',
      'data:image/png;base64,AA==',
    ]);
    delete (globalThis as { __bloomApp?: unknown }).__bloomApp;
  });
});

describe('EmptyView', () => {
  it('draws nothing: hidden, so it takes no room and no gap', () => {
    const h = host();
    mount((() => ZStack(EmptyView(), Text('after'))) as never, h);
    const empty = h.querySelector('.bl-empty-view') as HTMLElement;
    expect(empty.hidden).toBe(true);
    expect(empty.getAttribute('aria-hidden')).toBe('true');
    expect(empty.childNodes).toHaveLength(0);
  });
});
