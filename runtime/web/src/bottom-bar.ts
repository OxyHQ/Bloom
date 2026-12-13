// An embedded navigation bar, using the named routes and the action the screen supplied.
import { glass as makeGlass } from './glass';
import { GlyphRemixSearch } from './glyphs';
import { bind, el, insert, type Child } from './core';
import { Avatar, Skeleton } from './display';
import { ownCall } from './environment';
import { Button, Icon, type BloomElement } from './nodes';
import { m$shape, m$size, m$style } from './modifiers';
import { choice } from './choice';
import { $r, $signal, $v, callback, effect, untrack, type Value } from './reactive';

/** The bar folds once the page has scrolled past this (`TOP_ZONE` of the kit's minimize context, in px): above it the bar is always open. */
const TOP_ZONE = 24;
/** A scroll step that counts as a deliberate change of direction (`DIRECTION_THRESHOLD`, in px). */
const DIRECTION_THRESHOLD = 3;
/** A tab's widest in the glass capsule (`MAX_EXPANDED_ITEM_WIDTH`), and the capsule's inset at its ends (`ROW_PAD_H`). */
const MAX_TAB = 88;
const ROW_PAD = 4;

/**
 * The bar folds as the page scrolls (the kit's `useMinimizeOnScroll`): down past the top zone it folds, up it opens; at the top it is open. Every vertical scroll of
 * the page counts, the document's and a bounded host's main scroller (a pane as tall as half the window or more), so the one bar follows whatever is in front.
 */
function foldOnScroll(fold: (on: boolean) => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const last = new WeakMap<object, number>();
  // A scroller's height, as the browser last laid it out: read once when it first scrolls, then kept by an observer (after a layout, when reading it costs
  // nothing), never during a scroll, when the style may be stale and a read would lay the page out again. A scroller taken out of the page is let go.
  const heights = new WeakMap<Element, number>();
  const sized =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver((entries) => {
          for (const entry of entries) {
            const box = entry.target as HTMLElement;
            if (box.isConnected) heights.set(box, box.clientHeight);
            else {
              heights.delete(box);
              sized?.unobserve(box);
            }
          }
        })
      : undefined;
  const heightOf = (box: HTMLElement): number => {
    let height = heights.get(box);
    if (height === undefined) {
      height = box.clientHeight;
      if (sized) {
        heights.set(box, height);
        sized.observe(box);
      }
    }
    return height;
  };
  const onScroll = (event: Event) => {
    const target = event.target;
    const scroller =
      target === document || target === document.documentElement || target === document.body
        ? (document.scrollingElement ?? document.documentElement)
        : target instanceof HTMLElement && heightOf(target) >= innerHeight * 0.5
          ? target
          : null;
    if (!scroller) return;
    const y = scroller.scrollTop;
    const before = last.get(scroller) ?? 0;
    last.set(scroller, y);
    if (y < TOP_ZONE) fold(false);
    else if (y - before > DIRECTION_THRESHOLD) fold(true);
    else if (before - y > DIRECTION_THRESHOLD) fold(false);
  };
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  return () => {
    document.removeEventListener('scroll', onScroll, { capture: true });
    sized?.disconnect();
  };
}

/**
 * The room the bar keeps at the page's foot, for what is measured against the page's height (a paging list's pages, `nodes.css`'s `--bl-bottom-bar`): an
 * observer says it as it changes (0 while the bar is not drawn), nothing reads it; a bar taken out of the page takes it back.
 */
function publishRoom(bar: HTMLElement): void {
  if (typeof ResizeObserver !== 'function') return;
  const root = bar.ownerDocument.documentElement.style;
  new ResizeObserver(([entry]) => {
    if (entry && bar.isConnected)
      root.setProperty('--bl-bottom-bar', `${entry.borderBoxSize[0]?.blockSize ?? 0}px`);
    else root.removeProperty('--bl-bottom-bar');
  }).observe(bar);
}

/** The tabs a bare bar is shown in hold their room for it (`nodes.css`'s `--bl-tab-bar`): the bar says so to them, as it changes. */
export function bareTabBar(bar: HTMLElement): void {
  const tabs = bar.parentElement;
  if (tabs?.classList.contains('bl-navigation-tabs'))
    tabs.classList.toggle('bl-tabs-bare', bar.dataset.appearance === 'bare' && !bar.hidden);
}

