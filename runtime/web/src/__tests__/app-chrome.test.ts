/** @jest-environment jsdom */
// The chrome a whole app asks of the DOM: the tab bar's style, a screen that takes the bar's place, a pushed screen that draws no Back,
// the title's visual and layout, and an offset.

import {
  $r,
  $signal,
  installRoutes,
  m$navigationBarBackButtonHidden,
  m$offset,
  m$frame,
  m$lines,
  m$onBack,
  m$bottomToolbar,
  m$tabBarStyle,
  m$title,
  m$titleAction,
  m$titleAppearance,
  m$titleLayout,
  m$titleVisual,
  mount,
  Text,
  TopToolbar,
  VStack,
} from '../index';
import { navigationPush, navigationRoot } from '../navigator';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** The screen in front: the screens it covers stay in the stack, hidden (`navigator.ts`), and come first in the document. */
const frontToolbarScreen = () =>
  document.querySelector('.bl-navigation-screen:not([hidden]) .bl-top-toolbar-screen');
/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));
const tabs = [
  { route: { kind: 'home' }, title: 'Home', icon: 'home' },
  { route: { kind: 'chat' }, title: 'Chat', icon: 'chat' },
];

beforeEach(() => {
  installRoutes(
    {
      root: 'home',
      routes: { home: [], chat: [], detail: [] },
      tabs: [
        { case: 'home', title: 'Home', icon: 'home' },
        { case: 'chat', title: 'Chat', icon: 'chat' },
      ],
    },
    { home: ['M1 1', 'M2 2'], chat: ['M3 3'] },
  );
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
});

describe('the tab bar', () => {
  it('takes the style the stack names', async () => {
    const dispose = mount(
      (() =>
        m$tabBarStyle(
          navigationRoot(tabs, [], undefined, (route: string) =>
            m$title(VStack(Text(route)), route),
          ),
          'bare',
        )) as never,
      document.body,
    );
    await settle();
    expect(document.querySelector('.bl-bottom-bar')?.getAttribute('data-appearance')).toBe('bare');
    dispose();
  });

  it('marks a tab with a dot or a count and names it, the glyph in front filled', async () => {
    const marked = [
      { route: { kind: 'home' }, title: 'Home', icon: 'home' },
      {
        route: { kind: 'chat' },
        title: 'Chat',
        icon: 'chat',
        marker: { count: 0, tone: 'accent' },
      },
      {
        route: { kind: 'home' },
        title: 'Alerts',
        icon: 'home',
        marker: { count: 120, tone: 'danger' },
      },
    ];
    const dispose = mount(
      (() =>
        m$tabBarStyle(
          navigationRoot(marked, [], undefined, (route: string) => VStack(Text(route))),
          'bare',
        )) as never,
      document.body,
    );
    await settle();
    const buttons = [...document.querySelectorAll<HTMLElement>('.bl-bottom-tab')];
    // A tab with no badge draws none; one with a badge is announced as having new activity, or its count (99+ past 99).
    expect(buttons[0]!.querySelector('.bl-bottom-tab-badge')).toBeNull();
    expect(buttons[0]!.getAttribute('aria-label')).toBe('Home');
    expect(buttons[1]!.getAttribute('aria-label')).toBe('Chat, New activity');
    const dot = buttons[1]!.querySelector<HTMLElement>('.bl-bottom-tab-badge')!;
    expect(dot.hasAttribute('data-count')).toBe(false);
    expect(dot.dataset.tone).toBe('accent');
    expect(dot.getAttribute('aria-hidden')).toBe('true');
    expect(buttons[2]!.getAttribute('aria-label')).toBe('Alerts, 99+ new');
    const count = buttons[2]!.querySelector<HTMLElement>('.bl-bottom-tab-badge')!;
    expect(count.textContent).toBe('99+');
    expect(count.dataset.tone).toBe('danger');
    dispose();
  });

  it('gives way to the screen’s own bar while that screen is in front, the same bar, and comes back with the next one', async () => {
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, (route: string) =>
          route === 'chat'
            ? m$bottomToolbar(VStack(Text('chat')), Text('composer'))
            : VStack(Text(route)),
        )) as never,
      document.body,
    );
    await settle();
    const bar = document.querySelector('.bl-bottom-bar') as HTMLElement;
    expect(bar.dataset.mode).toBe('tabs');
    document.querySelectorAll<HTMLElement>('.bl-bottom-tab')[1]?.click();
    await painted();
    expect(bar.dataset.mode).toBe('hidden');
    expect(bar.inert).toBe(true);
    document.querySelectorAll<HTMLElement>('.bl-bottom-tab')[0]?.click();
    await painted();
    expect(document.querySelector('.bl-bottom-bar')).toBe(bar);
    expect(bar.dataset.mode).toBe('tabs');
    expect(bar.inert).toBe(false);
    dispose();
  });

  it('keeps the tabs under a screen’s own bar that asks for them ({ tabs: true })', async () => {
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, (route: string) =>
          m$bottomToolbar(VStack(Text(route)), Text('composer'), { tabs: true }),
        )) as never,
      document.body,
    );
    await settle();
    expect(document.querySelector<HTMLElement>('.bl-bottom-bar')?.dataset.mode).toBe('tabs');
    dispose();
  });
});

