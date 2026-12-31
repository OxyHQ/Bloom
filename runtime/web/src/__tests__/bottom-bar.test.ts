/** @jest-environment jsdom */
import {
  $signal,
  $r,
  BottomBar,
  FAB,
  barTab,
  barTabs,
  m$accessory,
  m$action,
  m$onSearch,
  m$glyphBadge,
  m$label,
  m$onPress,
  m$selection,
  m$style,
  Text,
} from '../index';
import { installTabGlyphs } from '../bottom-bar';

/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));

test('the selected destination supplies a single action; arrow keys switch tabs and only the current action fires', async () => {
  const [route, select] = $signal('home');
  const create = jest.fn();
  const mark = jest.fn();
  const bar = m$style(
    m$selection(
      BottomBar(
        barTab('Home', 'home', 'M0 0', 'M1 0'),
        barTab('Alerts', 'alerts', 'M0 1', 'M1 1'),
        barTab('Read', 'read', 'M0 2'),
      ),
      [route, select],
    ),
    'bare',
  );
  m$action(
    bar,
    $r(() => {
      if (route() === 'read') return null;
      const active = route() === 'alerts';
      return m$onPress(
        m$label(FAB(Text(active ? 'Mark read' : 'Create')), active ? 'Mark read' : 'Create'),
        active ? mark : create,
      );
    }),
  );
  document.body.appendChild(bar);
  const [home, alerts, read] = Array.from(bar.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const action = () => bar.querySelector<HTMLButtonElement>('.bl-bottom-action button');
  await Promise.resolve();
  expect(home?.getAttribute('aria-selected')).toBe('true');
  action()!.click();
  const glyph = alerts?.querySelector('path');
  expect(glyph?.getAttribute('d')).toBe('M0 1');
  home?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await Promise.resolve();
  // The tab pressed is marked before the app has it; the action is the app's, once it does.
  expect(alerts?.getAttribute('aria-selected')).toBe('true');
  expect(alerts?.querySelector('path')).toBe(glyph);
  expect(glyph?.getAttribute('d')).toBe('M1 1');
  expect(route()).toBe('home');
  await painted();
  expect(route()).toBe('alerts');
  expect(bar.querySelector('[role="tab"]')).toBe(home);
  expect(document.activeElement).toBe(alerts);
  expect(action()?.getAttribute('aria-label')).toBe('Mark read');
  action()!.click();
  read?.click();
  await painted();
  expect(action()).toBeNull();
  expect(create).toHaveBeenCalledTimes(1);
  expect(mark).toHaveBeenCalledTimes(1);
  bar.remove();
});

test('the glass bar labels each tab and folds as the page scrolls down, the action stepping aside; the bare bar never folds', () => {
  const glass = m$action(
    BottomBar(barTab('Home', 'home', 'M0 0'), barTab('Clips', 'clips', 'M0 1')),
    FAB(Text('+')),
  );
  const bare = m$style(BottomBar(barTab('Alia', 'alia', 'M0 0')), 'bare');
  document.body.append(glass, bare);
  expect([...glass.querySelectorAll('.bl-bottom-tab-label')].map((e) => e.textContent)).toEqual([
    'Home',
    'Clips',
  ]);
  expect(glass.querySelector('.bl-bottom-island')?.classList.contains('bl-glass')).toBe(true);
  expect(bare.querySelector('.bl-bottom-island')?.classList.contains('bl-glass')).toBe(false);
  const scroll = (y: number) => {
    Object.defineProperty(document.documentElement, 'scrollTop', {
      value: y,
      configurable: true,
      writable: true,
    });
    document.dispatchEvent(new Event('scroll'));
  };
  scroll(0);
  scroll(200);
  expect(glass.hasAttribute('data-minimized')).toBe(true);
  expect((glass.querySelector('.bl-bottom-action') as HTMLElement).inert).toBe(true);
  expect(bare.hasAttribute('data-minimized')).toBe(false);
  scroll(150);
  expect(glass.hasAttribute('data-minimized')).toBe(false);
  scroll(400);
  scroll(10);
  expect(glass.hasAttribute('data-minimized')).toBe(false);
  glass.remove();
  bare.remove();
});

test('the bar says the room it takes at the page’s foot as it changes (`--bl-bottom-bar-inset`), and takes it back when it leaves the page', () => {
  const real = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  let report: ((entries: { borderBoxSize: { blockSize: number }[] }[]) => void) | undefined;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    constructor(private readonly callback: typeof report) {}
    observe(target: Element) {
      if (target.classList.contains('bl-bottom-bar')) report = this.callback;
    }
    unobserve() {}
    disconnect() {}
  };
  const root = document.documentElement.style;
  const bar = BottomBar(barTab('Home', 'home', 'M0 0'));
  document.body.appendChild(bar);
  report?.([{ borderBoxSize: [{ blockSize: 78 }] }]);
  expect(root.getPropertyValue('--bl-bottom-bar-inset')).toBe('78px');
  // Folding: the room as drawn, frame by frame.
  report?.([{ borderBoxSize: [{ blockSize: 60 }] }]);
  expect(root.getPropertyValue('--bl-bottom-bar-inset')).toBe('60px');
  // `.overlay`, `.hidden`, a wide window's shell: no room.
  report?.([{ borderBoxSize: [{ blockSize: 0 }] }]);
  expect(root.getPropertyValue('--bl-bottom-bar-inset')).toBe('0px');
  bar.remove();
  report?.([{ borderBoxSize: [{ blockSize: 0 }] }]);
  expect(root.getPropertyValue('--bl-bottom-bar-inset')).toBe('');
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = real;
});