/** A mark on a tab (`Tab(...).badge(.dot)`): a dot when `count` is 0, else a number; `tone` is the colour's role (the accent by default). */
export interface TabBadgeValue {
  readonly count?: number;
  readonly tone?: string;
}

/** The glyph name of a tab that is the reader's avatar, not an icon of Bloom's set: Bloom's empty avatar, until `.avatar(…)` gives it one. */
const AVATAR_TAB = 'avatar';

/**
 * A person's picture in a tab's glyph place (`Tab(…).avatar(url, name:)`, the standard library's `DestinationAvatar`): `url`, else the initial of
 * `name`, else Bloom's empty avatar; a skeleton disc while `loading`.
 */
export interface DestinationAvatarValue {
  readonly url?: string | null;
  readonly name?: string | null;
  readonly loading?: boolean | null;
}

/** The glyph's side in each composition (`nodes.css`'s `.bl-bottom-tab > .bl-icon`): an avatar in its place is as big. */
const GLYPH = { glass: 20, bare: 24 } as const;

interface Destination {
  title: Value<string>;
  route: Value<string>;
  glyph: string;
  active: string;
  badge?: Value<TabBadgeValue | null | undefined>;
  avatar?: Value<DestinationAvatarValue | null | undefined>;
}
type Selection = readonly [Value<string>, (route: string) => unknown];

/** An icon's glyph paths by name (the outline, and the filled one a selected tab draws), as the build installs them (`installRoutes`). */
let namedGlyphs: Readonly<Record<string, readonly [string, string?]>> = {};

/** The glyphs the build imported for the icons the app's tabs name, by name: a bar handed its tabs as a list draws them by it. */
export function installTabGlyphs(
  glyphs: Readonly<Record<string, readonly [string, string?]>>,
): void {
  namedGlyphs = glyphs;
}

/** A tab as the standard library builds it (`Tab(route:title:icon:)` with `.badge(…)`, `.avatar(…)`), its route the bar's own name for it. */
interface TabEntry {
  readonly route: string;
  readonly title: string;
  readonly icon: string;
  readonly marker?: TabBadgeValue | null;
  readonly picture?: DestinationAvatarValue | null;
}

/**
 * `BottomBar(tabs)`: the bar's tabs handed as a list (an app's one declaration of its destinations, which another shell gives a
 * `NavigationStack(tabs:)`), read where they are drawn: the list's shape (how many tabs, their glyphs, which one is a picture) is the one
 * it has as the bar is built, and each tab's title, route, badge and picture follow `tabs` (an unread count changes that tab alone, and
 * the bar is not built again). Each glyph is the build's for the icon's name.
 */
export function barTabs(tabs: () => readonly TabEntry[]): Destination[] {
  return untrack(tabs).map((tab, i) => {
    const now = () => tabs()[i] ?? tab;
    const [line, filled] = namedGlyphs[tab.icon] ?? namedGlyphs.info ?? ['', undefined];
    // `icon: "avatar"` names no glyph: Bloom's empty avatar in its place, until `.avatar(…)` gives it a picture.
    const avatar =
      tab.picture != null || tab.icon === AVATAR_TAB
        ? $r(() => now().picture ?? (tab.icon === AVATAR_TAB ? {} : undefined))
        : undefined;
    return barTab(
      $r(() => now().title),
      $r(() => now().route),
      tab.icon === AVATAR_TAB ? AVATAR_TAB : line,
      filled ?? line,
      $r(() => now().marker),
      avatar,
    );
  });
}

export function barTab(
  title: Value<string>,
  route: Value<string>,
  glyph: string,
  active = glyph,
  badge?: Value<TabBadgeValue | null | undefined>,
  avatar?: Value<DestinationAvatarValue | null | undefined>,
): Destination {
  return { title, route, glyph, active, badge, avatar };
}

