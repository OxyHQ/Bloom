/** @jest-environment jsdom */
// The bottom toolbar's modes on the DOM (`docs/toolbar-contract.md` §10): one toolbar for the app, built once, that morphs as the screen in front
// asks (`.bottomToolbar(mode)`): `.tabs`, `.docked`, `.search(…)`, `.reply(…)`, `.hidden`, and a full-screen presentation hides it. jsdom lays
// nothing out: the elements, their attributes and the rules `nodes.css` gives them are what is asserted here; the geometry and the motion are
// measured in a real browser.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  $r,
  $signal,
  BottomBar,
  BottomSheet,
  BottomToolbar,
  Button,
  barTab,
  coverBottomToolbar,
  installRoutes,
  localeChanged,
  m$accessory,
  m$bottomToolbar,
  m$bottomToolbarMode,
  m$colorPreset,
  m$colorScope,
  m$id,
  m$onSearch,
  m$selection,
  m$padding,
  m$safeAreaPadding,
  m$sizing,
  m$stepsAsideForFullScreen,
  m$topToolbar,
  mount,
  provideCatalogLookup,
  ScrollView,
  Text,
  TopToolbar,
  VStack,
} from '../index';
import { bottomAccessoryHide, bottomAccessoryShow } from '../bottom-accessory';
import type { BottomToolbarModeValue } from '../bottom-toolbar-mode';
import type { Getter } from '../reactive';
import { Gallery, m$fullScreenCover } from '../gallery';
import { ownCall } from '../environment';
import { navigationPanel, navigationPush, navigationRoot } from '../navigator';
import { m$sheet } from '../sheet';

// jsdom has no `scrollTo` on an element: a box takes the place it is given, as the DOM's restoration writes it (`scroll-restoration.ts`, which
// runs a frame after a screen comes back; the test's navigations reached it whenever the machine was slow enough).
Element.prototype.scrollTo = function (this: Element, place?: ScrollToOptions | number) {
  if (typeof place === 'object' && place.top !== undefined) this.scrollTop = place.top;
} as typeof Element.prototype.scrollTo;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** Until `ready` holds (the press reaches the app a frame later, which a loaded machine delays), at most 2 s. */
async function until(ready: () => boolean): Promise<void> {
  for (let waited = 0; !ready() && waited < 2000; waited += 20) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

// One line, and no padding inside parentheses: the rules as written, whatever Biome's line breaks.
const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8')
  .replace(/\s+/g, ' ')
  .replace(/\( /g, '(')
  .replace(/ \)/g, ')');

const tabs = [
  { route: { kind: 'home' }, title: 'Home', icon: 'home' },
  { route: { kind: 'chat' }, title: 'Chat', icon: 'chat' },
];

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
});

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
    { home: ['M1 1', 'M2 2'], chat: ['M3 3'], image: ['M4 4'] },
  );
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
});

const bar = () => document.querySelector<HTMLElement>('.bl-bottom-bar')!;
const layer = (name: string) =>
  bar().querySelector<HTMLElement>(`:is(.bl-bottom-island,.bl-bottom-composer-field) > ${name}`);
const companion = (kind: string) =>
  bar().querySelector<HTMLElement>(`.bl-bottom-companion-layer[data-for="${kind}"]`);

/** A reply mode as the compiler builds `BottomToolbarMode.reply(…)` and its builders. */
function reply(
  text: () => string,
  onText: (words: string) => void,
  extra: Partial<BottomToolbarModeValue> = {},
): Getter<BottomToolbarModeValue> {
  return $r(() => ({ kind: 'reply', prompt: 'Reply to @nate', text: text(), onText, ...extra }));
}