test('a tab with a person’s picture draws it in the glyph’s place, as big as the glyph: a skeleton disc while it loads, the picture, the initial without one', async () => {
  const [me, setMe] = $signal<{ url?: string; name?: string; loading?: boolean }>({
    loading: true,
  });
  const bar = BottomBar(
    barTab('Home', 'home', 'M0 0'),
    barTab(
      'Profile',
      'you',
      'M0 1',
      'M0 1',
      undefined,
      $r(() => me()),
    ),
  );
  document.body.appendChild(bar);
  const [home, profile] = Array.from(bar.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  expect(home?.querySelector('.bl-bottom-avatar')).toBeNull();
  const slot = () => profile!.querySelector<HTMLElement>('.bl-bottom-avatar');
  expect(slot()?.getAttribute('aria-hidden')).toBe('true');
  expect(slot()?.querySelector('.bl-skeleton')).not.toBeNull();
  expect(profile?.querySelector('svg')).toBeNull();
  setMe({ url: 'https://cloud.example/me.jpg', name: 'Nate' });
  await Promise.resolve();
  const picture = slot()?.querySelector<HTMLElement>('.bl-avatar');
  expect(picture?.querySelector('img')?.getAttribute('src')).toBe('https://cloud.example/me.jpg');
  // The glass capsule's glyph is 20; the bare bar's 24.
  expect(picture?.style.getPropertyValue('--bl-avatar')).toBe('20px');
  m$style(bar, 'bare');
  await Promise.resolve();
  expect(
    slot()?.querySelector<HTMLElement>('.bl-avatar')?.style.getPropertyValue('--bl-avatar'),
  ).toBe('24px');
  setMe({ name: 'Nate' });
  await Promise.resolve();
  expect(slot()?.querySelector('.bl-avatar-initials')?.textContent).toBe('N');
  // The label stays under it, and the tab keeps its name.
  expect(profile?.getAttribute('aria-label')).toBe('Profile');
  bar.remove();
});

test('a badge written from state comes, follows its count and goes with it', async () => {
  const [unread, setUnread] = $signal(0);
  const bar = BottomBar(
    barTab('Home', 'home', 'M0 0'),
    barTab(
      'Activity',
      'activity',
      'M0 1',
      'M1 1',
      $r(() => (unread() > 0 ? { count: unread() } : null)),
    ),
  );
  document.body.appendChild(bar);
  const activity = bar.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1] as HTMLButtonElement;
  const mark = () => activity.querySelector('.bl-bottom-tab-badge');
  expect(mark()).toBeNull();
  expect(activity.getAttribute('aria-label')).toBe('Activity');
  setUnread(3);
  await Promise.resolve();
  expect(mark()?.textContent).toBe('3');
  expect(activity.getAttribute('aria-label')).not.toBe('Activity');
  setUnread(120);
  await Promise.resolve();
  expect(mark()?.textContent).toBe('99+');
  setUnread(0);
  await Promise.resolve();
  expect(mark()).toBeNull();
  expect(activity.getAttribute('aria-label')).toBe('Activity');
  bar.remove();
});

