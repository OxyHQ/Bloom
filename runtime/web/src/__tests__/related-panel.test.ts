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
import { $r, $signal } from '../reactive';
import { BottomSheet, m$sheet } from '../sheet';
import { navigationBack, navigationPush, navigationReplace, navigationRoot } from '../navigator';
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

// A local selection is not a navigation entry. A pager can keep replacing its address
// while its detail follows it, without the right rail or the opener changing owners.
function localDetail(beside = false) {
  const shell = document.body.appendChild(document.createElement('div'));
  shell.dataset.blId = 'app-shell-main';
  const sidebar = document.body.appendChild(document.createElement('aside'));
  const [selection, select] = $signal('');
  let builds = 0;
  const dispose = mount(
    () =>
      navigationRoot([], [], undefined, (route: { kind: string }) => {
        const page = VStack(Text(route.kind));
        page.dataset.name = route.kind;
        if (route.kind !== 'post') return page;
        page.appendChild(document.createElement('video'));
        return m$sheet(
          page,
          $r(() => !!selection()),
          () => {
            builds++;
            const list = VStack(Text(selection));
            list.dataset.name = 'comments';
            list.appendChild(document.createElement('textarea'));
            const descriptor = BottomSheet(m$topToolbar(list, TopToolbar('Comments')));
            ownCall(descriptor, 'presentationDetents', [[{ kind: 'fraction', value: 0.7 }]]);
            ownCall(descriptor, 'scrollable', [false]);
            return descriptor;
          },
          { ...(beside ? { beside: true } : { related: true }), onDismiss: () => select('') },
        );
      }),
    shell,
  );
  return { select, selection, sidebar, shell, builds: () => builds, dispose };
}

test('a local detail keeps the playing page, suggestions and draft through replacement, resizing and dismissal', async () => {
  const resize = viewport(1280, 720);
  const app = localDetail();
  try {
    navigationPush(post);
    await traversed();
    const video = named('post')?.querySelector('video');
    expect(video).toBeTruthy();
    const entries = history.length;
    app.select('first');
    await traversed();
    expect(panes()).toHaveLength(2);
    expect(panes()[0]?.querySelector('video')).toBe(video);
    const detail = named('comments');
    if (!detail) throw new Error('missing local detail');
    expect(panes()[1]?.contains(detail)).toBe(true);
    expect(document.querySelector('aside')).toBe(app.sidebar);
    const draft = detail.querySelector('textarea');
    if (!draft) throw new Error('missing comment editor');
    draft.value = 'remember this';
    navigationReplace({ ...post, id: 'second' });
    app.select('second');
    await traversed();
    expect(location.pathname).toBe('/post/second');
    expect(history.length).toBe(entries);
    expect(detail.textContent).toContain('second');
    resize(390, 844);
    await traversed();
    expect(panes()).toHaveLength(0);
    expect(sheet()?.contains(detail)).toBe(true);
    expect(sheet()?.classList.contains('bl-sheet-own-scroll')).toBe(true);
    resize(1280, 720);
    await traversed();
    expect(panes()[0]?.querySelector('video')).toBe(video);
    expect(panes()[1]?.querySelector('textarea')).toBe(draft);
    expect(draft.value).toBe('remember this');
    expect(app.builds()).toBe(1);
    const close = panes()[1]?.querySelector<HTMLButtonElement>('[aria-label="Close"]');
    expect(close).toBeTruthy();
    close?.click();
    await traversed();
    expect(app.selection()).toBe('');
    expect(panes()).toHaveLength(0);
    expect(named('comments')).toBeNull();
    expect(named('post')?.querySelector('video')).toBe(video);
    expect(location.pathname).toBe('/post/second');
  } finally {
    app.dispose();
  }
});

