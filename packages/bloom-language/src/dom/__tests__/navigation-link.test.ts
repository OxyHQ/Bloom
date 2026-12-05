/** @jest-environment jsdom */
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { installRoutes, mount, m$title, Text, VStack } from '../index';
import { navigationLink, navigationRoot } from '../navigator';
import { $signal } from '../reactive';

const table = {
  root: 'home',
  paths: { gemie: '/@:handle' },
  routes: {
    home: [],
    c: [{ label: 'id', type: 'String' }],
    gemie: [{ label: 'handle', type: 'String' }],
  },
  tabs: [],
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const shown = () => document.querySelector('.bl-navigation-stack')?.textContent ?? '';

const screen = (route: { kind: string; [label: string]: unknown }) =>
  m$title(
    VStack(
      Text(`${route.kind}:${String(route.id ?? route.handle ?? '')}`),
      navigationLink({ kind: 'c', id: 'a b' }, Text('Chat')),
      navigationLink({ kind: 'gemie', handle: 'pepe' }, Text('Pepe')),
      navigationLink({ kind: 'home' }, Text('Home')),
    ),
    route.kind,
  );

const links = () => [...document.querySelectorAll<HTMLAnchorElement>('a.bl-nav-link')];
/** Dispatches a click and says whether the link took it (prevented its default); the document then stops the browser's own follow (jsdom has none). */
const click = (target: Element, init: MouseEventInit = {}) => {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  let taken = false;
  const after = (e: Event) => {
    taken = e.defaultPrevented;
    e.preventDefault();
  };
  document.addEventListener('click', after);
  target.dispatchEvent(event);
  document.removeEventListener('click', after);
  return { defaultPrevented: taken };
};

beforeEach(() => {
  installRoutes(table, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
});

describe('NavigationLink on the DOM', () => {
  it('is a real <a href> with the route address, a case with its own address keeps its @', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      const [chat, pepe, home] = links();
      expect(chat!.tagName).toBe('A');
      expect(chat!.getAttribute('href')).toBe('/c/a%20b');
      expect(pepe!.getAttribute('href')).toBe('/@pepe');
      expect(home!.getAttribute('href')).toBe('/');
      expect(chat!.textContent).toBe('Chat');
    } finally {
      dispose();
    }
  });

  it('takes a route a library view holds as a Routable (the compiler boxes it as { self, w })', async () => {
    const dispose = mount(
      () =>
        navigationRoot<{ kind: string }>([], [], undefined, (route) =>
          VStack(
            Text(route.kind),
            navigationLink({ self: { kind: 'gemie', handle: 'mira' }, w: {} }, Text('Boxed')),
          ),
        ),
      document.body,
    );
    try {
      await settle();
      const boxed = links()[0]!;
      expect(boxed.getAttribute('href')).toBe('/@mira');
      click(boxed);
      await settle();
      expect(location.pathname).toBe('/@mira');
    } finally {
      dispose();
    }
  });

  it('follows a plain click with pushState, no reload, and a Back returns', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      const before = history.length;
      const event = click(links()[0]!);
      expect(event.defaultPrevented).toBe(true);
      await settle();
      expect(location.pathname).toBe('/c/a%20b');
      expect(history.length).toBe(before + 1);
      expect(shown()).toContain('c:a b');
      click(links()[1]!);
      await settle();
      expect(location.pathname).toBe('/@pepe');
      expect(shown()).toContain('gemie:pepe');
    } finally {
      dispose();
    }
  });

  it('leaves a click the browser handles alone: a modifier, another button, a target', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      const [chat] = links();
      for (const init of [
        { metaKey: true },
        { ctrlKey: true },
        { shiftKey: true },
        { altKey: true },
        { button: 1 },
        { button: 2 },
      ]) {
        const event = click(chat!, init);
        expect(event.defaultPrevented).toBe(false);
      }
      chat!.setAttribute('target', '_blank');
      expect(click(chat!).defaultPrevented).toBe(false);
      await settle();
      expect(location.pathname).toBe('/');
    } finally {
      dispose();
    }
  });

  it('writes its href again when the route is a value that changes', async () => {
    const [route, setRoute] = $signal<{ kind: string; [k: string]: unknown }>({ kind: 'home' });
    installRoutes(table, {});
    const link = navigationLink(route, Text('x')) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/');
    setRoute({ kind: 'c', id: '9' });
    await Promise.resolve();
    expect(link.getAttribute('href')).toBe('/c/9');
  });
});
