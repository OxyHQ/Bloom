/** @jest-environment jsdom */
// `.link(href)` on the DOM: a real `<a href>` around the view, which the browser opens, copies and shows; the view's
// own `.onPress` takes a plain click in place of the opening, and the clicks the browser keeps stay the browser's.

import {
  $r,
  $signal,
  HStack,
  m$accessibilityState,
  m$foreground,
  m$frame,
  m$grow,
  m$link,
  m$onPress,
  m$padding,
  mount,
  Text,
  VStack,
  ZStack,
} from '../index';
import { STYLESHEET } from '../styles.generated';
import { parseSheet, resolve } from './cascade';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

/** Mounts `build` and returns the anchors it drew. */
function draw(build: () => unknown): HTMLAnchorElement[] {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return [...host.querySelectorAll<HTMLAnchorElement>('a.bl-link')];
}

/** Clicks `target`; says whether the press took the click (its default prevented, the opening replaced) and
 * whether it got past the click's own listeners to the document (a row around it). The document's own listener
 * stops jsdom, which has no browser to follow a link. */
function click(target: Element, init: MouseEventInit = {}) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  let reached = false;
  let seen = false;
  const after = (e: Event) => {
    reached = true;
    seen = e.defaultPrevented;
    e.preventDefault();
  };
  document.addEventListener('click', after);
  target.dispatchEvent(event);
  document.removeEventListener('click', after);
  // A click stopped on its way never reaches the document: its default is what the listeners it did reach made it.
  return { prevented: reached ? seen : event.defaultPrevented, reached };
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

describe('.link(href)', () => {
  it('keeps links reachable across an entire row on top of a painted stack', () => {
    const sheet = parseSheet(STYLESHEET);
    const [link, empty, growing] = draw(() =>
      ZStack(
        VStack(Text('Backdrop')),
        VStack(
          m$link(
            m$onPress(m$frame(HStack(VStack(Text('Family'))), 'full'), () => {}),
            '/family',
          ),
          m$link(m$frame(HStack(Text('Empty')), 'full'), null),
          m$link(m$grow(m$frame(VStack(Text('Tall')), 'full')), '/tall'),
        ),
      ),
    );
    // jsdom does not hit-test. Walk the inherited pointer-events explicitly.
    const pointer = (node: Element): string | undefined =>
      resolve(sheet, node, 'pointer-events') ??
      (node.parentElement ? pointer(node.parentElement) : undefined);
    expect(pointer(link!.parentElement!)).toBe('none');
    expect(pointer(link!.firstElementChild!)).toBe('auto');
    expect(pointer(link!.querySelector('.bl-text')!)).toBe('auto');
    expect(pointer(empty!.firstElementChild!)).toBe('none');
    // A row needs a box to participate in keyboard focus without making a second tab stop.
    expect(resolve(sheet, link!, 'display')).toBe('block');
    expect(link!.firstElementChild!.hasAttribute('tabindex')).toBe(false);
    expect(resolve(sheet, empty!, 'display')).toBe('contents');
    expect(resolve(sheet, growing!, 'display')).toBe('contents');
  });

  it('draws an anchor with the address around the view, in a tab of its own for an address with a scheme', () => {
    const [web, route] = draw(() =>
      VStack(
        m$link(Text('Gemies'), 'https://gemies.ai/@pepe'),
        m$link(HStack(Text('Pepe')), '/@pepe'),
      ),
    );
    expect(web!.getAttribute('href')).toBe('https://gemies.ai/@pepe');
    expect(web!.getAttribute('target')).toBe('_blank');
    expect(web!.getAttribute('rel')).toBe('noopener noreferrer');
    expect(web!.firstElementChild?.className).toBe('bl-text');
    expect(route!.getAttribute('href')).toBe('/@pepe');
    expect(route!.hasAttribute('target')).toBe(false);
    expect(route!.hasAttribute('rel')).toBe(false);
  });

  it('follows its address as it changes, and none is no link', async () => {
    const [href, setHref] = $signal<string | undefined>('/a');
    const [link] = draw(() =>
      m$link(
        Text('x'),
        $r(() => href()),
      ),
    );
    expect(link!.getAttribute('href')).toBe('/a');
    setHref('https://oxy.so');
    await settle();
    expect(link!.getAttribute('target')).toBe('_blank');
    setHref('/b');
    await settle();
    expect(link!.getAttribute('href')).toBe('/b');
    expect(link!.hasAttribute('target')).toBe(false);
    setHref(undefined);
    await settle();
    expect(link!.hasAttribute('href')).toBe(false);
    expect(link!.hasAttribute('target')).toBe(false);
    // Not a link: a click is not stopped on its way to the row around it.
    expect(click(link!.firstElementChild!).reached).toBe(true);
  });

  it('leaves the view as it was: the modifiers around it reach the view, not the anchor', () => {
    const [link] = draw(() => m$link(m$foreground(m$padding(Text('x'), 'md'), 'muted'), '/x'));
    const view = link!.firstElementChild as HTMLElement;
    expect(view.style.color).not.toBe('');
    expect(view.style.padding).not.toBe('');
    expect(link!.getAttribute('style')).toBeNull();
  });

  it('takes the click of a plain link: the browser follows it, and the row around it does not press', () => {
    let row = 0;
    const [link] = draw(() => m$onPress(VStack(m$link(Text('Pepe'), '#pepe')), () => row++));
    const { prevented, reached } = click(link!.firstElementChild!);
    expect(prevented).toBe(false);
    expect(reached).toBe(false);
    expect(row).toBe(0);
  });
});

