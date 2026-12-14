/** @jest-environment jsdom */
// The place a screen claims, rather than browser layout. The browser lays out its
// host with the same generated stylesheet as an app.
import {
  $deferred,
  $lazy,
  DeckPanel,
  DeckPart,
  DeckRow,
  installRoutes,
  m$colorPalette,
  m$expandedPanel,
  m$grow,
  m$id,
  mount,
  Text,
} from '../index';
import { COVERED, coveredChanged } from '../marks';
import { keepPanelFrame, morph } from '../morph';
import { motion } from '../tokens.generated';
import { STYLESHEET } from '../styles.generated';
import { parseSheet, resolve } from './cascade';
import { navigationPush, navigationRoot } from '../navigator';
import { MOVED, resetScrollPlaces } from '../scroll-restoration';
import { traversed } from './traversal';

const box = (id: string, ...children: HTMLElement[]) => {
  const node = document.createElement('div');
  node.dataset.blId = id;
  node.append(...children);
  return node;
};

const column = (id: string, ...children: HTMLElement[]) => {
  const node = box(id, ...children);
  node.className = 'bl-deck-panel';
  node.dataset.deckId = id;
  node.style.setProperty('--bl-pw', '390px');
  return node;
};

afterEach(() => {
  document.body.replaceChildren();
  jest.restoreAllMocks();
});

const panel = (name: string) => DeckPanel(DeckPart(Text(name)));
const loadedDeck = () => DeckRow(panel('Home'), panel('Another'));

it('keeps a lazy Deck with a palette in its growing shell during and after loading', async () => {
  const shell = box('app-shell-deck-column');
  document.body.append(shell);
  const deck = $lazy('Deck', async () => ({ Deck: loadedDeck }));
  const dispose = mount(
    () =>
      m$grow(
        $deferred(
          () => m$colorPalette(deck({}), []),
          () => DeckRow(panel('Home')),
        ),
      ),
    shell,
  );
  try {
    const row = () => shell.querySelector(':scope > [data-grows] > .bl-deck-row');
    expect(row()?.textContent).toBe('Home');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(row()?.textContent).toBe('HomeAnother');
  } finally {
    dispose();
  }
});

it('gives the main panel the context and corner room only while its screen is in front', async () => {
  const main = box('app-shell-main');
  const context = box('app-shell-context-column');
  const row = box('app-shell-row', main, context);
  const layer = box('app-shell-layer', row, box('app-shell-corner'));
  document.body.append(layer);
  const dispose = mount(() => m$expandedPanel(Text('Catalog'), 'main'), main);
  try {
    await Promise.resolve();
    expect(row.dataset.blExpanded).toBe('main');
    expect(layer.dataset.blExpanded).toBe('main');
    main.setAttribute(COVERED, '');
    coveredChanged();
    await Promise.resolve();
    expect(row.dataset.blExpanded).toBeUndefined();
    expect(layer.dataset.blExpanded).toBeUndefined();
    main.removeAttribute(COVERED);
    coveredChanged();
    await Promise.resolve();
    expect(row.dataset.blExpanded).toBe('main');
    expect(context.isConnected).toBe(true);
  } finally {
    dispose();
  }
  await Promise.resolve();
  expect(row.dataset.blExpanded).toBeUndefined();
  expect(layer.dataset.blExpanded).toBeUndefined();
});

