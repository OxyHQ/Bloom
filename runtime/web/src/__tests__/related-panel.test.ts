/** @jest-environment jsdom */
import { ownCall } from '../environment';
import {
  BottomBar,
  m$bottomToolbarMode,
  installRoutes,
  mount,
  m$topToolbar,
  Text,
  TopToolbar,
  VStack,
} from '../index';
import { navigationBack, navigationPush, navigationRoot } from '../navigator';
import { openDeckDetail } from '../related-panel';
import { traversed } from './traversal';

const original = globalThis.matchMedia;
const post = { kind: 'post', id: 'abc' };
const likes = { kind: 'likes', id: 'abc' };
const reposts = { kind: 'reposts', id: 'abc' };
const related = [
  { kind: 'likes', id: '' },
  { kind: 'reposts', id: '' },
];

function viewport(width: number, height: number) {
  const changes = new EventTarget();
  globalThis.matchMedia = (query) =>
    ({
      get matches() {
        return query.includes('min-width') && width >= 1024 && height >= 512;
      },
      addEventListener: changes.addEventListener.bind(changes),
      removeEventListener: changes.removeEventListener.bind(changes),
    }) as MediaQueryList;
  return (w: number, h: number) => {
    width = w;
    height = h;
    changes.dispatchEvent(new Event('change'));
  };
}

beforeEach(() => {
  const id = [{ label: 'id', type: 'String' }];
  installRoutes({
    root: 'home',
    routes: {
      home: [],
      post: id,
      likes: id,
      reposts: id,
      account: [],
      activity: [],
      rooms: [],
      feeds: [],
    },
    tabs: [],
  } as never);
  history.replaceState(null, '', '/');
});
afterEach(() => {
  document.body.replaceChildren();
  globalThis.matchMedia = original;
});

const main = () => {
  const shell = document.body.appendChild(document.createElement('div'));
  shell.dataset.blId = 'app-shell-main';
  const dispose = mount(
    () =>
      navigationRoot(
        [],
        [],
        undefined,
        (route: { kind: string }) => {
          const page = VStack(Text(route.kind));
          page.dataset.name = route.kind;
          const screen = m$topToolbar(page, TopToolbar(route.kind));
          return route.kind === 'post'
            ? m$bottomToolbarMode(screen, {
                kind: 'reply',
                prompt: 'Reply',
                text: 'A draft',
                onText: () => {},
              })
            : screen;
        },
        [{ kind: 'activity' }, { kind: 'rooms' }, { kind: 'feeds' }],
        related,
      ),
    shell,
  );
  return { shell, dispose };
};

const named = (name: string) => document.querySelector<HTMLElement>(`[data-name="${name}"]`);
const panes = () => document.querySelectorAll('.bl-related-panels > .bl-deck-part');
const sheet = () => document.querySelector('.bl-bottom-sheet-root');

test('a related route shares a wide panel, changes in place, and closes with browser Back', async () => {
  viewport(1280, 720);
  const app = main();
  try {
    navigationPush(post);
    await traversed();
    const before = named('post');
    navigationPush(likes);
    await traversed();
    expect(panes()).toHaveLength(2);
    expect(panes()[0]?.contains(before)).toBe(true);
    expect(panes()[1]?.contains(named('likes'))).toBe(true);
    expect(sheet()).toBeNull();
    expect(location.pathname).toBe('/likes/abc');
    expect(app.shell.querySelector('[role="separator"]')?.getAttribute('aria-orientation')).toBe(
      'horizontal',
    );
    navigationPush(reposts);
    await traversed();
    expect(location.pathname).toBe('/reposts/abc');
    expect(panes()[0]?.contains(before)).toBe(true);
    expect(panes()[1]?.contains(named('reposts'))).toBe(true);
    navigationBack();
    await traversed();
    expect(location.pathname).toBe('/post/abc');
    expect(named('post')).toBe(before);
    expect(panes()).toHaveLength(0);
    expect(app.shell.hasAttribute('data-bl-divided')).toBe(false);
    history.forward();
    await traversed();
    expect(panes()).toHaveLength(2);
    expect(named('post')).toBe(before);
    navigationPush({ kind: 'account' });
    await traversed();
    expect(panes()).toHaveLength(0);
    expect(named('post')?.closest('[hidden]')).not.toBeNull();
    navigationBack();
    await traversed();
    expect(panes()[0]?.contains(before)).toBe(true);
  } finally {
    app.dispose();
  }
});

test('a tall phone and a short desktop present the same route in a sheet, retaining both screens on resize', async () => {
  const resize = viewport(412, 960);
  const app = main();
  try {
    navigationPush(post);
    await traversed();
    const before = named('post');
    navigationPush(likes);
    await traversed();
    const list = named('likes');
    expect(sheet()?.contains(list)).toBe(true);
    expect(panes()).toHaveLength(0);
    expect(named('post')).toBe(before);
    resize(1280, 720);
    await traversed();
    expect(panes()).toHaveLength(2);
    expect(panes()[0]?.contains(before)).toBe(true);
    expect(panes()[1]?.contains(list)).toBe(true);
    expect(panes()[1]?.querySelector('.bl-top-toolbar-grabber')).toBeNull();
    resize(1280, 360);
    await traversed();
    expect(sheet()?.contains(list)).toBe(true);
    const close = sheet()?.querySelector<HTMLButtonElement>('[aria-label="Close"]');
    expect(close).toBeTruthy();
    close?.click();
    await traversed();
    expect(location.pathname).toBe('/post/abc');
    expect(named('post')).toBe(before);
    expect(sheet()).toBeNull();
    expect(panes()).toHaveLength(0);
  } finally {
    app.dispose();
  }
});