describe('safe area padding', () => {
  it('adds cutouts to directional margins before or after regular padding', () => {
    const first = m$safeAreaPadding(m$padding(VStack(), 'horizontal', 20), 'horizontal');
    const second = m$padding(m$safeAreaPadding(VStack(), 'horizontal'), 'horizontal', 20);
    for (const v of [first, second]) {
      expect(v.style.paddingInlineStart).toContain('20px + var(--bl-safe-inline-start)');
      expect(v.style.paddingInlineEnd).toContain('20px + var(--bl-safe-inline-end)');
      expect(v.style.getPropertyValue('--bl-safe-left')).toBe('env(safe-area-inset-left, 0px)');
      expect(v.style.getPropertyValue('--bl-safe-right')).toBe('env(safe-area-inset-right, 0px)');
    }
  });

  it('keeps the base length when the edge or the padding changes', async () => {
    const [edge, change] = $signal('top');
    const [length, resize] = $signal(8);
    const view = m$safeAreaPadding(m$padding(VStack(), 'top', length), edge);
    // jsdom reorders env() arguments inside calc(). Check the axis and the
    // base here. The browser geometry test checks the actual computed sum.
    expect(view.style.paddingTop).toMatch(/8px \+ env\(.*safe-area-inset-top/);
    resize(16);
    await settle();
    expect(view.style.paddingTop).toMatch(/16px \+ env\(.*safe-area-inset-top/);
    change('bottom');
    await settle();
    expect(view.style.paddingTop).toBe('16px');
    expect(view.style.paddingBottom).toContain('safe-area-inset-bottom');
    change('top');
    await settle();
    expect(view.style.paddingBottom).toBe('');
    expect(view.style.paddingTop.match(/env/g)).toHaveLength(1);
  });
});

describe('one toolbar', () => {
  it('lends the active screen theme to external tabs without recolouring the shell', async () => {
    const [scheme, change] = $signal('dark');
    const [preset, choose] = $signal('mono');
    const dispose = mount(() => {
      const stack = navigationRoot([], [], undefined, (route: string) => {
        if (route !== 'home')
          return m$topToolbar(VStack(m$colorScope(Text('Media'), 'dark')), TopToolbar('Chat'));
        return m$topToolbar(
          m$colorScope(m$colorPreset(ScrollView(Text('Movies')), preset), scheme),
          TopToolbar('Watch'),
        );
      });
      const panel = VStack(stack);
      panel.classList.add('bl-card-panel');
      return m$colorScope(VStack(panel, BottomBar(barTab('Home', 'home', 'M0 0'))), 'light');
    }, document.body);
    await settle();
    const one = bar();
    const palette = one.dataset.bloomScope;
    expect(one.dataset.mode).toBe('tabs');
    expect(one.dataset.bloomScheme).toBe('dark');
    expect(one.style.colorScheme).toBe('dark');
    expect(palette).toBeTruthy();
    expect(one.parentElement?.dataset.bloomScheme).toBe('light');
    change('light');
    choose('orange');
    await settle();
    expect(one.dataset.bloomScheme).toBe('light');
    expect(one.dataset.bloomScope).not.toBe(palette);
    navigationPush({ kind: 'chat' });
    change('dark');
    await settle();
    expect(bar()).toBe(one);
    expect(one.dataset.bloomScheme).toBeUndefined();
    expect(one.style.colorScheme).toBe('');
    expect(one.dataset.bloomScope).toBeUndefined();
    navigationPush({ kind: 'home' });
    await settle();
    expect(one.dataset.bloomScheme).toBe('dark');
    dispose();
    await settle();
    expect(one.dataset.bloomScheme).toBeUndefined();
    expect(one.dataset.bloomScope).toBeUndefined();
  });

  it('themes the stack’s bare bar from its own screen, keeping reply and docked modes', async () => {
    const [draft, setDraft] = $signal('');
    const dispose = mount(
      () =>
        navigationRoot(tabs, [], undefined, (route: string) =>
          route === 'home'
            ? m$bottomToolbarMode(m$colorScope(VStack(Text('reel')), 'dark'), { kind: 'docked' })
            : m$bottomToolbarMode(
                m$colorScope(VStack(Text('post')), 'light'),
                reply(draft, setDraft),
              ),
        ),
      document.body,
    );
    const one = bar();
    ownCall(one, 'style', ['bare']);
    await settle();
    expect(one.dataset.mode).toBe('docked');
    expect(one.dataset.bloomScheme).toBe('dark');
    navigationPush({ kind: 'chat' });
    await settle();
    expect(one.dataset.appearance).toBe('bare');
    expect(one.dataset.mode).toBe('reply');
    expect(one.dataset.bloomScheme).toBe('light');
    dispose();
  });

  it('keeps an adjacent panel’s tabs separate from the active app screen, even while hidden', async () => {
    const [mode, change] = $signal<BottomToolbarModeValue>({ kind: 'hidden' });
    const dispose = mount(
      () =>
        VStack(
          navigationRoot([], [], undefined, () =>
            m$bottomToolbarMode(
              m$topToolbar(m$colorScope(ScrollView(), 'dark'), TopToolbar('Watch')),
              mode,
            ),
          ),
          BottomBar(barTab('Home', 'home', 'M0 0')),
          navigationPanel(
            'other',
            () => false,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            () =>
              navigationRoot(tabs, [], undefined, () =>
                m$topToolbar(m$colorScope(ScrollView(), 'light'), TopToolbar('Other')),
              ),
          ),
        ),
      document.body,
    );
    await settle();
    const [app, other] = document.querySelectorAll<HTMLElement>('.bl-bottom-bar');
    expect(app?.dataset.mode).toBe('hidden');
    expect(other?.dataset.mode).toBe('tabs');
    expect(other?.dataset.bloomScheme).toBe('light');
    change({ kind: 'tabs' });
    await settle();
    expect(app?.dataset.mode).toBe('tabs');
    expect(app?.dataset.bloomScheme).toBe('dark');
    expect(other?.dataset.bloomScheme).toBe('light');
    dispose();
  });

  it('morphs the same element between modes: never mounted again', async () => {
    const [draft, setDraft] = $signal('');
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, (route: string) =>
          route === 'chat'
            ? m$bottomToolbarMode(VStack(Text('chat')), reply(draft, setDraft))
            : VStack(Text(route)),
        )) as never,
      document.body,
    );
    await settle();
    const one = bar();
    const island = one.querySelector('.bl-bottom-island');
    const rail = layer('.bl-bottom-tabs');
    expect(one.dataset.mode).toBe('tabs');
    expect(rail?.hasAttribute('data-shown')).toBe(true);
    document.querySelectorAll<HTMLElement>('.bl-bottom-tab')[1]?.click();
    await until(() => one.dataset.mode === 'reply');
    expect(bar()).toBe(one);
    expect(one.querySelector('.bl-bottom-island')).toBe(island);
    expect(one.dataset.mode).toBe('reply');
    // The same navigation stays available below the screen's composer.
    expect(layer('.bl-bottom-tabs')).toBe(rail);
    expect(rail?.hasAttribute('data-shown')).toBe(true);
    expect(rail?.inert).toBe(false);
    expect(one.firstElementChild?.classList.contains('bl-bottom-composer')).toBe(true);
    expect(one.querySelector('.bl-bottom-composer .bl-bottom-reply')).toBeTruthy();
    expect(layer('.bl-bottom-reply')?.hasAttribute('data-shown')).toBe(true);
    dispose();
  });

  it('paints a screen that opens in `.reply` with both rows in its first frame', () => {
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, (route: string) =>
          m$bottomToolbarMode(
            VStack(Text(route)),
            reply(
              () => '',
              () => {},
            ),
          ),
        )) as never,
      document.body,
    );
    // No frame, no microtask: what the first paint shows.
    expect(bar().dataset.mode).toBe('reply');
    expect(bar().dataset.shape).toBe('tabs');
    expect(layer('.bl-bottom-reply')?.hasAttribute('data-shown')).toBe(true);
    expect(layer('.bl-bottom-tabs')?.hasAttribute('data-shown')).toBe(true);
    dispose();
  });

  it('is followed by a bar the app draws itself, through the channel the stack publishes', async () => {
    const dispose = mount(
      (() =>
        VStack(
          navigationRoot([], [], undefined, () =>
            m$bottomToolbarMode(VStack(Text('reel')), { kind: 'docked' }),
          ),
          BottomBar(barTab('Home', 'home', 'M0 0')),
        )) as never,
      document.body,
    );
    await settle();
    expect(bar().dataset.mode).toBe('docked');
    dispose();
  });
});