test('a local detail is a dismissible phone sheet, suspended when its opener is covered', async () => {
  viewport(390, 844);
  const app = localDetail();
  try {
    navigationPush(post);
    await traversed();
    app.select('first');
    await traversed();
    const detail = named('comments');
    expect(sheet()?.contains(detail)).toBe(true);
    navigationPush({ kind: 'account' });
    await traversed();
    expect(sheet()).toBeNull();
    navigationBack();
    await traversed();
    expect(sheet()?.contains(detail)).toBe(true);
    expect(app.builds()).toBe(1);
    sheet()?.querySelector<HTMLButtonElement>('[aria-label="Close"]')?.click();
    await traversed();
    expect(app.selection()).toBe('');
    expect(sheet()).toBeNull();
    expect(named('comments')).toBeNull();
    expect(location.pathname).toBe('/post/abc');
  } finally {
    app.dispose();
  }
});

test('a local detail stays inside its Deck column, using a sheet if another row already shares it', async () => {
  viewport(1280, 720);
  const app = localDetail();
  try {
    const column = document.body.appendChild(document.createElement('section'));
    const card = column.appendChild(document.createElement('div'));
    card.className = 'bl-deck-part bl-surface';
    card.appendChild(app.shell);
    navigationPush(post);
    await traversed();
    app.select('first');
    await traversed();
    expect(card.querySelectorAll('.bl-related-panels > .bl-deck-part')).toHaveLength(2);
    expect(card.hasAttribute('data-bl-divided')).toBe(true);
    app.select('');
    await traversed();
    expect(card.classList.contains('bl-surface')).toBe(true);
    column.appendChild(document.createElement('div')).className = 'bl-deck-part-separator';
    app.select('second');
    await traversed();
    expect(sheet()?.contains(named('comments'))).toBe(true);
    expect(panes()).toHaveLength(0);
  } finally {
    app.dispose();
  }
});

test('a side detail uses the available frame and carries its single editor into the compact sheet', async () => {
  const resize = viewport(1280, 720);
  const saved = globalThis.ResizeObserver;
  let measure: (width: number) => void = () => {};
  globalThis.ResizeObserver = class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(element: Element) {
      if (element !== app.shell) return;
      measure = (width) =>
        this.callback(
          [
            {
              target: element,
              borderBoxSize: [{ inlineSize: width, blockSize: 700 }],
            } as unknown as ResizeObserverEntry,
          ],
          this,
        );
    }
    disconnect() {}
    unobserve() {}
  };
  const app = localDetail(true);
  try {
    app.shell.style.setProperty('--bl-panel-gap', '8px');
    navigationPush(post);
    await traversed();
    app.select('first');
    await traversed();
    const opener = named('post');
    if (!opener) throw new Error('missing opener');
    opener.dataset.bloomScheme = 'dark';
    opener.dataset.bloomScope = 'test';
    measure(804);
    await new Promise(requestAnimationFrame);
    await traversed();
    const detail = named('comments');
    const input = detail?.querySelector('textarea');
    if (!detail || !input) throw new Error('missing comments');
    expect(sheet()?.contains(detail)).toBe(true);
    expect(detail.closest('[data-bloom-scheme=dark]')).toBeTruthy();
    input.value = 'unsent';
    measure(950);
    await new Promise(requestAnimationFrame);
    await traversed();
    const row = document.querySelector('.bl-related-panels[data-beside]');
    expect(row?.querySelector('[role="separator"]')).toBeNull();
    expect(row?.children[0]?.contains(named('post'))).toBe(true);
    expect(row?.children[1]?.contains(detail)).toBe(true);
    expect(row?.children[1]?.getAttribute('data-bloom-scheme')).toBe('dark');
    expect(row?.children[1]?.getAttribute('data-bloom-scope')).toBe('test');
    opener.dataset.bloomScheme = 'light';
    await traversed();
    expect(row?.children[1]?.getAttribute('data-bloom-scheme')).toBe('light');
    expect(sheet()).toBeNull();
    resize(390, 840);
    await traversed();
    expect(sheet()?.contains(input)).toBe(true);
    expect(input.value).toBe('unsent');
    expect(app.builds()).toBe(1);
    sheet()?.querySelector<HTMLButtonElement>('[aria-label="Close"]')?.click();
    await traversed();
    expect(app.selection()).toBe('');
    expect(panes()).toHaveLength(0);
    expect(location.pathname).toBe('/post/abc');
  } finally {
    globalThis.ResizeObserver = saved;
    app.dispose();
  }
});