test('a bar handed its tabs as a list draws each by its glyph, and a badge and a picture that change change that tab alone', async () => {
  installTabGlyphs({ home: ['M0 0', 'M1 0'], bell: ['M0 1', 'M1 1'] });
  const [unread, setUnread] = $signal(0);
  const [picture, setPicture] = $signal<{ url?: string; loading?: boolean }>({ loading: true });
  let built = 0;
  // An app's one declaration of its destinations (`BottomBar(tabs)`), the list a `NavigationStack(tabs:)` takes on another shell.
  const tabs = () => {
    built += 1;
    return [
      { route: 'home', title: 'Home', icon: 'home' },
      {
        route: 'activity',
        title: 'Activity',
        icon: 'bell',
        marker: unread() > 0 ? { count: unread() } : null,
      },
      { route: 'you', title: 'Profile', icon: 'accountCircle', picture: { ...picture() } },
    ];
  };
  const bar = BottomBar(...barTabs(tabs));
  document.body.appendChild(bar);
  const buttons = [...bar.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Home', 'Activity', 'Profile']);
  // The picture's place is the avatar's from the first frame (a skeleton while the person loads).
  expect(buttons[2]?.querySelector('.bl-bottom-avatar')).not.toBeNull();
  expect(built).toBe(1);
  setUnread(4);
  await Promise.resolve();
  expect(buttons[1]?.querySelector('.bl-bottom-tab-badge')?.textContent).toBe('4');
  setPicture({ url: 'https://example.com/me.png' });
  await Promise.resolve();
  const image = buttons[2]?.querySelector('img');
  const path = buttons[0]?.querySelector('path');
  expect(image).toBeTruthy();
  expect(path).toBeTruthy();
  buttons[1]?.focus();
  const origin = buttons[0]!.querySelector('.bl-bottom-tab-label')!.firstChild;
  const untouched: MutationRecord[] = [];
  const observer = new MutationObserver((records) => untouched.push(...records));
  for (const button of [buttons[0]!, buttons[2]!]) {
    observer.observe(button, { attributes: true, childList: true, subtree: true });
  }
  setUnread(0);
  await Promise.resolve();
  untouched.push(...observer.takeRecords());
  observer.disconnect();
  expect(buttons[0]!.querySelector('.bl-bottom-tab-label')!.firstChild).toBe(origin);
  expect(untouched.map((item) => item.attributeName ?? item.type)).toEqual([]);
  expect(document.activeElement).toBe(buttons[1]);
  expect(buttons[1]?.querySelector('.bl-bottom-tab-badge')).toBeNull();
  expect(buttons[2]?.querySelector('img')).toBe(image);
  expect(buttons[0]?.querySelector('path')).toBe(path);
  // Once on mount, then once per update, regardless of how many tabs use the list.
  expect(built).toBe(4);
  setPicture({ url: '/other.jpg' });
  await Promise.resolve();
  expect(buttons[2]?.querySelector('img')?.getAttribute('src')).toBe('/other.jpg');
  bar.remove();
});

test("a glyph carries the bar's own mark: the same element, its cell there from the first frame, following its count and the fill under it", async () => {
  const [unread, setUnread] = $signal(0);
  const [selected, setSelected] = $signal(false);
  const glyph = document.createElement('span');
  glyph.className = 'glyph';
  const cell = m$glyphBadge(
    glyph,
    $r(() => (unread() > 0 ? { count: unread(), tone: 'accent' } : null)),
    selected,
  );
  document.body.appendChild(cell);
  // The cell wraps the glyph whether or not there is a badge, so the layout does not change when one comes.
  expect(cell.classList.contains('bl-glyph-badged')).toBe(true);
  expect(cell.firstElementChild).toBe(glyph);
  const mark = () => cell.querySelector<HTMLElement>('.bl-glyph-badge');
  expect(mark()).toBeNull();
  setUnread(4);
  await Promise.resolve();
  // The bottom bar's mark: one class for its look, another for where it sits.
  expect(mark()?.classList.contains('bl-destination-badge')).toBe(true);
  expect(mark()?.textContent).toBe('4');
  expect(mark()?.dataset.count).toBe('true');
  expect(mark()?.getAttribute('aria-hidden')).toBe('true');
  setUnread(150);
  await Promise.resolve();
  expect(mark()?.textContent).toBe('99+');
  expect(cell.dataset.selected).toBeUndefined();
  setSelected(true);
  await Promise.resolve();
  expect(cell.dataset.selected).toBe('true');
  setUnread(0);
  await Promise.resolve();
  expect(mark()).toBeNull();
  cell.remove();
});

test("the tab's mark is the destination mark too", async () => {
  const bar = BottomBar(
    barTab('Activity', 'activity', 'M0 1', 'M1 1', { count: 0, tone: 'danger' }),
  );
  document.body.appendChild(bar);
  const mark = bar.querySelector<HTMLElement>('.bl-bottom-tab-badge');
  expect(mark?.classList.contains('bl-destination-badge')).toBe(true);
  expect(mark?.dataset.tone).toBe('danger');
  expect(mark?.textContent).toBe('');
  bar.remove();
});

test("a tab's badge is a layer of its glyph's cell, the same for a dot, 1, 2 and 3+ characters", async () => {
  const [badge, setBadge] = $signal<{ count?: number } | null>(null);
  const bar = BottomBar(barTab('Activity', 'activity', 'M0 1', 'M1 1', badge));
  document.body.appendChild(bar);
  const tab = bar.querySelector<HTMLElement>('[role="tab"]')!;
  const cell = tab.querySelector<HTMLElement>('.bl-button-label > .bl-glyph-badged')!;
  // The cell is there from the first frame, so a badge that comes changes nothing of the tab's layout.
  expect(cell.firstElementChild?.classList.contains('bl-icon')).toBe(true);
  const marks: string[] = [];
  for (const count of [0, 7, 42, 120]) {
    setBadge({ count });
    await Promise.resolve();
    // One mark, in the glyph's cell (never the tab's own child, out of the flow).
    expect(tab.querySelectorAll('.bl-destination-badge')).toHaveLength(1);
    const mark = cell.querySelector<HTMLElement>(':scope > .bl-glyph-badge.bl-bottom-tab-badge')!;
    marks.push(`${mark.dataset.count ?? 'dot'} ${JSON.stringify(mark.textContent)}`);
  }
  expect(marks).toMatchInlineSnapshot(`
[
  "dot """,
  "true "7"",
  "true "42"",
  "true "99+"",
]
`);
  bar.remove();
});

test('nothing seats a badge out of the flow or clips it between the glyph and the tab', () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  const rules = (selector: RegExp) =>
    [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter(([, sel]) => selector.test(sel!))
      .map(([, , body]) => body!);
  // The seat: its glyph's cell, from the cell's top end corner, the leading round 0.07 of the glyph in and a number growing toward the end.
  const seat = rules(/^\s*\.bl-glyph-badge\s*$/).join('');
  expect(seat).toContain('place-self: start end;');
  expect(seat).toContain('calc(100% - var(--bl-badge-h) / 2 - var(--bl-glyph) * 0.07)');
  expect(seat).toContain('calc(var(--bl-glyph) * 0.07 - 50%)');
  // An inline count beside a label has the opposite constraint: its outer edge stays fixed
  // in both directions, including when the digits are wider than the glyph's own grid track.
  expect(rules(/\.bl-glyph-badged\s*$/).join('')).toContain(
    'grid-template-columns: minmax(0, 1fr)',
  );
  const beside = rules(/\.bl-glyph-badge:not\(\.bl-bottom-tab-badge\)/).join('');
  expect(beside).toContain('calc(var(--bl-badge-h) / 2 - var(--bl-glyph) * 0.07)');
  expect(beside).toContain('calc(var(--bl-glyph) * 0.07 - var(--bl-badge-h) / 2)');
  for (const body of rules(/bl-(destination|glyph|bottom-tab)-badge/)) {
    expect(body).not.toMatch(/position:|inset|z-index|margin/);
  }
  // A tab, its label and the glyph's cell clip nothing (the tab's name clips its own text, nothing else).
  for (const body of rules(/\.bl-bottom-tab(?!-label)|\.bl-glyph-badged|\.bl-bottom-tabs/)) {
    expect(body).not.toMatch(/overflow|clip-path|contain:/);
  }
});

test('the selected paint is the bar’s one pill, slid to the tab in front; a tab is a Button that paints no selected fill', async () => {
  const [route, select] = $signal('home');
  const bar = m$selection(
    BottomBar(
      barTab('Home', 'home', 'M0 0'),
      barTab('Alerts', 'alerts', 'M0 1'),
      barTab('Read', 'read', 'M0 2'),
    ),
    [route, select],
  );
  document.body.append(bar);
  const rail = bar.querySelector('.bl-bottom-tabs') as HTMLElement;
  const pills = rail.querySelectorAll('.bl-bottom-pill');
  expect(pills).toHaveLength(1);
  expect(rail.style.getPropertyValue('--bl-tab-count')).toBe('3');
  expect(rail.style.getPropertyValue('--bl-tab-at')).toBe('0');
  for (const tab of rail.querySelectorAll('.bl-bottom-tab'))
    expect(tab.classList.contains('bl-button')).toBe(true);
  select('read');
  await painted();
  expect(rail.style.getPropertyValue('--bl-tab-at')).toBe('2');
  bar.remove();
});

test('search is the one Button, round on the glass, in the companion slot beside the island; the accessory takes its own glass row above it', () => {
  const search = jest.fn();
  const bar = BottomBar(barTab('Home', 'home', 'M0 0'), barTab('Library', 'library', 'M0 1'));
  m$onSearch(bar, search, 'Search music');
  m$accessory(bar, Text('Now playing'));
  document.body.appendChild(bar);
  const dock = bar.querySelector('.bl-bottom-dock') as HTMLElement;
  const composer = bar.querySelector('.bl-bottom-composer');
  expect([...bar.children]).toEqual([composer, dock]);
  expect(composer!.hasAttribute('data-shown')).toBe(false);
  // The accessory first (its own row), then the island and the companion slot, which holds the tabs' search and action.
  expect([...dock.children].map((e) => e.className.split(' ')[0])).toEqual([
    'bl-bottom-accessory',
    'bl-bottom-island',
    'bl-bottom-companion',
  ]);
  const tabsCompanion = bar.querySelector('.bl-bottom-companion-layer[data-for="tabs"]');
  expect([...(tabsCompanion?.children ?? [])].map((e) => e.className)).toEqual([
    'bl-bottom-search',
    'bl-bottom-action',
  ]);
  expect(tabsCompanion?.hasAttribute('data-shown')).toBe(true);
  const button = bar.querySelector<HTMLButtonElement>('.bl-bottom-search > button');
  expect(button?.getAttribute('aria-label')).toBe('Search music');
  expect([...(button?.classList ?? [])]).toEqual(
    expect.arrayContaining(['bl-surface', 'bl-tone-neutral', 'bl-bottom-search-button']),
  );
  button?.click();
  expect(search).toHaveBeenCalledTimes(1);
  const accessory = bar.querySelector('.bl-bottom-accessory');
  expect(accessory?.textContent).toBe('Now playing');
  expect(accessory?.classList.contains('bl-glass')).toBe(true);
  expect(accessory?.classList.contains('bl-toolbar-group')).toBe(true);
  expect(accessory?.querySelector('.bl-glass')).toBeNull();
  // A search button is not one of the tabs.
  expect(bar.querySelectorAll('[role="tab"]')).toHaveLength(2);
  bar.remove();
});

test('an empty accessory takes no room: every rule that lays the row out holds only while it has a view', () => {
  // Production's phone bar (mention.org, Bloom #2066): the dock's accessory rule outweighed `.bl-bottom-accessory:empty`, so the empty
  // row (a whole line's basis) squeezed the island to 0 and the tabs off the window's edge. jsdom has no layout; the stylesheet holds it.
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .map(
      ([, selector, body]) => [selector!.replace(/\/\*[\s\S]*?\*\//g, '').trim(), body!] as const,
    )
    .filter(
      ([selector]) =>
        /\.bl-bottom-accessory(?![\w-])(?!\s*>)/.test(selector) && !selector.includes('::'),
    );
  expect(rules.length).toBeGreaterThan(0);
  for (const [selector, body] of rules) {
    if (!/(^|;)\s*(display|flex)\s*:/.test(body)) continue;
    if (/display:\s*none/.test(body)) continue;
    expect(selector).toMatch(/\.bl-bottom-accessory:not\(:empty\)/);
  }
  const bar = BottomBar(barTab('Home', 'home', 'M0 0'));
  expect(bar.querySelector('.bl-bottom-accessory')?.childNodes.length ?? 0).toBe(0);
});

test('only the rail contracts on narrow windows, including under a player', () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  expect(css).toMatch(/\.bl-bottom-companion\s*\{\s*flex: none;/);
  expect(css).toMatch(
    /\.bl-bottom-dock:has\(> \.bl-bottom-accessory:not\(:empty\)\)\s*\{[^}]*grid-template-columns: minmax\(0,[^;]* max-content;/,
  );
});