it('follows the front screen through push and Back without rebuilding the rail', async () => {
  resetScrollPlaces();
  history.replaceState(null, '', '/');
  installRoutes({ root: 'home', routes: { home: [], catalog: [], post: [] }, tabs: [] }, {});
  const main = box('app-shell-main');
  const filter = document.createElement('input');
  filter.value = 'Local filter';
  const row = box('app-shell-row', main, box('app-shell-context-column', filter));
  document.body.append(row);
  const dispose = mount(
    () =>
      navigationRoot<string>([], [], undefined, (kind) =>
        kind === 'catalog' ? m$expandedPanel(Text(kind), 'main') : Text(kind),
      ),
    main,
  );
  try {
    await traversed();
    expect(row.dataset.blExpanded).toBeUndefined();
    navigationPush('catalog');
    await traversed();
    expect(location.pathname).toBe('/catalog');
    expect(row.dataset.blExpanded).toBe('main');
    navigationPush('post');
    await traversed();
    expect(row.dataset.blExpanded).toBeUndefined();
    history.back();
    await traversed();
    expect(row.dataset.blExpanded).toBe('main');
    history.back();
    await traversed();
    expect(row.dataset.blExpanded).toBeUndefined();
    expect(row.querySelector('input')).toBe(filter);
    expect(filter.value).toBe('Local filter');
  } finally {
    dispose();
  }
});

// The stylesheet and the frames given to Web Animations are real. jsdom has
// no animation clock, so sample their declared geometry at half travel.
it('resizes a live row and its neighbour together and reverses in place on Back', async () => {
  const sheet = parseSheet(STYLESHEET, { media: (q) => !q.includes('reduce') });
  const main = box('app-shell-main');
  const context = box('app-shell-context-column');
  const row = m$id(box('row', box('app-shell-sticky-column'), main, context), 'app-shell-row');
  row.style.maxWidth = '1238px';
  main.style.width = '620px';
  context.style.width = '350px';
  document.body.append(row);
  const clock = () => ({ reverse: jest.fn(), cancel: jest.fn(), onfinish: () => {} });
  const width = clock();
  const rail = clock();
  const resize = jest.fn(() => width);
  const fold = jest.fn((_frames: Keyframe[]) => rail);
  row.animate = resize as unknown as HTMLElement['animate'];
  context.animate = fold as unknown as HTMLElement['animate'];
  const skipTransition = jest.fn();
  type Doc = { startViewTransition?: (update: () => Promise<void>) => unknown };
  (document as Doc).startViewTransition = (update) => {
    const done = update();
    return { ready: done, finished: done, updateCallbackDone: done, skipTransition };
  };
  let dispose: (() => void) | undefined;
  try {
    await new Promise(requestAnimationFrame);
    morph(() => {
      dispose = mount(() => m$expandedPanel(Text('Watch'), 'main'), main);
    });
    await traversed();
    expect(skipTransition).toHaveBeenCalledTimes(1);
    expect(resize).toHaveBeenCalledWith([{ width: 'min(100%, 1238px)' }, { width: '100%' }], {
      ...motion.expand,
      fill: 'both',
    });
    expect(row.dataset.blFolding).toBe('main');
    expect(resolve(sheet, main, 'flex')).toBe('1 1 0');
    expect(resolve(sheet, context, 'display') ?? '').not.toMatch(/none/);
    expect(fold).toHaveBeenCalledWith([{ flexBasis: '350px' }, { flexBasis: '0px' }], {
      ...motion.expand,
      fill: 'both',
    });
    const [start, end] = fold.mock.calls[0]?.[0] ?? [];
    const half =
      (Number.parseFloat(String(start?.flexBasis)) + Number.parseFloat(String(end?.flexBasis))) / 2;
    expect(half).toBe(175);
    // Back keeps the same live animations and reverses them from this size.
    dispose?.();
    dispose = undefined;
    await traversed();
    expect(rail.reverse).toHaveBeenCalledTimes(1);
    expect(width.reverse).toHaveBeenCalledTimes(1);
    expect(row.dataset.blFolding).toBe('main');
    width.onfinish();
    expect(row.dataset.blFolding).toBeUndefined();
    expect(row.dataset.blExpanded).toBeUndefined();
    expect(rail.cancel).toHaveBeenCalledTimes(1);
  } finally {
    dispose?.();
    delete (document as Doc).startViewTransition;
  }
});

it('an expanded split stays in its own column', async () => {
  const detail = box('app-shell-detail');
  const split = box('app-shell-split', box('app-shell-collection'), detail);
  const first = column('a', split);
  const second = column('b');
  document.body.append(first, second);
  const dispose = mount(() => m$expandedPanel(Text('Read'), 'detail'), detail);
  try {
    await Promise.resolve();
    expect(split.dataset.blExpanded).toBe('detail');
    expect(first.dataset.blExpanded).toBeUndefined();
    expect(second.dataset.blExpanded).toBeUndefined();
  } finally {
    dispose();
  }
});