describe('a pushed screen', () => {
  it('draws Back unless it asks for none', async () => {
    const dispose = mount(
      (() =>
        navigationRoot([], [], undefined, (route: string) =>
          route === 'detail'
            ? m$navigationBarBackButtonHidden(m$title(VStack(Text('detail')), 'Detail'))
            : m$title(VStack(Text(route)), route),
        )) as never,
      document.body,
    );
    await settle();
    navigationPush('detail');
    await settle();
    expect(document.body.textContent).toContain('detail');
    // The screen that asks for none holds its toolbar's Back, and the stylesheet does not draw it (`[data-no-back] .bl-top-toolbar-back`).
    const back = document.querySelector('.bl-top-toolbar-back');
    expect(back === null || back.closest('[data-no-back]') !== null).toBe(true);
    // Nor does it count it: the bar's row is the one it draws (`nodes.css`: the floating row is 68 only for a Back that is drawn).
    const screen = back?.closest('.bl-top-toolbar-screen');
    expect(screen?.matches('.bl-top-toolbar-screen:not([data-no-back], [data-no-back] *)')).toBe(
      false,
    );
    dispose();
  });

  it('tells its screen whether the toolbar has only Back or something of its own (data-toolbar)', async () => {
    const dispose = mount(
      (() =>
        navigationRoot([], [], undefined, (route: string) =>
          route === 'detail'
            ? m$title(VStack(Text('a')), 'Detail')
            : route === 'bare'
              ? m$title(VStack(Text('b')), '')
              : m$title(VStack(Text(route)), route),
        )) as never,
      document.body,
    );
    await settle();
    navigationPush('detail');
    await settle();
    await Promise.resolve();
    expect(frontToolbarScreen()?.getAttribute('data-toolbar')).toBe('content');
    navigationPush('bare');
    await settle();
    await Promise.resolve();
    expect(frontToolbarScreen()?.getAttribute('data-toolbar')).toBe('back');
    dispose();
  });

  it('gives the Back of a pushed screen to the toolbar drawn deep in its view, not to a wrapper', async () => {
    const dispose = mount(
      (() =>
        navigationRoot([], [], undefined, (route: string) =>
          route === 'detail'
            ? VStack(m$title(VStack(Text('detail')), 'Detail'))
            : m$title(VStack(Text(route)), route),
        )) as never,
      document.body,
    );
    await settle();
    expect(document.querySelector('.bl-top-toolbar-back')).toBeNull();
    navigationPush('detail');
    await settle();
    const back = document.querySelector('.bl-top-toolbar-back');
    expect(back).not.toBeNull();
    expect(back?.closest('.bl-top-toolbar-leading')).not.toBeNull();
    dispose();
  });
});

describe('a toolbar as wide as the column', () => {
  it('takes .frame(maxWidth:) as the width of its row, in the middle of the screen', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount((() => m$frame(TopToolbar('Mira'), { maxWidth: 620 })) as never, host);
    const row = host.querySelector('.bl-top-toolbar-row') as HTMLElement;
    expect(row.style.maxWidth).toBe('620px');
    expect(row.style.marginInline).toBe('auto');
    // the width is the bar's whole, its padding included: the bar is as wide as the column
    expect(row.style.boxSizing).toBe('border-box');
    dispose();
  });

  it('follows a value that changes, and leaves the row alone without one', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const [width, setWidth] = $signal<number | undefined>(480);
    const dispose = mount(
      (() => m$frame(TopToolbar('Mira'), $r(() => ({ maxWidth: width() })) as never)) as never,
      host,
    );
    const row = host.querySelector('.bl-top-toolbar-row') as HTMLElement;
    expect(row.style.maxWidth).toBe('480px');
    setWidth(undefined);
    await settle();
    expect(row.style.maxWidth).toBe('');
    expect(row.style.marginInline).toBe('');
    dispose();
  });
});

describe('the title', () => {
  it('holds a visual over its text, in a layout and an appearance', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$titleAppearance(
          m$titleLayout(m$titleVisual(TopToolbar('Mira'), Text('portrait')), 'stacked'),
          'capsule',
        )) as never,
      host,
    );
    const toolbar = host.querySelector('.bl-top-toolbar') as HTMLElement;
    expect(toolbar.dataset.titleLayout).toBe('stacked');
    expect(toolbar.dataset.titleAppearance).toBe('capsule');
    const title = toolbar.querySelector('.bl-top-toolbar-title') as HTMLElement;
    expect(title.firstElementChild?.className).toBe('bl-top-toolbar-visual');
    expect(title.textContent).toBe('portraitMira');
    dispose();
  });
});