/**
 * A destination's mark (`TabBadge`): a dot, or its number (`99+` past 99), in its tone. `host` holds it while `badge` is set and it follows the
 * count; `place` is the class that seats it (the bottom bar's tab, `.glyphBadge`'s glyph). One mark for the bar and every glyph that carries one.
 * It says nothing itself: the destination's name says it (`badgeAnnouncement`).
 */
export function destinationMark(
  host: Element,
  badge: Value<TabBadgeValue | null | undefined> | undefined,
  place: string,
): void {
  let mark: HTMLElement | null = null;
  effect(() => {
    const value = $v(badge);
    if (!value) {
      mark?.remove();
      mark = null;
      return;
    }
    if (!mark) {
      mark = el('span', `bl-destination-badge ${place}`);
      mark.setAttribute('aria-hidden', 'true');
      host.appendChild(mark);
    }
    mark.dataset.tone = value.tone || 'accent';
    const count = value.count ?? 0;
    if (count > 0) mark.dataset.count = 'true';
    else delete mark.dataset.count;
    mark.textContent = count > 0 ? (count > 99 ? '99+' : String(count)) : '';
  });
}

/**
 * `.glyphBadge(badge, selected)`: a destination's mark on a glyph that is not a tab's (a sidebar row's icon or avatar), the bottom bar's own
 * (`destinationMark`), a layer of the glyph's cell at its top end. The glyph keeps its size; the cell is there from the first frame, badge or
 * not. `selected`: the glyph sits on the accent's fill (a row in front), so the mark takes the colour on it and a ring of that fill.
 */
export function m$glyphBadge(
  node: Node,
  badge: Value<TabBadgeValue | null | undefined>,
  selected: Value<boolean | undefined> = false,
): BloomElement {
  const cell: BloomElement = el('span', 'bl-glyph-badged');
  insert(cell, node);
  bind(selected, (on) => {
    if (on) cell.dataset.selected = 'true';
    else delete cell.dataset.selected;
  });
  destinationMark(cell, badge, 'bl-glyph-badge');
  return cell;
}

/** What a screen reader says of a tab that has a badge: the tab's name, then that something is new there. */
export function badgeAnnouncement(badge: TabBadgeValue): string {
  const count = badge.count ?? 0;
  return count > 0 ? `${count > 99 ? '99+' : count} new` : 'New activity';
}

/**
 * `FAB(Icon(.quillPen))`: the floating action, Bloom's Button (ADR 0015) as its configuration, nothing drawn of its own: the accent's tinted
 * glass, `large`'s type, 62 whatever its shape (`--bl-control-fab`, the bottom bar's height), rounded 17 (Mention's compose button);
 * `.shape(.circle | .squircle | .pill)` changes it as on any Button.
 */
export function FAB(...content: Child[]): BloomElement {
  const button = m$shape(m$size(m$style(Button(...content), 'glassProminent'), 'large'), 'rounded');
  button.classList.add('bl-fab');
  return button;
}

/**
 * The app's bottom bar, ONE component in every composition (`BottomBar(Tab(...)...)` with its modifiers):
 *
 * - `.style(.glass)` (the default): the tabs in one floating glass capsule, each its glyph over its label, the tab in front on a pill 4 in from the capsule's walls
 *   (Bloom's `TabBar`: 62 high, a tab 88 at most, the label 9.5/13 semibold); as the page scrolls down the capsule folds to its glyphs (44 high) and opens again
 *   when it scrolls up (`.minimize(progress)` drives it instead).
 * - `.style(.bare)`: no capsule and no labels, a plate on the tab in front (Gemies', ChatGPT's bar).
 * - `.action(FAB(...))`: the primary action beside the tabs, a squircle of the bar's height (Mention's compose); it steps aside while the capsule is folded.
 * - `.onSearch(action, label)`: search beside the tabs, the one Button round on the toolbar's glass in the neutral tone, as tall as the capsule (folding with it);
 *   it stays while the capsule is folded.
 * - `.accessory(view)`: a view on its own glass capsule above the tabs, the bar's width (a mini player); it stays while the capsule is folded.
 *
 * The bar is a row in the flow of whatever holds it (the shell holds it sticky at the window's foot), the tabs and the action centred in it, 12 from the window's
 * sides; the room around them lets a press through to the page under the bar.
 */