describe('the reply composer', () => {
  it('at rest, focused, with words (Send) and empty again (no Send)', async () => {
    const [draft, setDraft] = $signal('');
    const sent = jest.fn();
    const expanded = jest.fn();
    const pick = jest.fn();
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, () =>
          m$bottomToolbarMode(
            VStack(Text('post')),
            reply(draft, setDraft, {
              picture: { name: 'Nate' },
              actions: [{ icon: 'image', label: 'Gallery', press: pick }],
              expand: expanded,
              submit: sent,
            }),
          ),
        )) as never,
      document.body,
    );
    await settle();
    const pill = layer('.bl-bottom-reply')!;
    const field = pill.querySelector<HTMLTextAreaElement>('textarea')!;
    // At rest: the reader's avatar, the placeholder, the actions and Expand; the companion slot is empty.
    expect(pill.querySelector('.bl-bottom-reply-avatar .bl-avatar')).not.toBeNull();
    expect(field.placeholder).toBe('Reply to @nate');
    const gallery = pill.querySelector<HTMLElement>('.bl-bottom-reply-actions > .bl-button')!;
    expect(gallery.getAttribute('aria-label')).toBe('Gallery');
    expect(gallery.querySelector('path')?.getAttribute('d')).toBe('M4 4');
    gallery.click();
    expect(pick).toHaveBeenCalledTimes(1);
    expect(pill.querySelector<HTMLElement>('.bl-bottom-reply-expand')?.hidden).toBe(false);
    expect(bar().dataset.companion).toBe('tabs');
    expect(companion('reply')?.hasAttribute('data-shown')).toBe(false);
    // Focused: in place, the bar says so (the avatar goes, the island rides the keyboard: `nodes.css`).
    field.focus();
    expect(bar().hasAttribute('data-focused')).toBe(true);
    // With words: the screen has them, the actions give way (`data-words`) and Send comes in the companion slot.
    field.value = 'Nice';
    field.dispatchEvent(new Event('input'));
    await settle();
    expect(draft()).toBe('Nice');
    expect(bar().hasAttribute('data-words')).toBe(true);
    expect(bar().dataset.companion).toBe('tabs');
    expect(bar().querySelector('.bl-bottom-composer .bl-bottom-send')).toBeTruthy();
    const send = companion('reply')!;
    expect(send.hasAttribute('data-shown')).toBe(true);
    expect(companion('tabs')?.hasAttribute('data-shown')).toBe(true);
    send.querySelector<HTMLElement>('.bl-bottom-send')!.click();
    expect(sent).toHaveBeenCalledWith('Nice');
    pill.querySelector<HTMLElement>('.bl-bottom-reply-expand')!.click();
    expect(expanded).toHaveBeenCalledWith('Nice');
    // Empty again (the screen cleared its draft): Send goes.
    setDraft('');
    await settle();
    expect(field.value).toBe('');
    expect(bar().hasAttribute('data-words')).toBe(false);
    expect(bar().dataset.companion).toBe('tabs');
    expect(send.hasAttribute('data-shown')).toBe(false);
    expect(send.inert).toBe(true);
    field.blur();
    expect(bar().hasAttribute('data-focused')).toBe(false);
    dispose();
  });

  it('is drawn as §10 measures it: a 48 pill 8 from the sides and 22 above the gesture area, growing to 4 lines, riding the keyboard 12 above it', () => {
    // A standalone bar keeps its original geometry. A panel supplies its
    // own values for the same variables when it hosts the bar.
    expect(css).toContain(
      '.bl-bottom-bar:is([data-shape="search"], [data-shape="reply"]) > .bl-bottom-dock { align-items: flex-end; gap: 8px; padding: 0 var(--bl-dock-side, 8px) var(--bl-dock-foot, calc(22px + env(safe-area-inset-bottom, 0px))); }',
    );
    expect(css).toContain(
      '.bl-bottom-bar:is([data-shape="search"], [data-shape="reply"]) .bl-bottom-island { --bl-island-basis: 100%; --bl-island-height: var(--bl-field-edge, 48px); --bl-island-radius: calc(var(--bl-field-edge, 48px) / 2);',
    );
    expect(css).toContain(
      '.bl-bottom-bar[data-shape="reply"] .bl-bottom-island { --bl-island-height: auto; min-block-size: var(--bl-field-edge, 48px); }',
    );
    expect(css).toMatch(
      /\.bl-bottom-reply-field \{[^}]*field-sizing: content;[^}]*max-block-size: calc\(22px \* 4\);/,
    );
    expect(css).toMatch(/\.bl-bottom-reply-avatar \{[^}]*inline-size: 24px; block-size: 24px;/);
    expect(css).toMatch(
      /\.bl-bottom-search-field, \.bl-bottom-reply \{[^}]*padding-inline: 12px 4px;/,
    );
    expect(css).toContain(
      '.bl-bottom-companion :is(.bl-bottom-send, .bl-bottom-close) { inline-size: var(--bl-field-edge, 48px); block-size: var(--bl-field-edge, 48px);',
    );
    expect(css).toContain('--bl-toolbar-foot: max(env(safe-area-inset-bottom, 0px), 12px);');
    expect(css).toContain('padding-bottom: var(--bl-toolbar-foot);');
    expect(css).toContain(
      '.bl-bottom-bar[data-focused]:is([data-shape="search"], [data-shape="reply"]) > .bl-bottom-dock { translate: 0 calc(-1 * max(0px, var(--bl-keyboard-inset, 0px) + 12px - var(--bl-toolbar-foot, 0px) - var(--bl-dock-foot, calc(22px + env(safe-area-inset-bottom, 0px)))));',
    );
  });
});

describe('the companion slot', () => {
  it('holds the tabs’ search in `.tabs`, the close in `.search`, and the close goes back to the mode under it', async () => {
    const [query, setQuery] = $signal('');
    const [searching, setSearching] = $signal(false);
    const searched = jest.fn();
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, () =>
          m$bottomToolbarMode(
            VStack(Text('explore')),
            $r(
              (): BottomToolbarModeValue =>
                searching()
                  ? {
                      kind: 'search',
                      prompt: 'Search',
                      text: query(),
                      onText: setQuery,
                      submit: searched,
                    }
                  : { kind: 'tabs' },
            ),
          ),
        )) as never,
      document.body,
    );
    await settle();
    m$onSearch(bar() as never, () => setSearching(true), 'Search');
    expect(bar().dataset.companion).toBe('tabs');
    companion('tabs')!.querySelector<HTMLElement>('.bl-bottom-search-button')!.click();
    await settle();
    expect(bar().dataset.mode).toBe('search');
    expect(bar().dataset.companion).toBe('search');
    expect(companion('tabs')?.hasAttribute('data-shown')).toBe(false);
    const input = layer('.bl-bottom-search-field')!.querySelector('input')!;
    expect(input.labels?.[0]).toBe(layer('.bl-bottom-search-field'));
    expect(document.activeElement).toBe(input);
    input.value = 'bloom';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(searched).toHaveBeenCalledWith('bloom');
    // ×: the words go and the toolbar is the mode under the search (the tabs), though the screen still asks for it.
    companion('search')!.querySelector<HTMLElement>('.bl-bottom-close')!.click();
    await settle();
    expect(query()).toBe('');
    expect(bar().dataset.mode).toBe('tabs');
    expect(bar().dataset.companion).toBe('tabs');
    // Once the screen asks for something else, its search opens again when it asks.
    setSearching(false);
    await settle();
    setSearching(true);
    await settle();
    expect(bar().dataset.mode).toBe('search');
    dispose();
  });
});

describe('search’s close', () => {
  const searchScreen = (
    searching: () => boolean,
    query: () => string,
    setQuery: (words: string) => void,
    close?: () => void,
  ) =>
    navigationRoot(tabs, [], undefined, () =>
      m$bottomToolbarMode(
        VStack(Text('explore')),
        $r(
          (): BottomToolbarModeValue =>
            searching()
              ? { kind: 'search', prompt: 'Search', text: query(), onText: setQuery, close }
              : { kind: 'tabs' },
        ),
      ),
    );

  it('`.onClose { }`: × runs the screen’s own, which decides what comes next; the words and the mode are the screen’s', async () => {
    const [query, setQuery] = $signal('bloom');
    const [searching, setSearching] = $signal(true);
    const closed = jest.fn(() => setSearching(false));
    const dispose = mount(
      (() => searchScreen(searching, query, setQuery, closed)) as never,
      document.body,
    );
    await settle();
    expect(bar().dataset.mode).toBe('search');
    companion('search')!.querySelector<HTMLElement>('.bl-bottom-close')!.click();
    await settle();
    expect(closed).toHaveBeenCalledTimes(1);
    // Bloom clears nothing and sets nothing aside: the screen set its mode back to the tabs.
    expect(query()).toBe('bloom');
    expect(bar().dataset.mode).toBe('tabs');
    setSearching(true);
    await settle();
    expect(bar().dataset.mode).toBe('search');
    dispose();
  });

  it('`.onClose { }` that keeps the search: the island stays a search (nothing set aside); Escape is the same close', async () => {
    const [query, setQuery] = $signal('');
    const closed = jest.fn();
    const dispose = mount(
      (() => searchScreen(() => true, query, setQuery, closed)) as never,
      document.body,
    );
    await settle();
    companion('search')!.querySelector<HTMLElement>('.bl-bottom-close')!.click();
    await settle();
    expect(bar().dataset.mode).toBe('search');
    const input = layer('.bl-bottom-search-field')!.querySelector('input')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(closed).toHaveBeenCalledTimes(2);
    expect(bar().dataset.mode).toBe('search');
    dispose();
  });
});