test('only the front entry owns the shared footer, without losing the reply on return', async () => {
  viewport(1280, 720);
  const app = main();
  const dispose = mount(
    () => {
      const bar = BottomBar();
      ownCall(bar, 'inPanel', []);
      return bar;
    },
    document.body.appendChild(document.createElement('div')),
  );
  try {
    navigationPush(post);
    await traversed();
    const bar = document.querySelector<HTMLElement>('.bl-bottom-bar[data-in-panel]');
    expect(bar?.dataset.mode).toBe('reply');
    const reply = () => bar?.querySelector<HTMLTextAreaElement>('.bl-bottom-reply-field')?.value;
    expect(reply()).toBe('A draft');
    navigationPush(likes);
    await traversed();
    expect(panes()).toHaveLength(2);
    expect(bar?.dataset.mode).toBe('hidden');
    expect(bar?.inert).toBe(true);
    navigationBack();
    await traversed();
    expect(bar?.dataset.mode).toBe('reply');
    expect(reply()).toBe('A draft');
  } finally {
    dispose();
    app.dispose();
  }
});

test('a mobile detail can cross multiple shell mounts before sidebar navigation', async () => {
  const resize = viewport(412, 920);
  const app = main();
  const stack = app.shell.querySelector('bl-stack');
  if (!stack) throw new Error('missing stack');
  const move = (desktop: boolean) => {
    const frame = document.createElement('div');
    if (desktop) {
      frame.dataset.blId = 'app-shell-main';
      frame.className = 'bl-card bl-card-panel bl-surface';
    }
    const old = stack.parentElement;
    document.body.appendChild(frame);
    frame.appendChild(stack);
    old?.remove();
  };
  try {
    move(false);
    navigationPush(post);
    await traversed();
    const item = named('post');
    navigationPush(likes);
    await traversed();
    expect(sheet()?.contains(named('likes'))).toBe(true);
    for (let i = 0; i < 2; i++) {
      resize(1300, 1020);
      move(true);
      await traversed();
      expect(panes()).toHaveLength(2);
      expect(panes()[0]?.contains(item)).toBe(true);
      if (i === 0) {
        move(false);
        resize(412, 920);
        await traversed();
        expect(sheet()?.contains(named('likes'))).toBe(true);
      }
    }
    for (const kind of ['rooms', 'feeds', 'activity']) {
      navigationPush({ kind });
      await traversed();
      expect(location.pathname).toBe(`/${kind}`);
      expect(panes()).toHaveLength(0);
      expect(stack.contains(named(kind))).toBe(true);
      expect(named(kind)?.closest('[hidden]')).toBeNull();
    }
    move(false);
    resize(412, 920);
    await traversed();
    expect(stack.contains(named('activity'))).toBe(true);
  } finally {
    app.dispose();
  }
});

test('a reload restores the opener only when there was one', async () => {
  viewport(1280, 720);
  const app = main();
  navigationPush(post);
  await traversed();
  navigationPush(likes);
  await traversed();
  app.dispose();
  const again = main();
  try {
    await traversed();
    expect(panes()).toHaveLength(2);
    expect(panes()[0]?.contains(named('post'))).toBe(true);
    expect(panes()[1]?.contains(named('likes'))).toBe(true);
  } finally {
    again.dispose();
  }
});

test('a direct link has no parent panel', async () => {
  viewport(1280, 720);
  history.replaceState(null, '', '/likes/abc');
  const initial = main();
  await traversed();
  expect(panes()).toHaveLength(0);
  initial.dispose();
  const app = main();
  try {
    await traversed();
    expect(named('likes')).not.toBeNull();
    expect(named('home')).toBeNull();
    expect(sheet()).toBeNull();
    expect(panes()).toHaveLength(0);
  } finally {
    app.dispose();
  }
});

test('Deck routes through the current column or the live leading channel, only with room', () => {
  const resize = viewport(1280, 720);
  const child = jest.fn();
  const openSplit = jest.fn();
  const scope = {
    env: new Map<string, unknown>([
      ['deckHosted', true],
      ['deckOpenSplit', child],
    ]),
  };
  const leading = { env: new Map([['deckChannel', { openSplit }]]) };
  expect(openDeckDetail(scope, '/one')).toBe(true);
  expect(child).toHaveBeenCalledWith('/one');
  expect(openDeckDetail(leading, '/two')).toBe(true);
  expect(openSplit).toHaveBeenCalledWith('/two');
  resize(412, 915);
  expect(openDeckDetail(leading, '/three')).toBe(false);
  expect(openSplit).toHaveBeenCalledTimes(1);
});