describe('a title action', () => {
  const mountTitle = (action: unknown) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        (m$titleAction as never as (...a: unknown[]) => never)(
          m$titleVisual(TopToolbar('Mira'), Text('portrait')),
          ...(action as unknown[]),
        )) as never,
      host,
    );
    const title = host.querySelector('.bl-top-toolbar-title') as HTMLElement;
    return { title, dispose };
  };

  it('makes the whole title (its visual and its text) one button, named by its label', () => {
    const pressed = jest.fn();
    const { title, dispose } = mountTitle(['Open Mira', pressed]);
    expect(title.getAttribute('role')).toBe('button');
    expect(title.getAttribute('tabindex')).toBe('0');
    expect(title.getAttribute('aria-label')).toBe('Open Mira');
    expect(title.classList.contains('bl-top-toolbar-title-action')).toBe(true);
    (title.querySelector('.bl-top-toolbar-visual') as HTMLElement).click();
    title.click();
    expect(pressed).toHaveBeenCalledTimes(2);
    dispose();
  });

  it('runs the trailing closure when the label is computed (a getter is a function too), and follows the label', async () => {
    const [name, rename] = $signal('Open Mira');
    const pressed = jest.fn();
    const { title, dispose } = mountTitle([$r(() => name()), pressed]);
    expect(title.getAttribute('aria-label')).toBe('Open Mira');
    title.click();
    expect(pressed).toHaveBeenCalledTimes(1);
    rename('Open Pepe');
    await Promise.resolve();
    expect(title.getAttribute('aria-label')).toBe('Open Pepe');
    dispose();
  });

  it('is pressed with Enter and Space too, and is named by its own text when it has no label', () => {
    const pressed = jest.fn();
    const { title, dispose } = mountTitle([pressed]);
    expect(title.hasAttribute('aria-label')).toBe(false);
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    title.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(pressed).toHaveBeenCalledTimes(2);
    dispose();
  });
});

describe('a fractional bound', () => {
  const frame = (f: Record<string, string>) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount((() => m$frame(Text('a message'), f as never)) as never, host);
    const e = host.firstElementChild as HTMLElement;
    return { e, dispose };
  };

  it('hugs the content up to its share of the parent: max-width as a percentage and fit-content, not the stretching flexible frame', () => {
    for (const bound of ['4/5', '80%']) {
      const { e, dispose } = frame({ maxWidth: bound });
      expect(e.style.maxWidth).toBe('80%');
      expect(e.classList.contains('bl-max-frac')).toBe(true);
      expect(e.classList.contains('bl-max-w')).toBe(false);
      dispose();
    }
  });

  it('keeps the flexible frame for a length in points, and for the full width', () => {
    const points = frame({ maxWidth: '480' });
    expect(points.e.classList.contains('bl-max-w')).toBe(true);
    expect(points.e.classList.contains('bl-max-frac')).toBe(false);
    points.dispose();
    const full = frame({ maxWidth: 'full' });
    expect(full.e.classList.contains('bl-max-w')).toBe(true);
    full.dispose();
  });

  it('takes a fractional minimum too', () => {
    const { e, dispose } = frame({ minWidth: '1/2', maxWidth: '4/5' });
    expect(e.style.minWidth).toBe('50%');
    dispose();
  });
});

describe('an offset', () => {
  it('draws the view displaced, and follows its value', async () => {
    const [x, setX] = $signal('2px');
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() => m$offset(Text('badge'), $r(() => ({ x: x(), y: '4px' })) as never)) as never,
      host,
    );
    const text = host.querySelector('.bl-text') as HTMLElement;
    expect(text.style.transform).toBe('translate(2px, 4px)');
    setX('6px');
    await settle();
    expect(text.style.transform).toBe('translate(6px, 4px)');
    dispose();
  });
});

void m$onBack;

describe('a text that does not fit', () => {
  it('ends in an ellipsis on one line, held to its column, and clamps at n lines', () => {
    const one = m$lines(Text('A long line of text that does not fit'), 1);
    expect(one.style.overflow).toBe('hidden');
    expect(one.style.textOverflow).toBe('ellipsis');
    expect(one.style.whiteSpace).toBe('nowrap');
    // As wide as its column at most, and free to shrink inside a flex row: the two things that make the ellipsis appear.
    expect(one.style.maxWidth).toBe('100%');
    expect(['0', '0px']).toContain(one.style.minWidth);
    const three = m$lines(Text('Another'), 3);
    expect(three.style.display).toBe('-webkit-box');
    expect(three.style.getPropertyValue('-webkit-line-clamp')).toBe('3');
    expect(three.style.maxWidth).toBe('100%');
  });
});