describe('the toolbar’s own words', () => {
  it('say Bloom’s words from the catalogs in the reader’s language, and English before any catalog', async () => {
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, () =>
          m$bottomToolbarMode(
            VStack(Text('post')),
            reply(
              () => 'hola',
              () => {},
              { expand: () => {}, submit: () => {} },
            ),
          ),
        )) as never,
      document.body,
    );
    await settle();
    const send = () => bar().querySelector('.bl-bottom-send')!.getAttribute('aria-label');
    const expand = () => bar().querySelector('.bl-bottom-reply-expand')!.getAttribute('aria-label');
    const close = () => bar().querySelector('.bl-bottom-close')!.getAttribute('aria-label');
    expect([send(), expand(), close()]).toEqual(['Send', 'Expand', 'Close']);
    // The standard library hands its catalogs' lookup (`runtime.ts`); a catalog in Spanish says Bloom's words in Spanish.
    const spanish: Record<string, string> = {
      'bloom.send': 'Enviar',
      'bloom.expand': 'Expandir',
      'bloom.close': 'Cerrar',
    };
    provideCatalogLookup((key, _args, _count, _locale, english) => spanish[key] ?? english ?? key);
    localeChanged('es');
    await settle();
    expect([send(), expand(), close()]).toEqual(['Enviar', 'Expandir', 'Cerrar']);
    provideCatalogLookup((_key, _args, _count, _locale, english) => english ?? '');
    localeChanged('en');
    dispose();
  });
});

describe('the modes that take the toolbar away', () => {
  it('`.hidden`: the bar takes no room and is out of reach; its dock slides down and fades on the bar’s motion', async () => {
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, () =>
          m$bottomToolbarMode(VStack(Text('camera')), { kind: 'hidden' }),
        )) as never,
      document.body,
    );
    await settle();
    expect(bar().dataset.mode).toBe('hidden');
    expect(bar().inert).toBe(true);
    expect(css).toMatch(/\.bl-bottom-bar\[data-mode="hidden"\] \{ block-size: 0; \}/);
    expect(css).toMatch(
      /\.bl-bottom-bar\[data-mode="hidden"\] > \.bl-bottom-dock \{ translate: 0 100%; visibility: hidden;/,
    );
    expect(css).toMatch(
      /\.bl-bottom-bar \{[^}]*transition: block-size 250ms cubic-bezier\(0\.2, 0\.8, 0\.2, 1\);/,
    );
    dispose();
  });

  it('a full-screen presentation hides it while it is up: a Gallery, a sheet sized `.fullScreen`', async () => {
    const dispose = mount(
      (() => navigationRoot(tabs, [], undefined, () => VStack(Text('feed')))) as never,
      document.body,
    );
    await settle();
    expect(bar().dataset.mode).toBe('tabs');
    // Any presentation that covers the window.
    const uncover = coverBottomToolbar();
    await settle();
    expect(bar().dataset.mode).toBe('hidden');
    uncover();
    uncover();
    await settle();
    expect(bar().dataset.mode).toBe('tabs');

    // The stories viewer: a `BottomSheet` sized `.fullScreen`.
    const [story, setStory] = $signal(true);
    const sheetHost = document.body.appendChild(document.createElement('div'));
    const closeSheet = mount(
      () =>
        m$sheet(
          Button(Text('Open')),
          story,
          (() => m$sizing(BottomSheet(Text('Story')), 'full-screen')) as never,
          $r(() => ({ onDismiss: () => setStory(false) })),
        ),
      sheetHost,
    );
    await settle();
    expect(bar().dataset.mode).toBe('hidden');
    setStory(false);
    await settle();
    expect(bar().dataset.mode).toBe('tabs');
    closeSheet();

    // `.fullScreenCover($open, Gallery(items))`.
    const [open, setOpen] = $signal(true);
    const galleryHost = document.body.appendChild(document.createElement('div'));
    const closeGallery = mount(
      () =>
        m$fullScreenCover(
          Button(Text('Open')),
          [open, setOpen] as const,
          Gallery([{ uri: 'https://example.test/a.jpg' }]),
        ),
      galleryHost,
    );
    await settle();
    expect(bar().dataset.mode).toBe('hidden');
    setOpen(false);
    await settle();
    expect(bar().dataset.mode).toBe('tabs');
    closeGallery();
    dispose();
  });

  it('a screen’s own bar takes the tabs’ place, and `{ tabs: true }` keeps them under it', async () => {
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, (route: string) =>
          route === 'chat'
            ? m$bottomToolbar(VStack(Text('chat')), Text('composer'), { tabs: true })
            : m$bottomToolbar(VStack(Text(route)), Text('publish')),
        )) as never,
      document.body,
    );
    await settle();
    expect(bar().dataset.mode).toBe('hidden');
    // A panel's bar (the shell's footer) asks nothing of the toolbar.
    const panel = mount(
      () => m$bottomToolbar(VStack(Text('shell')), Text('sign in'), { scope: 'panel' }),
      document.body.appendChild(document.createElement('div')),
    );
    await settle();
    expect(bar().dataset.mode).toBe('hidden');
    panel();
    dispose();
  });
});