it('follows the same stack into its own Deck column and back without changing saved widths', async () => {
  const stack = box('stack');
  const main = box('app-shell-main', stack);
  const row = box('app-shell-row', main);
  const a = column('a');
  const b = column('b');
  document.body.append(row, a, b);
  const dispose = mount(() => m$expandedPanel(Text('Catalog'), 'main'), stack);
  try {
    await Promise.resolve();
    b.append(stack);
    stack.dispatchEvent(new Event(MOVED));
    await Promise.resolve();
    expect(row.dataset.blExpanded).toBeUndefined();
    expect(a.dataset.blExpanded).toBeUndefined();
    expect(b.dataset.blExpanded).toBe('main');
    expect(b.style.getPropertyValue('--bl-pw')).toBe('390px');
    main.append(stack);
    stack.dispatchEvent(new Event(MOVED));
    await Promise.resolve();
    expect(row.dataset.blExpanded).toBe('main');
    expect(b.dataset.blExpanded).toBeUndefined();
  } finally {
    dispose();
  }
});

it('reveals a column as it widens during navigation without scrolling when a Deck restores', async () => {
  const first = column('first');
  const second = column('second');
  const row = box('deck', first, second);
  row.className = 'bl-deck-row';
  document.body.append(row);
  first.scrollIntoView = jest.fn();
  second.scrollIntoView = jest.fn();
  const home = mount(() => m$expandedPanel(Text('Home'), 'main'), first);
  let other: (() => void) | undefined;
  try {
    await Promise.resolve();
    await Promise.resolve();
    expect(first.scrollIntoView).not.toHaveBeenCalled();
    row.dataset.deckReady = '';
    document.documentElement.setAttribute('data-bl-morphing', '');
    other = mount(() => m$expandedPanel(Text('Watch'), 'main'), second);
    await Promise.resolve();
    await Promise.resolve();
    expect(second.scrollIntoView).toHaveBeenCalledWith({
      inline: 'nearest',
      block: 'nearest',
      behavior: 'smooth',
    });
    expect(first.scrollIntoView).not.toHaveBeenCalled();
    other();
    other = undefined;
    await Promise.resolve();
    expect(first.dataset.blExpanded).toBe('main');
    expect(second.dataset.blExpanded).toBeUndefined();
  } finally {
    document.documentElement.removeAttribute('data-bl-morphing');
    other?.();
    home();
  }
});

it.each([true, false])(
  'the mode switch animates arriving panels only when allowed (reduce motion = %s)',
  async (reduced) => {
    const saved = window.matchMedia;
    window.matchMedia = () => ({ matches: reduced }) as MediaQueryList;
    const stack = box('stack');
    const main = box('app-shell-main', stack);
    const context = box('app-shell-context-column');
    main.style.width = '620px';
    context.style.width = '350px';
    const first = column('first');
    first.dataset.deckFixed = '';
    const peer = column('peer');
    main.animate = jest.fn();
    first.animate = jest.fn();
    peer.animate = jest.fn();
    context.animate = jest.fn();
    document.body.append(box('app-shell-row', main, context), box('deck', first, peer));
    const dispose = keepPanelFrame(stack);
    try {
      await Promise.resolve();
      expect(context.animate).not.toHaveBeenCalled();
      first.append(stack);
      stack.dispatchEvent(new Event(MOVED));
      await Promise.resolve();
      expect(peer.animate).toHaveBeenCalledTimes(reduced ? 0 : 1);
      main.append(stack);
      stack.dispatchEvent(new Event(MOVED));
      await Promise.resolve();
      expect(context.animate).toHaveBeenCalledTimes(reduced ? 0 : 1);
    } finally {
      dispose();
      window.matchMedia = saved;
    }
  },
);