export function BottomBar(...tabs: Destination[]): BloomElement {
  const bar: BloomElement = el('nav', 'bl-bottom-bar');
  const rail = el('div', 'bl-bottom-tabs');
  const action = el('div', 'bl-bottom-action');
  const search = el('div', 'bl-bottom-search');
  const accessory = el('div', 'bl-bottom-accessory');
  rail.setAttribute('role', 'tablist');
  // The capsule's comfortable width: 88 a tab and its ends; it gives way when the row is narrower (`flex-shrink`), never wider.
  rail.style.setProperty('--bl-bottom-tabs-width', `${tabs.length * MAX_TAB + ROW_PAD * 2}px`);
  // The capsule is Bloom's glass (`glass.ts`: its rim bends what is behind it); the bare bar has none.
  const glass = (on: boolean) => makeGlass(rail, on);
  glass(true);
  let driven = false;
  const fold = (on: boolean) => {
    if (bar.hasAttribute('data-minimized') === on) return;
    bar.toggleAttribute('data-minimized', on);
    // The action that steps aside is out of reach and of the accessibility tree until the bar opens again.
    action.inert = on;
    if (on && action.contains(document.activeElement))
      (document.activeElement as HTMLElement | null)?.blur?.();
  };
  publishRoom(bar);
  // The page's scroll is read for as long as the bar is on the page: a bar the page has let go of stops at the next scroll. (Not the reactive owner's
  // cleanup: a slot's view is built by a computation that may run again while the bar it built stays where it was put.)
  const stopFolding = foldOnScroll((on) => {
    if (!bar.isConnected) {
      stopFolding();
      return;
    }
    if (!driven && bar.dataset.appearance !== 'bare') fold(on);
  });
  const [selection, bindSelection] = $signal<Selection | undefined>(undefined);
  const [local, select] = $signal('');
  const [appearance, setAppearance] = $signal<keyof typeof GLYPH>('glass');
  // The tab in front: the app's binding once it gives one, the bar's own until then. A press marks its tab in the frame after it, and the app has
  // it once that is painted (`choice.ts`): building the tab's page, or writing its address, never holds the mark back.
  const pick = choice<string>([
    $r(() => {
      const external = selection();
      return $v(external ? external[0] : local());
    }),
    (route: string) => {
      const external = untrack(selection);
      if (external) external[1](route);
      else select(route);
    },
  ]);
  // The selected paint is the bar's, one pill under the tabs that slides to the tab in front (the capsule's `.wash`, the bare bar's plate):
  // a tab, Bloom's Button, draws no selected fill of its own.
  const pill = el('span', 'bl-bottom-pill');
  pill.setAttribute('aria-hidden', 'true');
  rail.appendChild(pill);
  rail.style.setProperty('--bl-tab-count', String(tabs.length));
  effect(() => {
    const shown = pick.shown();
    const at = tabs.findIndex((tab) => $v(tab.route) === shown);
    rail.style.setProperty('--bl-tab-at', String(Math.max(at, 0)));
    pill.hidden = at < 0;
  });
  const buttons = tabs.map((tab, i) => {
    const current = () => pick.shown() === $v(tab.route);
    // Its glyph, or a person's picture in the glyph's place (`.avatar(…)`; the name `"avatar"` alone: Bloom's empty one), as big as the glyph:
    // the skeleton disc while the person loads. Selected it stays as it is: the capsule's pill (the bare bar's plate) says so.
    let mark: Node;
    if (tab.avatar !== undefined || tab.glyph === AVATAR_TAB) {
      const slot = el('span', 'bl-bottom-avatar');
      slot.setAttribute('aria-hidden', 'true');
      effect(() => {
        const given = tab.avatar === undefined ? undefined : $v(tab.avatar);
        const side = GLYPH[appearance()];
        if (given?.loading) {
          slot.replaceChildren(Skeleton('circle'));
        } else {
          const picture = Avatar(given?.url ?? '', { name: given?.name ?? '' });
          ownCall(picture, 'size', [side]);
          slot.replaceChildren(picture);
        }
      });
      mark = slot;
    } else {
      mark = Icon($r(() => (current() ? tab.active : tab.glyph)));
    }
    // The tab's name under its glyph (the glass capsule's label; the bare bar draws none). The button's own name is its `aria-label`.
    // The glyph's cell, there from the first frame, badge or not: the glyph, and the badge as a layer of it at its top end (`.bl-glyph-badge`,
    // the same seat as `.glyphBadge`'s), in flow; it hangs into the tab's own room, which clips nothing of it.
    const cell = el('span', 'bl-glyph-badged');
    cell.appendChild(mark);
    const label = el('span', 'bl-bottom-tab-label');
    label.setAttribute('aria-hidden', 'true');
    bind(tab.title, (name) => {
      label.textContent = name;
    });
    // The tab is Bloom's Button (ADR 0015): plain, a pill, its glyph over its name; the tab in front stands on the capsule's pill (`.wash`).
    const button = m$shape(m$style(Button(cell, label), 'plain'), 'pill');
    button.classList.add('bl-bottom-tab');
    button.setAttribute('role', 'tab');
    // The tab's name, and what its badge says while it has one: a badge written from state (an unread count) comes and goes with it.
    effect(() => {
      const name = $v(tab.title);
      const badge = $v(tab.badge);
      button.setAttribute('aria-label', badge ? `${name}, ${badgeAnnouncement(badge)}` : name);
    });
    // The dot (or the number) hangs from the glyph's top end, over a cut in the glyph (a ring of the tab's own background); it is there while
    // the badge is, and follows its count.
    destinationMark(cell, tab.badge, 'bl-glyph-badge bl-bottom-tab-badge');
    effect(() => {
      const selected = current();
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected || (i === 0 && !pick.shown()) ? 0 : -1;
    });
    const choose = () => pick.choose($v(tab.route));
    button.addEventListener('click', choose);
    button.addEventListener('keydown', (event) => {
      const rtl = getComputedStyle(rail).direction === 'rtl';
      const delta =
        event.key === 'ArrowRight'
          ? rtl
            ? -1
            : 1
          : event.key === 'ArrowLeft'
            ? rtl
              ? 1
              : -1
            : 0;
      const next = delta
        ? (i + tabs.length + delta) % tabs.length
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : -1;
      if (next < 0) return;
      event.preventDefault();
      buttons[next]?.focus();
      buttons[next]?.click();
    });
    rail.appendChild(button);
    return button;
  });
  bar.append(accessory, rail, search, action);
  bar.$own = {
    selection: (binding: Selection) => bindSelection(binding),
    style: (value: Value<string>) =>
      bind(value, (style) => {
        bar.dataset.appearance = style;
        setAppearance(style === 'bare' ? 'bare' : 'glass');
        bareTabBar(bar);
        glass(style !== 'bare');
        if (style === 'bare') fold(false);
      }),
    action: (content: Child) => {
      action.replaceChildren();
      insert(action, content);
    },
    // `.onSearch(action, label)`: Bloom's one Button, round, on the toolbar's glass in the neutral tone (a glass Button's own tone).
    onSearch: (given: () => unknown, label?: Value<string>) => {
      const run = callback(given) ?? (() => undefined);
      const button = m$shape(m$style(Button(Icon(GlyphRemixSearch)), 'glass'), 'circle');
      button.classList.add('bl-bottom-search-button', 'bl-button-icon-only');
      bind(label ?? 'Search', (name) => button.setAttribute('aria-label', name || 'Search'));
      button.addEventListener('click', () => void run());
      search.replaceChildren(button);
    },
    // `.accessory(view)`: the view on its own capsule of the toolbar's glass, above the tabs (the bar wraps it onto its own row).
    accessory: (...content: Child[]) => {
      accessory.replaceChildren();
      for (const child of content) insert(accessory, child);
      makeGlass(accessory, accessory.childNodes.length > 0);
    },
    // The fold driven by the app (a pager's or a screen's collapse progress, 0 open to 1 folded) in place of the bar's own reading of the scroll.
    minimize: (value: Value<number | boolean | undefined>) =>
      bind(value, (progress) => {
        driven = progress !== undefined && progress !== null;
        if (driven) fold(Number(progress) > 0.5);
      }),
  };
  return bar;
}