describe('a screen inside an app’s foot bar', () => {
  // Mention's layout: every screen in its foot bar (`.bottomToolbar(AppFoot, { tabs: … })`), each declaring its own mode inside it.
  const footed = (inner: Getter<BottomToolbarModeValue>, tabs: () => boolean) =>
    navigationRoot(tabs_ as never, [], undefined, () =>
      m$bottomToolbar(
        m$bottomToolbarMode(VStack(Text('screen')), inner),
        Text('foot'),
        $r(() => ({ placement: 'overlay', foot: 'bleed', tabs: tabs() })),
      ),
    );
  const tabs_ = tabs;
  const foot = () =>
    [...document.querySelectorAll<HTMLElement>('.bl-screen-bottom-toolbar')].find(
      (one) => one.textContent === 'foot',
    )!;

  it('keeps the inner mode whatever the foot bar says, and the foot bar composed again never takes it', async () => {
    const [keeps, setKeeps] = $signal(true);
    const dispose = mount(
      (() =>
        footed(
          reply(
            () => '',
            () => {},
          ),
          keeps,
        )) as never,
      document.body,
    );
    await settle();
    expect(bar().dataset.mode).toBe('reply');
    setKeeps(false);
    await settle();
    expect(bar().dataset.mode).toBe('reply');
    dispose();
  });

  it('steps the foot bar aside, with the toolbar, while the screen inside declares `.hidden`', async () => {
    const [hidden, setHidden] = $signal(false);
    const dispose = mount(
      (() =>
        footed(
          $r((): BottomToolbarModeValue => ({ kind: hidden() ? 'hidden' : 'tabs' })),
          () => true,
        )) as never,
      document.body,
    );
    await settle();
    expect(bar().dataset.mode).toBe('tabs');
    expect(
      foot().closest('.bl-bottom-toolbar-screen')!.hasAttribute('data-bottom-toolbar-aside'),
    ).toBe(false);
    setHidden(true);
    await settle();
    expect(bar().dataset.mode).toBe('hidden');
    expect(
      foot().closest('.bl-bottom-toolbar-screen')!.hasAttribute('data-bottom-toolbar-aside'),
    ).toBe(true);
    dispose();
  });

  it('a screen’s own `.hidden` beside its own bar (the compiler applies it outside the bar) keeps the bar; the shell’s footer steps aside', async () => {
    const dispose = mount(
      (() =>
        m$bottomToolbar(
          navigationRoot(tabs, [], undefined, () =>
            // `Draft().bottomToolbar(.hidden).bottomToolbar(Publish)`, as the compiler writes it.
            m$bottomToolbarMode(m$bottomToolbar(VStack(Text('draft')), Text('publish')), {
              kind: 'hidden',
            }),
          ),
          Text('sign in'),
          { placement: 'overlay', foot: 'bleed', scope: 'panel', role: 'bar' },
        )) as never,
      document.body,
    );
    await settle();
    const hostOf = (words: string) =>
      [...document.querySelectorAll<HTMLElement>('.bl-screen-bottom-toolbar')]
        .find((one) => one.textContent === words)!
        .closest('.bl-bottom-toolbar-screen')!;
    expect(bar().dataset.mode).toBe('hidden');
    expect(hostOf('publish').hasAttribute('data-bottom-toolbar-aside')).toBe(false);
    expect(hostOf('sign in').hasAttribute('data-bottom-toolbar-aside')).toBe(true);
    dispose();
  });

  it('a shell’s footer (`scope: "panel"`) steps aside while the screen in front declares `.hidden`, and not for a screen’s own bar', async () => {
    const dispose = mount(
      (() =>
        m$bottomToolbar(
          navigationRoot(tabs, [], undefined, (route: string) => {
            const page = VStack(Text(route));
            return route === 'detail'
              ? m$bottomToolbarMode(page, { kind: 'hidden' })
              : route === 'chat'
                ? m$bottomToolbar(page, Text('publish'))
                : page;
          }),
          Text('sign in'),
          { placement: 'overlay', foot: 'bleed', scope: 'panel', role: 'bar' },
        )) as never,
      document.body,
    );
    const shell = () => document.querySelector<HTMLElement>('[data-bottom-toolbar-scope="panel"]')!;
    await settle();
    expect(shell().hasAttribute('data-bottom-toolbar-aside')).toBe(false);
    navigationPush({ kind: 'detail' });
    await until(() => shell().hasAttribute('data-bottom-toolbar-aside'));
    expect(shell().hasAttribute('data-bottom-toolbar-aside')).toBe(true);
    navigationPush({ kind: 'chat' });
    await until(() => !shell().hasAttribute('data-bottom-toolbar-aside'));
    expect(shell().hasAttribute('data-bottom-toolbar-aside')).toBe(false);
    dispose();
  });
});

describe('a shell’s own layer over the page', () => {
  it('`.stepsAsideForFullScreen()` (an `AppShell` corner) steps aside while the screen in front declares `.hidden` or a full-screen presentation is up', async () => {
    let corner: HTMLElement | undefined;
    const dispose = mount(
      (() =>
        VStack(
          navigationRoot(tabs, [], undefined, (route: string) =>
            route === 'detail'
              ? m$bottomToolbarMode(VStack(Text('composer')), { kind: 'hidden' })
              : VStack(Text(route)),
          ),
          (corner = m$stepsAsideForFullScreen(VStack(Text('Scan to get the app'))) as HTMLElement),
        )) as never,
      document.body,
    );
    await settle();
    expect(corner!.hasAttribute('data-full-screen-aside')).toBe(false);
    navigationPush({ kind: 'detail' });
    await until(() => corner!.hasAttribute('data-full-screen-aside'));
    expect(corner!.hasAttribute('data-full-screen-aside')).toBe(true);
    navigationPush({ kind: 'chat' });
    await until(() => !corner!.hasAttribute('data-full-screen-aside'));
    expect(corner!.hasAttribute('data-full-screen-aside')).toBe(false);
    const cover = coverBottomToolbar();
    await settle();
    expect(corner!.hasAttribute('data-full-screen-aside')).toBe(true);
    cover();
    await settle();
    expect(corner!.hasAttribute('data-full-screen-aside')).toBe(false);
    expect(css).toContain('[data-full-screen-aside] { display: none; }');
    dispose();
  });
});

describe('the content’s safe area at the foot', () => {
  it('adds nothing while the toolbar takes its room at the page’s foot (`.tabs`, `.docked`), the device’s inset while it takes none', () => {
    const real = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    type Report = (entries: { borderBoxSize: { blockSize: number }[] }[]) => void;
    let report: Report | undefined;
    // The bar's own observer: the one that observes the bar.
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      constructor(private readonly callback: Report) {}
      observe(target: Element) {
        if (target.classList.contains('bl-bottom-bar')) report = this.callback;
      }
      unobserve() {}
      disconnect() {}
    };
    const root = document.documentElement.style;
    const caption = m$safeAreaPadding(VStack(Text('caption')), 'bottom', 'content');
    expect(caption.style.paddingBottom).toContain(
      'var(--bl-content-foot, env(safe-area-inset-bottom, 0px))',
    );
    expect(m$safeAreaPadding(VStack(Text('x')), 'bottom').style.paddingBottom).not.toContain(
      '--bl-content-foot',
    );
    const docked = BottomBar(barTab('Home', 'home', 'M0 0'));
    document.body.appendChild(docked);
    // The docked tabs take 78 at the foot: the page ends at their top edge, so the caption's foot adds nothing.
    report?.([{ borderBoxSize: [{ blockSize: 78 }] }]);
    expect(root.getPropertyValue('--bl-content-foot')).toBe('0px');
    // Hidden (a full-screen route, a screen's own bar in the tabs' place): no room, the device's inset again.
    report?.([{ borderBoxSize: [{ blockSize: 0 }] }]);
    expect(root.getPropertyValue('--bl-content-foot')).toBe('');
    docked.remove();
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = real;
  });
});