// `NavigationStack(beside:)`: a route drawn beside its opener through the beside sheet's panel where both fit, pushed over it (never a
// sheet) where they do not, its address its own, Back returning to the opener, a resize moving it between the two.
test('a beside route is the trailing companion where both fit and a pushed screen where they do not', async () => {
  const resize = viewport(1280, 720);
  const saved = globalThis.ResizeObserver;
  let measure: (width: number) => void = () => {};
  let shellOf: () => HTMLElement = () => document.body;
  globalThis.ResizeObserver = class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(element: Element) {
      if (element !== shellOf()) return;
      measure = (width) =>
        this.callback(
          [
            {
              target: element,
              borderBoxSize: [{ inlineSize: width, blockSize: 700 }],
            } as unknown as ResizeObserverEntry,
          ],
          this,
        );
    }
    disconnect() {}
    unobserve() {}
  };
  const shell = document.body.appendChild(document.createElement('div'));
  shell.dataset.blId = 'app-shell-main';
  shellOf = () => shell;
  const dispose = mount(
    () =>
      navigationRoot(
        [],
        [],
        undefined,
        (route: { kind: string }) => {
          const page = VStack(Text(route.kind));
          page.dataset.name = route.kind;
          return m$topToolbar(page, TopToolbar(route.kind));
        },
        [],
        [],
        [{ kind: 'likes', id: '' }],
      ),
    shell,
  );
  try {
    navigationPush(post);
    await traversed();
    const opener = named('post');
    navigationPush(likes);
    await traversed();
    measure(1200);
    await new Promise(requestAnimationFrame);
    await traversed();
    // Beside: the beside sheet's row, the opener and its companion, no separator, no sheet, the route's own address.
    const row = document.querySelector('.bl-related-panels[data-beside]');
    expect(row?.children[0]?.contains(opener)).toBe(true);
    expect(row?.children[1]?.contains(named('likes'))).toBe(true);
    expect(row?.querySelector('[role="separator"]')).toBeNull();
    expect(sheet()).toBeNull();
    expect(location.pathname).toBe('/likes/abc');
    expect(opener?.closest('[hidden]')).toBeNull();
    // Too narrow for both: an ordinary pushed screen over its opener, never a sheet, the same screens.
    measure(700);
    await new Promise(requestAnimationFrame);
    await traversed();
    expect(document.querySelector('.bl-related-panels')).toBeNull();
    expect(sheet()).toBeNull();
    expect(opener?.closest('[hidden]')).not.toBeNull();
    expect(named('likes')?.closest('[hidden]')).toBeNull();
    // A phone: pushed too.
    resize(390, 840);
    await traversed();
    expect(sheet()).toBeNull();
    expect(opener?.closest('[hidden]')).not.toBeNull();
    // Wide again: beside, the same opener.
    resize(1280, 720);
    measure(1200);
    await new Promise(requestAnimationFrame);
    await traversed();
    expect(
      document.querySelector('.bl-related-panels[data-beside]')?.children[0]?.contains(opener),
    ).toBe(true);
    // Back returns to the opener as it was.
    navigationBack();
    await traversed();
    expect(location.pathname).toBe('/post/abc');
    expect(named('post')).toBe(opener);
    expect(opener?.closest('[hidden]')).toBeNull();
    expect(document.querySelector('.bl-related-panels')).toBeNull();
  } finally {
    globalThis.ResizeObserver = saved;
    dispose();
  }
});

test('a direct link to a beside route shows it on its own', async () => {
  viewport(1280, 720);
  history.replaceState(null, '', '/likes/abc');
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
          return page;
        },
        [],
        [],
        [{ kind: 'likes', id: '' }],
      ),
    shell,
  );
  try {
    await traversed();
    expect(named('likes')?.closest('[hidden]')).toBeNull();
    expect(document.querySelector('.bl-related-panels')).toBeNull();
    expect(sheet()).toBeNull();
  } finally {
    dispose();
  }
});