describe(".link(href) with the view's own .onPress", () => {
  it('runs the press in place of the opening on a plain click', () => {
    let presses = 0;
    const [link] = draw(() =>
      m$link(
        m$onPress(Text('Pepe'), () => presses++),
        '#pepe',
      ),
    );
    const { prevented } = click(link!.firstElementChild!);
    expect(presses).toBe(1);
    expect(prevented).toBe(true);
  });

  it.each([
    ['a meta key', { metaKey: true }],
    ['a control key', { ctrlKey: true }],
    ['a shift key', { shiftKey: true }],
    ['an alt key', { altKey: true }],
    ['the middle button', { button: 1 }],
  ])('leaves %s click to the browser: no press, the opening kept', (_, init) => {
    let presses = 0;
    let row = 0;
    const [link] = draw(() =>
      m$onPress(
        VStack(
          m$link(
            m$onPress(Text('Pepe'), () => presses++),
            '#pepe',
          ),
        ),
        () => row++,
      ),
    );
    const { prevented, reached } = click(link!.firstElementChild!, init);
    expect(presses).toBe(0);
    expect(row).toBe(0);
    expect(prevented).toBe(false);
    expect(reached).toBe(false);
  });

  it('is followed by the keyboard: Enter on the focused anchor presses, and the anchor is the one tab stop', () => {
    let presses = 0;
    const [link] = draw(() =>
      m$link(
        m$onPress(HStack(Text('Pepe')), () => presses++),
        '#pepe',
      ),
    );
    const view = link!.firstElementChild as HTMLElement;
    expect(view.hasAttribute('tabindex')).toBe(false);
    expect(view.getAttribute('role')).toBeNull();
    expect(view.classList.contains('bl-pressable')).toBe(false);
    // The browser's Enter on a link is a click on the anchor itself.
    const { prevented } = click(link!);
    expect(presses).toBe(1);
    expect(prevented).toBe(true);
    // The same press with a modifier key opens a tab instead.
    click(link!, { ctrlKey: true });
    expect(presses).toBe(1);
  });

  it('keeps the role a view named itself', () => {
    const [link] = draw(() => {
      const named = HStack(Text('Pepe'));
      named.setAttribute('role', 'button');
      return m$link(
        m$onPress(named, () => {}),
        '#pepe',
      );
    });
    expect((link!.firstElementChild as HTMLElement).getAttribute('role')).toBe('button');
  });

  it('runs the press with no address: it is the view alone, a button as before', () => {
    let presses = 0;
    const [link] = draw(() =>
      m$link(
        m$onPress(Text('Pepe'), () => presses++),
        undefined,
      ),
    );
    const view = link!.firstElementChild as HTMLElement;
    const { prevented } = click(view);
    expect(presses).toBe(1);
    expect(prevented).toBe(false);
  });
});

describe('a link and what is said of it', () => {
  it('gives the tab stop back to the view while the link has no address', async () => {
    const [href, setHref] = $signal<string | undefined>('/a');
    const [link] = draw(() =>
      m$link(
        m$onPress(Text('Pepe'), () => {}),
        $r(() => href()),
      ),
    );
    const view = link!.firstElementChild as HTMLElement;
    expect(view.hasAttribute('tabindex')).toBe(false);
    setHref(undefined);
    await settle();
    expect(view.tabIndex).toBe(0);
    expect(view.getAttribute('role')).toBe('button');
    expect(view.classList.contains('bl-pressable')).toBe(true);
    setHref('/b');
    await settle();
    expect(view.hasAttribute('tabindex')).toBe(false);
    expect(view.getAttribute('role')).toBeNull();
  });

  it('names the current destination on a button without giving it a selection state', async () => {
    const [current, setCurrent] = $signal(true);
    draw(() =>
      m$accessibilityState(
        m$onPress(Text('Home'), () => {}),
        { current: $r(current) },
      ),
    );
    const home = host.querySelector('[role="button"]')!;
    expect(home.getAttribute('aria-current')).toBe('page');
    expect(home.hasAttribute('aria-selected')).toBe(false);
    setCurrent(false);
    await settle();
    expect(home.hasAttribute('aria-current')).toBe(false);
  });

  it('prefers an explicit current page over selected links in a computed record', async () => {
    const [explicit, setExplicit] = $signal(false);
    const [link] = draw(() =>
      m$accessibilityState(
        m$link(Text('Home'), '/'),
        $r(() => (explicit() ? { selected: true, current: false } : { selected: true })),
      ),
    );
    expect(link!.getAttribute('aria-current')).toBe('page');
    setExplicit(true);
    await settle();
    expect(link!.hasAttribute('aria-current')).toBe(false);
    expect(link!.hasAttribute('aria-selected')).toBe(false);
  });

  it('is the current page when it is selected: aria-current on the anchor, never aria-selected', async () => {
    const [selected, setSelected] = $signal(true);
    const [link] = draw(() =>
      m$accessibilityState(m$link(Text('Home'), '/'), { selected: $r(() => selected()) }),
    );
    expect(link!.getAttribute('aria-current')).toBe('page');
    expect(link!.hasAttribute('aria-selected')).toBe(false);
    setSelected(false);
    await settle();
    expect(link!.hasAttribute('aria-current')).toBe(false);
  });
});