describe('folding to an accessory', () => {
  const playerTabs: BottomToolbarModeValue = { kind: 'tabs', collapseToAccessory: true };
  const part = (selector: string) => {
    const element = bar().querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Missing bottom toolbar part ${selector}`);
    return element;
  };
  const scroll = (y: number) => {
    document.documentElement.scrollTop = y;
    document.dispatchEvent(new Event('scroll'));
  };

  it.each(['direct', 'wrapped'])(
    'the %s panel bar follows only its viewport and restores search focus',
    async (kind) => {
      const [mode, setMode] = $signal(playerTabs);
      const shelf = ScrollView(Text('Albums'));
      shelf.classList.add('bl-scroll-area-horizontal');
      const pane = ScrollView(shelf);
      const other = ScrollView(Text('Queue'));
      const pan = (box: HTMLElement, y: number) => {
        box.scrollTop = y;
        box.dispatchEvent(new Event('scroll'));
      };
      for (const box of [shelf, pane, other]) {
        Object.defineProperty(box, 'clientHeight', { value: innerHeight });
      }
      const dispose = mount(() => {
        const toolbar = BottomBar(barTab('Home', 'home', 'M0 0'));
        m$accessory(toolbar, Button('Play'));
        m$onSearch(toolbar, () =>
          setMode({ kind: 'search', prompt: 'Search', close: () => setMode(playerTabs) }),
        );
        const dock = kind === 'direct' ? toolbar : m$id(BottomToolbar(toolbar), 'app-shell-dock');
        return VStack(
          m$bottomToolbar(m$bottomToolbarMode(pane, mode), dock, {
            scope: 'panel',
            placement: 'overlay',
          }),
          other,
        );
      }, document.body);
      try {
        await settle();
        const folded = () => bar().hasAttribute('data-accessory-only');
        scroll(140);
        pan(other, 150);
        pan(shelf, 160);
        expect(folded()).toBe(false);
        pan(pane, 180);
        expect(folded()).toBe(true);
        pan(shelf, 0);
        pan(other, 0);
        scroll(0);
        expect(folded()).toBe(true);
        pan(pane, 0);
        expect(folded()).toBe(false);
        const trigger = part('.bl-bottom-search-button');
        trigger.click();
        await settle();
        const field = part('.bl-bottom-island input');
        expect(document.activeElement).toBe(field);
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle();
        expect(bar().dataset.mode).toBe('tabs');
        expect(document.activeElement).toBe(trigger);
      } finally {
        scroll(0);
        dispose();
      }
    },
  );

  it('leaves a covered tab in charge of its own scrolling content', async () => {
    const [route, select] = $signal('photos');
    const photos = ScrollView(Text('Photos'));
    const albums = ScrollView(Text('Albums'));
    const dispose = mount(() => {
      const toolbar = m$selection(
        BottomBar(barTab('Photos', 'photos', 'M0 0'), barTab('Albums', 'albums', 'M1 1')),
        [route, select],
      );
      return m$bottomToolbar(VStack(photos, albums), toolbar, {
        scope: 'panel',
        placement: 'overlay',
      });
    }, document.body);
    try {
      await settle();
      Object.defineProperty(photos, 'clientHeight', { value: innerHeight });
      photos.scrollTop = 390;
      photos.dispatchEvent(new Event('scroll'));
      expect(bar().hasAttribute('data-minimized')).toBe(true);
      select('albums');
      photos.hidden = true;
      await settle();
      expect(bar().hasAttribute('data-minimized')).toBe(false);
      expect(photos.scrollTop).toBe(390);
      expect(albums.scrollTop).toBe(0);
    } finally {
      dispose();
    }
  });

  it('opens on an accepted tab change and restores each position inside a shared pane', async () => {
    const [route, select] = $signal('home');
    const pane = ScrollView(Text('Feed'));
    const other = ScrollView(Text('Neighbouring panel'));
    for (const box of [pane, other]) {
      Object.defineProperty(box, 'clientHeight', { value: innerHeight });
    }
    const dispose = mount(() => {
      const toolbar = m$selection(
        BottomBar(barTab('Home', 'home', 'M0 0'), barTab('Activity', 'activity', 'M1 1')),
        [route, select],
      );
      return VStack(
        m$bottomToolbar(pane, toolbar, { scope: 'panel', placement: 'overlay' }),
        other,
      );
    }, document.body);
    const read = (box: HTMLElement, top: number) => {
      box.scrollTop = top;
      box.dispatchEvent(new Event('scroll'));
    };
    try {
      await settle();
      read(pane, 480);
      read(other, 700);
      const original = bar();
      expect(original.hasAttribute('data-minimized')).toBe(true);
      select('activity');
      await settle();
      expect(bar()).toBe(original);
      expect(original.hasAttribute('data-minimized')).toBe(false);
      expect(pane.scrollTop).toBe(0);
      read(pane, 320);
      select('home');
      await settle();
      expect(pane.scrollTop).toBe(480);
      // The resulting scroll event is a restoration, not a downward gesture.
      pane.dispatchEvent(new Event('scroll'));
      expect(original.hasAttribute('data-minimized')).toBe(false);
      select('activity');
      await settle();
      expect(pane.scrollTop).toBe(320);
      expect(other.scrollTop).toBe(700);
    } finally {
      dispose();
    }
  });

  it.each(['Escape', 'Close'])(
    'returns focus to the tab that opened search via %s',
    async (way) => {
      const [mode, setMode] = $signal<BottomToolbarModeValue>({ kind: 'tabs' });
      const dispose = mount(() => {
        const toolbar = BottomBar(
          barTab('Mail', 'mail', 'M0 0'),
          barTab('Search', 'search', 'M1 1'),
        );
        return m$bottomToolbar(m$bottomToolbarMode(ScrollView(Text('Inbox')), mode), toolbar, {
          scope: 'panel',
          placement: 'overlay',
        });
      }, document.body);
      try {
        await settle();
        const tab = part('[role="tab"][aria-label="Search"]');
        tab.focus();
        setMode({ kind: 'search', prompt: 'Search mail', close: () => setMode({ kind: 'tabs' }) });
        await settle();
        const field = part('.bl-bottom-island input');
        expect(document.activeElement).toBe(field);
        if (way === 'Escape') {
          field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        } else {
          const close = part('.bl-bottom-close');
          close.focus();
          close.click();
        }
        await settle();
        expect(bar().dataset.mode).toBe('tabs');
        expect(document.activeElement).toBe(tab);
      } finally {
        dispose();
      }
    },
  );

  it('keeps the player and the column widths, protects keyboard focus and reopens for search', async () => {
    const [mode, setMode] = $signal(playerTabs);
    const dispose = mount(() => {
      const toolbar = BottomBar(barTab('Home', 'home', 'M0 0'));
      m$accessory(toolbar, Button('Play'));
      m$onSearch(toolbar, () =>
        setMode({ kind: 'search', prompt: 'Search', close: () => setMode(playerTabs) }),
      );
      return VStack(m$bottomToolbarMode(Text('Music'), mode), toolbar);
    }, document.body);
    try {
      await settle();
      const island = part('.bl-bottom-island');
      const companionSlot = part('.bl-bottom-dock > .bl-bottom-companion');
      const player = part('.bl-bottom-accessory');
      const tab = part('.bl-bottom-tabs button');
      const search = part('.bl-bottom-search-button');
      scroll(0);
      tab.focus();
      scroll(120);
      expect(document.activeElement).toBe(tab);
      expect(bar().hasAttribute('data-accessory-only')).toBe(false);
      search.focus();
      scroll(160);
      expect(bar().hasAttribute('data-accessory-only')).toBe(false);
      search.blur();
      scroll(200);
      expect(bar().hasAttribute('data-accessory-only')).toBe(true);
      expect(bar().hasAttribute('data-minimized')).toBe(false);
      expect(island.inert).toBe(true);
      expect(companionSlot.inert).toBe(true);
      expect(player.inert).toBeFalsy();
      expect(player.textContent).toBe('Play');
      // The opening track follows the island's own height, closing just that track and its gap.
      expect(css).toContain(
        '.bl-bottom-bar[data-fold-to-accessory] > .bl-bottom-dock { grid-template-rows: auto var(--bl-tab-height);',
      );
      expect(css).toContain(
        '.bl-bottom-bar[data-accessory-only] > .bl-bottom-dock { grid-template-rows: auto 0px; row-gap: 0; }',
      );
      scroll(125);
      expect(bar().hasAttribute('data-accessory-only')).toBe(false);
      expect(island.inert).toBe(false);
      expect(companionSlot.inert).toBe(false);
      search.click();
      await settle();
      expect(bar().hasAttribute('data-fold-to-accessory')).toBe(false);
      expect(island.inert).toBe(false);
      expect(companionSlot.inert).toBe(false);
      expect(document.activeElement).toBe(island.querySelector('input'));
      scroll(500);
      expect(bar().hasAttribute('data-accessory-only')).toBe(false);
      part('.bl-bottom-companion-layer[data-for="search"] button').click();
      await settle();
      expect(bar().dataset.mode).toBe('tabs');
      expect(bar().hasAttribute('data-fold-to-accessory')).toBe(true);
      expect(bar().hasAttribute('data-accessory-only')).toBe(false);
      expect(bar().querySelector('.bl-bottom-accessory')).toBe(player);
    } finally {
      scroll(0);
      dispose();
    }
  });

  it('keeps the ordinary fold with no player, a shell accessory, or plain tabs', async () => {
    const [mode, setMode] = $signal(playerTabs);
    const dispose = mount(
      () =>
        VStack(m$bottomToolbarMode(Text('Music'), mode), BottomBar(barTab('Home', 'home', 'M0 0'))),
      document.body,
    );
    try {
      await settle();
      scroll(0);
      scroll(200);
      expect(bar().hasAttribute('data-minimized')).toBe(true);
      ownCall(bar() as never, 'accessory', [Text('Play')]);
      await settle();
      expect(bar().hasAttribute('data-accessory-only')).toBe(true);
      bottomAccessoryShow('call', () => Text('Call'));
      await settle();
      expect(bar().hasAttribute('data-accessory-only')).toBe(false);
      expect(bar().hasAttribute('data-minimized')).toBe(true);
      bottomAccessoryHide('call');
      await settle();
      expect(bar().hasAttribute('data-accessory-only')).toBe(true);
      setMode({ kind: 'tabs' });
      await settle();
      expect(bar().hasAttribute('data-accessory-only')).toBe(false);
      expect(bar().hasAttribute('data-minimized')).toBe(true);
      setMode({ kind: 'docked' });
      await settle();
      expect(bar().hasAttribute('data-minimized')).toBe(false);
    } finally {
      bottomAccessoryHide('call');
      scroll(0);
      dispose();
    }
  });
});

describe('the page under it', () => {
  it('`.docked`: the tabs never fold while the screen is in front, so the page is the room above the resting bar and never changes size', async () => {
    const [reel, setReel] = $signal(true);
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, () =>
          m$bottomToolbarMode(
            VStack(Text('reel')),
            $r((): BottomToolbarModeValue => ({ kind: reel() ? 'docked' : 'tabs' })),
          ),
        )) as never,
      document.body,
    );
    await until(() => bar()?.dataset.mode === 'docked');
    expect(bar().dataset.mode).toBe('docked');
    expect(layer('.bl-bottom-tabs')?.hasAttribute('data-shown')).toBe(true);
    const scroll = (y: number) => {
      // Writable: the stack's scroll restoration (`scrollTo`, a frame after a change) writes it too.
      Object.defineProperty(document.documentElement, 'scrollTop', {
        value: y,
        configurable: true,
        writable: true,
      });
      document.dispatchEvent(new Event('scroll'));
    };
    // A scroll that folds the tabs in `.tabs` leaves them open while the reel is in front.
    scroll(0);
    scroll(300);
    scroll(900);
    expect(bar().hasAttribute('data-minimized')).toBe(false);
    // The bar takes its room in the flow (no rule zeroes it for the mode), so the page ends at its top edge: never under it.
    expect(css).not.toMatch(/data-mode="docked"/);
    // A page (a reel's pages, a full-height page) is the room above the bar as drawn, and the bar, never folding, never moves it.
    expect(css).toMatch(
      /--bl-page: calc\(var\(--bl-page-room, 100dvh\) - var\(--bl-page-top\) - var\(--bl-chrome-bottom, var\(--bl-frame-bottom, 0px\)\) - var\(--bl-bottom-bar-inset, 0px\)\);/,
    );
    // Back in `.tabs`, the same scroll folds them.
    setReel(false);
    await until(() => bar().dataset.mode === 'tabs');
    scroll(0);
    scroll(300);
    await until(() => bar().hasAttribute('data-minimized'));
    expect(bar().hasAttribute('data-minimized')).toBe(true);
    // Docked again: open at once.
    setReel(true);
    await until(() => bar().dataset.mode === 'docked');
    expect(bar().hasAttribute('data-minimized')).toBe(false);
    scroll(0);
    dispose();
  });

  it('`.docked` ignores a fold the app drives (`.minimize(progress)`) while the screen is in front', async () => {
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, () =>
          m$bottomToolbarMode(VStack(Text('reel')), { kind: 'docked' }),
        )) as never,
      document.body,
    );
    await settle();
    ownCall(bar() as never, 'minimize', [1]);
    expect(bar().hasAttribute('data-minimized')).toBe(false);
    dispose();
  });

  it('folds and opens the navigation below a reply without replacing either row', async () => {
    const [mode, setMode] = $signal<BottomToolbarModeValue>({ kind: 'tabs' });
    const dispose = mount(
      (() =>
        navigationRoot(tabs, [], undefined, () =>
          m$bottomToolbarMode(VStack(Text('a')), mode),
        )) as never,
      document.body,
    );
    await settle();
    const scroll = (y: number) => {
      // Writable: the stack's scroll restoration (`scrollTo`, a frame after a change) writes it too.
      Object.defineProperty(document.documentElement, 'scrollTop', {
        value: y,
        configurable: true,
        writable: true,
      });
      document.dispatchEvent(new Event('scroll'));
    };
    scroll(0);
    scroll(300);
    expect(bar().hasAttribute('data-minimized')).toBe(true);
    setMode({ kind: 'reply', prompt: 'Reply' });
    await settle();
    const replyField = layer('.bl-bottom-reply');
    scroll(0);
    expect(bar().hasAttribute('data-minimized')).toBe(false);
    scroll(600);
    expect(bar().hasAttribute('data-minimized')).toBe(true);
    expect(layer('.bl-bottom-reply')).toBe(replyField);
    expect(replyField?.inert).toBe(false);
    expect(layer('.bl-bottom-tabs')?.inert).toBe(false);
    scroll(0);
    expect(bar().hasAttribute('data-minimized')).toBe(false);
    dispose();
  });
});

describe('a panel bar around a navigation stack', () => {
  function panel(mode: Getter<BottomToolbarModeValue>) {
    return mount(
      (() =>
        m$bottomToolbarMode(
          m$bottomToolbar(
            navigationRoot([], [], undefined, (route: string) => {
              const page = VStack(Text(route));
              return route === 'detail' ? m$bottomToolbarMode(page, { kind: 'docked' }) : page;
            }),
            () => BottomBar(barTab('Home', 'home', 'M0 0')),
            { placement: 'overlay', scope: 'panel' },
          ),
          mode,
        )) as never,
      document.body,
    );
  }

  it('uses the panel mode when a route has no request and restores it on Back', async () => {
    const [mode, change] = $signal<BottomToolbarModeValue>({ kind: 'hidden' });
    const dispose = panel(mode);
    try {
      await settle();
      const mounted = bar();
      expect(mounted.dataset.mode).toBe('hidden');
      change({ kind: 'search', prompt: 'Find mail' });
      await settle();
      expect(mounted.dataset.mode).toBe('search');
      navigationPush({ kind: 'detail' });
      await until(() => mounted.dataset.mode === 'docked');
      expect(mounted.dataset.mode).toBe('docked');
      history.back();
      await until(() => mounted.dataset.mode === 'search');
      expect(mounted.dataset.mode).toBe('search');
      expect(bar()).toBe(mounted);
    } finally {
      dispose();
    }
  });

  it('closes the panel search that supplied the mode and reopens it after a tab change', async () => {
    const clear = jest.fn();
    const search: BottomToolbarModeValue = { kind: 'search', text: 'flora', onText: clear };
    const [mode, change] = $signal(search);
    const dispose = panel(mode);
    try {
      await settle();
      expect(bar().dataset.mode).toBe('search');
      companion('search')!.querySelector<HTMLElement>('.bl-bottom-close')!.click();
      await settle();
      expect(clear).toHaveBeenCalledWith('');
      expect(bar().dataset.mode).toBe('tabs');
      change({ kind: 'tabs' });
      await settle();
      change(search);
      await settle();
      expect(bar().dataset.mode).toBe('search');
    } finally {
      dispose();
    }
  });
});

describe('a pushed screen’s reply (a post’s detail)', () => {
  // Mention's shape: the page's stack draws no tabs of its own, the app's `BottomBar` follows the channel, and the screen pushed over the
  // root (`/p/<id>`) declares `.reply(…)` under an app's foot bar that keeps the tabs.
  const app = (extra: () => unknown[] = () => []) =>
    (() =>
      VStack(
        navigationRoot([], [], undefined, (route: string) => {
          const page = VStack(Text(route));
          const screen =
            route === 'detail'
              ? m$bottomToolbarMode(
                  page,
                  reply(
                    () => '',
                    () => {},
                    { picture: { name: 'Nate' }, expand: () => {}, submit: () => {} },
                  ),
                )
              : page;
          return m$bottomToolbar(screen, Text('foot'), { placement: 'overlay', tabs: true });
        }),
        BottomBar(barTab('Home', 'home', 'M0 0')),
        ...(extra() as never[]),
      )) as never;

  it('turns the app’s bar into the pill while the post is in front, and back to the tabs when it leaves', async () => {
    const dispose = mount(app(), document.body);
    await settle();
    expect(bar().dataset.mode).toBe('tabs');
    navigationPush({ kind: 'detail' });
    await until(() => bar().dataset.mode === 'reply');
    expect(bar().dataset.mode).toBe('reply');
    expect(layer('.bl-bottom-reply')?.hasAttribute('data-shown')).toBe(true);
    expect(bar().querySelector<HTMLTextAreaElement>('.bl-bottom-reply-field')?.placeholder).toBe(
      'Reply to @nate',
    );
    expect(bar().querySelector('.bl-bottom-reply-avatar')?.hasAttribute('hidden')).toBe(false);
    expect(bar().querySelector('.bl-bottom-reply-expand')?.hasAttribute('hidden')).toBe(false);
    history.back();
    await until(() => bar().dataset.mode === 'tabs');
    expect(bar().dataset.mode).toBe('tabs');
    dispose();
  });

  it('`.inPanel()`: the panel’s foot draws only the reply (a wide window, where the shell draws no bar), none and no room otherwise', async () => {
    let panel: HTMLElement | undefined;
    const dispose = mount(
      app(() => {
        panel = BottomBar();
        ownCall(panel, 'inPanel', []);
        return [panel];
      }),
      document.body,
    );
    await settle();
    expect(panel!.hasAttribute('data-in-panel')).toBe(true);
    // Only the reply's pieces: no tabs, no search, no Close in the panel's tree (a Deck panel's own Close is the panel's one).
    expect(panel!.querySelector('[role="tablist"]')).toBeNull();
    expect(panel!.querySelector('.bl-bottom-search-field')).toBeNull();
    expect(panel!.querySelector('.bl-bottom-close')).toBeNull();
    expect(panel!.querySelector('.bl-bottom-companion-layer[data-for="tabs"]')).toBeNull();
    // The root asks for the tabs: the panel's bar is none (the sidebar holds the navigation there).
    expect(panel!.dataset.mode).toBe('hidden');
    expect(panel!.inert).toBe(true);
    navigationPush({ kind: 'detail' });
    await until(() => panel!.dataset.mode === 'reply');
    expect(panel!.dataset.mode).toBe('reply');
    expect(panel!.inert).toBe(false);
    expect(panel!.querySelector('.bl-bottom-reply')?.hasAttribute('data-shown')).toBe(true);
    expect(panel!.querySelector<HTMLTextAreaElement>('.bl-bottom-reply-field')?.placeholder).toBe(
      'Reply to @nate',
    );
    // The app's own bar follows the same screen.
    expect(bar().dataset.mode).toBe('reply');
    history.back();
    await until(() => panel!.dataset.mode === 'hidden');
    expect(panel!.dataset.mode).toBe('hidden');
    dispose();
  });

  it('`.inPanel()` takes no room out of `.reply`: it is out of the layout, not a bar sliding away', () => {
    expect(css).toContain('.bl-bottom-bar[data-in-panel][data-mode="hidden"] { display: none; }');
    // The docked shell hides the compact tab bar from 768; the panel's reply is no tab bar and stays (Mention at a tablet's width).
    expect(css).toContain(
      '.bl-chat-shell[data-sidebar-docked] .bl-bottom-bar:not([data-in-panel]):not(:has(> .bl-bottom-dock > .bl-bottom-accessory[data-shell])) { display: none; }',
    );
  });

  it('docked, the view shown from anywhere (a call minimised) stays at the page foot where the tabs were, with nothing else of the bar', () => {
    // A wide window's docked sidebar takes the tabs' place; the shell's accessory has no other place, so the bar keeps it alone.
    expect(css).toContain(
      '.bl-chat-shell[data-sidebar-docked] .bl-bottom-bar:not([data-in-panel]) > .bl-bottom-composer, .bl-chat-shell[data-sidebar-docked] .bl-bottom-bar:not([data-in-panel]) > .bl-bottom-dock > :is(.bl-bottom-island, .bl-bottom-companion) { display: none; }',
    );
  });
});
