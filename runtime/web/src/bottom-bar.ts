// An embedded navigation bar, using the named routes and the action the screen supplied.
import { bloomWord } from './bloom-words';
import { glass as makeGlass } from './glass';
import { GlyphArrowUpward, GlyphMetaFbCross, GlyphNorthEast, GlyphRemixSearch } from './glyphs';
import { bind, el, insert, type Child } from './core';
import { Avatar, Skeleton } from './display';
import { applyAdaptiveControls, ownCall } from './environment';
import { Button, Icon, type BloomElement } from './nodes';
import { m$shape, m$size, m$style } from './modifiers';
import { choice } from './choice';
import { scrollTo } from './tab-transition';
import {
  $derive,
  $r,
  $signal,
  $v,
  callback,
  effect,
  onCleanup,
  untrack,
  type Value,
} from './reactive';
import { followSourceTheme } from './overlay';
import { buildShellAccessory, frontShellAccessory } from './bottom-accessory';
import { keyboardInset } from './sheet-detents';
import { toolbarGroupPlate } from './bottom-toolbar';
import {
  type BottomToolbarKind,
  type BottomToolbarModeValue,
  closeFrontSearch,
  frontToolbarMode,
  frontToolbarSource,
  fullScreenPresented,
  HIDDEN,
  TABS,
} from './bottom-toolbar-mode';

/** The bar folds once the page has scrolled past this (`TOP_ZONE` of the kit's minimize context, in px): above it the bar is always open. */
const TOP_ZONE = 24;
/** A scroll step that counts as a deliberate change of direction (`DIRECTION_THRESHOLD`, in px). */
const DIRECTION_THRESHOLD = 3;
/** A tab's widest in the glass capsule (`MAX_EXPANDED_ITEM_WIDTH`), and the capsule's inset at its ends (`ROW_PAD_H`). */
const MAX_TAB = 88;
const ROW_PAD = 4;

// Both a standalone BottomBar (tabs) and an editor inside a BottomToolbar
// can be hosted by a panel. Only a page-level bar owns the document inset.
const panelToolbarHost = (bar: HTMLElement) =>
  bar.closest('.bl-screen-bottom-toolbar, [data-bl-id="app-shell-dock"]');

/**
 * The bar folds as the page scrolls (the kit's `useMinimizeOnScroll`): down past the top zone it folds, up it opens; at the top it is open. Every vertical scroll of
 * the page counts, the document's and a bounded host's main scroller (a pane as tall as half the window or more), so the one bar follows whatever is in front.
 */
function foldOnScroll(
  bar: HTMLElement,
  fold: (on: boolean) => void,
  selected?: () => number,
): void {
  if (typeof document === 'undefined') return;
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
  // The host is attached after this bar is built. A panel's toolbar only
  // follows its own vertical viewport. A shelf, inspector or dialog may
  // scroll independently, even when it fills most of the window.
  let panel: Element | null | undefined;
  // One pane may scroll all its tabs. Keep a position per slot, only for
  // that pane. A new scroller or a navigation stack owns its own position.
  let pane: HTMLElement | undefined;
  const tops = new WeakMap<HTMLElement, number[]>();
  let slot: number | undefined;
  if (selected)
    effect(() => {
      const old = slot;
      slot = selected();
      if (old === undefined || old === slot) return;
      fold(false);
      if (old < 0 || slot < 0 || !pane) return;
      const to = slot;
      const view = pane;
      // The page changes during this flush. Restore only after its content
      // is in place and before paint, without folding on the resulting scroll.
      queueMicrotask(() => {
        // TabContent and navigation stacks cover their own panes. Only
        // a viewport still shared with the incoming tab needs restoration.
        if (!view.isConnected || view.closest('[hidden]')) {
          if (pane === view) pane = undefined;
          return;
        }
        if (slot !== to || !bar.isConnected || !panel?.contains(bar)) return;
        scrollTo(view, tops.get(view)?.[to] ?? 0);
        last.set(view, view.scrollTop);
      });
    });
  const onScroll = (event: Event) => {
    if (!bar.isConnected) {
      stop();
      return;
    }
    if (panel === undefined || (panel && !panel.contains(bar))) {
      panel = panelToolbarHost(bar)?.closest('.bl-bottom-toolbar-screen') ?? null;
    }
    const target = event.target;
    if (
      panel &&
      (!(target instanceof HTMLElement) ||
        (!panel.contains(target) && target !== panel.closest('.bl-chat-pane')) ||
        target.classList.contains('bl-scroll-area-horizontal') ||
        bar.contains(target))
    )
      return;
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
    if (
      panel &&
      slot !== undefined &&
      slot >= 0 &&
      target instanceof HTMLElement &&
      bar.dataset.mode === 'tabs'
    ) {
      pane = target;
      let positions = tops.get(pane);
      if (!positions) tops.set(pane, (positions = []));
      positions[slot] = y;
    }
    if (y < TOP_ZONE) fold(false);
    else if (y - before > DIRECTION_THRESHOLD) fold(true);
    else if (before - y > DIRECTION_THRESHOLD) fold(false);
  };
  const stop = () => {
    document.removeEventListener('scroll', onScroll, { capture: true });
    sized?.disconnect();
  };
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  onCleanup(stop);
}

/**
 * The tabs a bare bar is shown in hold their room for it (`nodes.css`'s `--bl-tab-bar`): the bar says so to them, as it changes; a bar
 * that takes no room (`.hidden`) holds none.
 */
export function bareTabBar(bar: HTMLElement): void {
  const tabs = bar.parentElement;
  const room = bar.dataset.mode !== 'hidden';
  if (tabs?.classList.contains('bl-navigation-tabs'))
    tabs.classList.toggle('bl-tabs-bare', bar.dataset.appearance === 'bare' && !bar.hidden && room);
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
  // One read per update. The shape is fixed here, while the bindings below
  // keep following the latest values without subscribing the surrounding layout.
  const entries = $derive(tabs);
  return untrack(entries).map((tab, i) => {
    const now = () => entries()[i] ?? tab;
    const [line, filled] = namedGlyphs[tab.icon] ?? namedGlyphs.info ?? ['', undefined];
    // `icon: "avatar"` names no glyph: Bloom's empty avatar in its place, until `.avatar(…)` gives it a picture.
    const avatar =
      tab.picture != null || tab.icon === AVATAR_TAB
        ? $r(() => now().picture ?? (tab.icon === AVATAR_TAB ? {} : undefined))
        : undefined;
    // A new list can differ in just one counter. Propagate only changed
    // fields, keeping the other tabs' labels and accessibility nodes intact.
    return barTab(
      $derive(() => now().title),
      $derive(() => now().route),
      tab.icon === AVATAR_TAB ? AVATAR_TAB : line,
      filled ?? line,
      $derive(() => now().marker),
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

/** Where the bar reads its mode: what the screen in front asks (`undefined`: the default), the default, and the search's close there. */
export interface BarModeSource {
  readonly declared: () => BottomToolbarModeValue | undefined;
  readonly themeSource: () => HTMLElement | undefined;
  readonly fallback: () => BottomToolbarModeValue;
  readonly closeSearch: () => void;
}

/** A bar the app draws itself follows the channel: the screen in front of the app, the tabs when it asks nothing. */
const CHANNEL: BarModeSource = {
  declared: frontToolbarMode,
  themeSource: frontToolbarSource,
  fallback: () => TABS,
  closeSearch: closeFrontSearch,
};

/** The island's layer for a mode that draws one (the tabs for `.tabs`, `.docked`). */
const LAYER_OF: Record<BottomToolbarKind, 'tabs' | 'search' | 'reply' | undefined> = {
  tabs: 'tabs',
  docked: 'tabs',
  search: 'search',
  reply: 'reply',
  hidden: undefined,
};

/** A layer of the island's one cell, or of the companion slot: shown, or crossfaded out and out of reach. */
function showLayer(layer: HTMLElement, on: boolean): void {
  layer.toggleAttribute('data-shown', on);
  layer.inert = !on;
}

/** A Button of the bar: Bloom's one Button, a glyph alone in a circle, named for assistive technology. */
function glyphButton(glyph: Value<string>, style: string, label: Value<string>): BloomElement {
  const button = m$shape(m$style(Button(Icon(glyph)), style), 'circle');
  button.classList.add('bl-button-icon-only');
  bind(label, (name) => button.setAttribute('aria-label', name));
  return button;
}

/** The glyph of a Bloom icon name the build installed (`installTabGlyphs`: the tabs' and the reply's actions'), else the info glyph. */
export function namedGlyph(name: string): string {
  return (namedGlyphs[name] ?? namedGlyphs.info)?.[0] ?? '';
}

/**
 * The field modes' text: the screen's words (`text`), written back through `onText` as they change, the field's own until the screen's
 * value catches up (no caret jump while it does).
 */
function followText(
  field: HTMLInputElement | HTMLTextAreaElement,
  mode: () => BottomToolbarModeValue,
  setWords: (words: string) => void,
): void {
  effect(() => {
    const given = mode().text ?? '';
    if (field.value !== given) field.value = given;
    setWords(given);
  });
  field.addEventListener('input', () => {
    setWords(field.value);
    untrack(mode).onText?.(field.value);
  });
}

/**
 * The reply composer on the island (`.reply(placeholder, text:, onText:)`, `docs/toolbar-contract.md` §10): at rest the reader's avatar
 * (24, 12 in), the placeholder, the actions and Expand (↗); focused the avatar goes; with words the actions go and Send comes in the
 * companion slot. The field grows upward to 4 lines (`field-sizing: content`, CSS).
 */
function replyLayer(
  mode: () => BottomToolbarModeValue,
  words: () => string,
  setWords: (words: string) => void,
): HTMLElement {
  const layer = el('div', 'bl-bottom-layer bl-bottom-reply');
  const avatar = el('span', 'bl-bottom-reply-avatar');
  avatar.setAttribute('aria-hidden', 'true');
  effect(() => {
    const given = mode().picture;
    avatar.hidden = !given;
    if (!given) return avatar.replaceChildren();
    if (given.loading) return avatar.replaceChildren(Skeleton('circle'));
    const picture = Avatar(given.url ?? '', { name: given.name ?? '' });
    ownCall(picture, 'size', [24]);
    avatar.replaceChildren(picture);
  });
  const field = el('textarea', 'bl-bottom-reply-field') as HTMLTextAreaElement;
  field.rows = 1;
  field.enterKeyHint = 'send';
  effect(() => {
    const prompt = mode().prompt ?? '';
    field.placeholder = prompt;
    field.setAttribute('aria-label', prompt);
  });
  followText(field, mode, setWords);
  field.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendReply(mode, words);
    } else if (event.key === 'Escape' && !words().trim()) {
      // Back with no words: the keyboard closes and the pill goes back to rest.
      event.preventDefault();
      field.blur();
    }
  });
  // The actions at rest (Gallery, GIF), built again only when their glyphs or names change; a press runs the mode's own.
  const actions = el('div', 'bl-bottom-reply-actions');
  let shape = '';
  effect(() => {
    const given = mode().actions ?? [];
    const next = given.map((one) => `${one.icon}\u0000${one.label}`).join('\u0001');
    if (next === shape) return;
    shape = next;
    actions.replaceChildren(
      ...given.map((one, i) => {
        const button = glyphButton(namedGlyph(one.icon), 'plain', one.label);
        button.addEventListener('click', () => void untrack(mode).actions?.[i]?.press());
        return button;
      }),
    );
  });
  const expand = glyphButton(
    GlyphNorthEast,
    'plain',
    $r(() => bloomWord('expand')),
  );
  expand.classList.add('bl-bottom-reply-expand');
  effect(() => {
    expand.hidden = !mode().expand;
  });
  expand.addEventListener('click', () => void untrack(mode).expand?.(untrack(words)));
  layer.append(avatar, field, actions, expand);
  return layer;
}

/** Send: the mode's submit with the words, once there are words and no send is under way. */
function sendReply(mode: () => BottomToolbarModeValue, words: () => string): void {
  const now = untrack(mode);
  const text = untrack(words);
  if (!text.trim() || now.busy) return;
  now.submit?.(text);
}

/** The search field on the island (`.search(prompt, text:, onText:)`): its glyph, the prompt and the words, focused as it comes. */
function searchLayer(
  mode: () => BottomToolbarModeValue,
  setWords: (words: string) => void,
  close: () => void,
): { layer: HTMLElement; field: HTMLInputElement } {
  // The entire island, including its icon and side insets, activates the native field.
  const layer = el('label', 'bl-bottom-layer bl-bottom-search-field');
  const field = el('input', 'bl-bottom-search-input') as HTMLInputElement;
  field.type = 'search';
  field.enterKeyHint = 'search';
  effect(() => {
    const prompt = mode().prompt ?? '';
    field.placeholder = prompt;
    field.setAttribute('aria-label', prompt);
  });
  followText(field, mode, setWords);
  field.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      untrack(mode).submit?.(field.value);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  });
  layer.append(Icon(GlyphRemixSearch), field);
  return { layer, field };
}

/**
 * The live room the bar takes at the page's foot (`--bl-bottom-bar-inset` on the document): its height as drawn and its gap to the
 * window's foot, the fold and the morph included, 0 while it takes none (`.hidden`, a wide window's shell). A full-height page or a pager
 * sizes from it in CSS (`nodes.css`), in the frame the bar moves; nothing else measures it. While it takes room the page already ends at
 * its top edge, over the device's safe area, so the content's safe area adds nothing at the foot (`--bl-content-foot: 0px`,
 * `.safeAreaPadding(.bottom, .content)`: a reel's caption is never padded twice); taking none, the content's foot is the device's again. A
 * bar taken out of the page takes them back.
 */
function publishInset(bar: HTMLElement): void {
  if (typeof ResizeObserver !== 'function') return;
  const root = bar.ownerDocument.documentElement.style;
  let local = false;
  new ResizeObserver(([entry]) => {
    // Panel toolbars already measure their own reading edge. A detached panel
    // must not clear the page's inset when its final resize arrives.
    if (bar.isConnected) local = bar.hasAttribute('data-in-panel') || !!panelToolbarHost(bar);
    if (local) return;
    const size = entry && bar.isConnected ? (entry.borderBoxSize[0]?.blockSize ?? 0) : undefined;
    if (size === undefined) root.removeProperty('--bl-bottom-bar-inset');
    else root.setProperty('--bl-bottom-bar-inset', `${size}px`);
    if (size) root.setProperty('--bl-content-foot', '0px');
    else root.removeProperty('--bl-content-foot');
  }).observe(bar);
}

/**
 * While a field of the bar has the focus, the keyboard's height (`--bl-keyboard-inset` on the bar): the focused field mode rides 12 above
 * it (`nodes.css`), the island at its height and the page as it is.
 */
function rideKeyboard(bar: HTMLElement, dock: HTMLElement): void {
  const win = bar.ownerDocument.defaultView;
  const viewport = win?.visualViewport;
  const follow = () => {
    if (win) bar.style.setProperty('--bl-keyboard-inset', `${keyboardInset(win)}px`);
  };
  dock.addEventListener('focusin', (event) => {
    if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement))
      return;
    bar.setAttribute('data-focused', '');
    follow();
    viewport?.addEventListener('resize', follow);
    viewport?.addEventListener('scroll', follow);
  });
  dock.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (next instanceof Node && dock.contains(next)) return;
    bar.removeAttribute('data-focused');
    bar.style.removeProperty('--bl-keyboard-inset');
    viewport?.removeEventListener('resize', follow);
    viewport?.removeEventListener('scroll', follow);
  });
}

/**
 * The app's bottom toolbar, ONE component in every composition (`BottomBar(Tab(...)...)` with its modifiers), and ONE toolbar for the
 * whole app (`docs/toolbar-contract.md` §10): built once, it morphs as the screen in front asks (`.bottomToolbar(mode)`) and is never
 * mounted again. The stack's tab bar is one (`navigator.ts` gives it its stack's screen in front); a bar the app draws itself follows the
 * channel (`frontToolbarMode`).
 *
 * - The island (`.bl-bottom-island`), Bloom's one glass: each mode's content is a layer of its one cell, crossfading (out over 120 ms, in
 *   over 180 ms after 70), while its width, height and corners move together on the bar's motion (250 ms, `cubic-bezier(0.2, 0.8, 0.2, 1)`).
 *   `.tabs`: the tabs, each its glyph over its label, the tab in front on a pill (Bloom's `TabBar`: 62 high, a tab 88 at most); as the page
 *   scrolls down the island folds to its glyphs (44 high) and opens again when it scrolls up (`.minimize(progress)` drives it instead).
 *   `.docked`: the tabs, open and never folding while the screen is in front, the page exactly the room above them (a reel's video stands
 *   above the bar, never under it). `.search(…)`: a search field. `.reply(…)`: a composer above the tabs, or alone without destinations. `.hidden`: gone, sliding
 *   down and fading.
 * - The companion slot (`.bl-bottom-companion`): ONE slot beside the island, growing or shrinking as the island gives or takes its room.
 *   In `.tabs` the app's search (`.onSearch(action, label)`: the one Button, round, on the toolbar's glass, as tall as the island, folding
 *   with it) or its primary action (`.action(FAB(...))`: a squircle of the bar's height, stepping aside while the island is folded); in
 *   `.reply` Send (48, an up arrow, only while there are words); in `.search` its close (×).
 * - `.style(.bare)`: no glass under the tabs and no labels, a plate on the tab in front (Gemies', ChatGPT's bar).
 * - `.accessory(view)`: a view on its own glass capsule above the island, the bar's width (a mini player), in every mode but `.hidden`.
 *   The view the app shows from anywhere (`BottomAccessory.show(id, view)`, a call minimised: `bottom-accessory.ts`) takes its place
 *   while it is up, on every bar but a panel's (`.inPanel()`), and the bar's own comes back when it is hidden.
 * - `.inPanel()`: the bar at the foot of a panel whose shell draws no bar (BloomUI's `AppShell` on a wide window, as the original's post
 *   page held its composer at the main column's foot): only `.reply`, every other mode none and no room; it publishes no page inset.
 *
 * The bar is the room it takes in the flow of whatever holds it (the shell holds it sticky at the window's foot); the drawn toolbar
 * (`.bl-bottom-dock`) stands on the room's foot, 12 from the window's sides, and the room around the island lets a press through to the
 * page under the bar. `.hidden` takes no room: the page runs to the window's foot.
 */
export function BottomBar(...tabs: Destination[]): BloomElement {
  const bar: BloomElement = el('nav', 'bl-bottom-bar');
  applyAdaptiveControls(bar);
  const dock = el('div', 'bl-bottom-dock');
  const accessory = toolbarGroupPlate(el('div', 'bl-bottom-accessory'));
  const island = el('div', 'bl-bottom-island');
  const rail = el('div', 'bl-bottom-tabs bl-bottom-layer');
  const companion = el('div', 'bl-bottom-companion');
  const tabsCompanion = el('div', 'bl-bottom-companion-layer');
  tabsCompanion.dataset.for = 'tabs';
  const search = el('div', 'bl-bottom-search');
  const action = el('div', 'bl-bottom-action');
  tabsCompanion.append(search, action);
  companion.append(tabsCompanion);
  island.append(rail);
  rail.setAttribute('role', 'tablist');
  // The island's comfortable width in the tabs: 88 a tab and its ends; it gives way when the row is narrower (`flex-shrink`), never wider.
  dock.style.setProperty('--bl-bottom-tabs-width', `${tabs.length * MAX_TAB + ROW_PAD * 2}px`);
  const [appearance, setAppearance] = $signal<keyof typeof GLYPH>('glass');
  const [source, setSource] = $signal<BarModeSource>(CHANNEL);
  // The app's bar may be a sibling of the entire stack. Bridge only the active screen, never
  // its shell. Wait until both are mounted so their common theme inherits naturally.
  const anchor = $derive(() => source().themeSource());
  effect(() => {
    const screen = anchor();
    if (!screen) return;
    let ended = false;
    let stop: (() => void) | undefined;
    queueMicrotask(() => {
      if (!ended && !bar.contains(screen)) stop = followSourceTheme(screen, bar);
    });
    onCleanup(() => {
      ended = true;
      stop?.();
    });
  });
  // `.inPanel()`: the reply at a panel's foot where the shell draws no bar (a wide window); every other mode is none there.
  const [inPanel, setInPanel] = $signal(false);
  // What is drawn: the mode the screen in front asks for (the source's default when it asks nothing), `.hidden` while a full-screen
  // presentation is up.
  const mode = $r((): BottomToolbarModeValue => {
    if (fullScreenPresented()) return HIDDEN;
    const from = source();
    const asked = from.declared() ?? from.fallback();
    return inPanel() && asked.kind !== 'reply' ? HIDDEN : asked;
  });
  const kind = $derive(() => mode().kind);
  let driven = false;
  // Navigation belongs to the bar, not to the screen's field. A panel or a
  // stand-alone composer has no destinations and needs just the field.
  const hasRail = tabs.length > 0;
  const folds = () => {
    const now = untrack(kind);
    return now === 'tabs' || (now === 'reply' && hasRail);
  };
  // The accessory fold keeps the open columns. The normal fold narrows the
  // companion, which would also change the width of the player above it.
  let folded = false;
  let foldsToAccessory = false;
  const fold = (on: boolean) => {
    const active = document.activeElement;
    if (
      on &&
      foldsToAccessory &&
      (island.contains(active) || companion.contains(active)) &&
      active?.matches(':focus-visible')
    ) {
      on = false;
    }
    folded = on;
    const accessoryOnly = on && foldsToAccessory;
    bar.toggleAttribute('data-minimized', on && !accessoryOnly);
    bar.toggleAttribute('data-accessory-only', accessoryOnly);
    island.inert = accessoryOnly;
    companion.inert = accessoryOnly;
    // The action that steps aside is out of reach and of the accessibility tree until the bar opens again.
    action.inert = on;
    if (on && action.contains(active)) (active as HTMLElement | null)?.blur?.();
  };
  effect(() => {
    const now = mode();
    const requested =
      hasRail && now.kind === 'tabs' && now.collapseToAccessory && appearance() !== 'bare';
    const sync = () => {
      const next =
        !!requested && !accessory.hasAttribute('data-shell') && !accessory.matches(':empty');
      if (next === foldsToAccessory) return;
      foldsToAccessory = next;
      bar.toggleAttribute('data-fold-to-accessory', next);
      fold(folded);
    };
    sync();
    // An accessory may itself be conditional, or a shell accessory may temporarily replace it.
    if (requested && typeof MutationObserver === 'function') {
      const observer = new MutationObserver(sync);
      observer.observe(accessory, {
        childList: true,
        attributes: true,
        attributeFilter: ['data-shell'],
      });
      onCleanup(() => observer.disconnect());
    }
  });
  publishInset(bar);
  rideKeyboard(bar, bar);
  const [selection, bindSelection] = $signal<Selection | undefined>(undefined);
  const [local, select] = $signal('');
  const accepted = $derive(() => {
    const external = selection();
    return $v(external ? external[0] : local());
  });
  // Only a committed selection moves the pane. The optimistic pill can
  // move a frame earlier, even if the app ultimately rejects the change.
  foldOnScroll(
    bar,
    (on) => {
      if (!driven && folded !== on && bar.dataset.appearance !== 'bare' && folds()) fold(on);
    },
    hasRail ? () => tabs.findIndex((tab) => $v(tab.route) === accepted()) : undefined,
  );
  // The tab in front: the app's binding once it gives one, the bar's own until then. A press marks its tab in the frame after it, and the app has
  // it once that is painted (`choice.ts`): building the tab's page, or writing its address, never holds the mark back.
  const pick = choice<string>([
    accepted,
    (route: string) => {
      const external = untrack(selection);
      if (external) external[1](route);
      else select(route);
    },
  ]);
  // The selected paint is the bar's, one pill under the tabs that slides to the tab in front (the island's `.wash`, the bare bar's plate):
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
    // the skeleton disc while the person loads. Selected it stays as it is: the island's pill (the bare bar's plate) says so.
    let mark: Node;
    if (tab.avatar !== undefined || tab.glyph === AVATAR_TAB) {
      const slot = el('span', 'bl-bottom-avatar');
      slot.setAttribute('aria-hidden', 'true');
      const given = () => $v(tab.avatar);
      const loading = $derive(() => !!given()?.loading);
      effect(() => {
        if (loading()) {
          slot.replaceChildren(Skeleton('circle'));
        } else {
          const name = $derive(() => given()?.name);
          const picture = Avatar(
            $derive(() => given()?.url),
            $r(() => ({ name: name() })),
          );
          ownCall(picture, 'size', [$r(() => GLYPH[appearance()])]);
          slot.replaceChildren(picture);
        }
      });
      mark = slot;
    } else {
      mark = Icon($r(() => (current() ? tab.active : tab.glyph)));
    }
    // The tab's name under its glyph (the glass island's label; the bare bar draws none). The button's own name is its `aria-label`.
    // The glyph's cell, there from the first frame, badge or not: the glyph, and the badge as a layer of it at its top end (`.bl-glyph-badge`,
    // the same seat as `.glyphBadge`'s), in flow; it hangs into the tab's own room, which clips nothing of it.
    const cell = el('span', 'bl-glyph-badged');
    cell.appendChild(mark);
    const label = el('span', 'bl-bottom-tab-label');
    label.setAttribute('aria-hidden', 'true');
    bind(tab.title, (name) => {
      label.textContent = name;
    });
    // The tab is Bloom's Button (ADR 0015): plain, a pill, its glyph over its name; the tab in front stands on the island's pill (`.wash`).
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

  // The field modes' words: the field's, as they are typed; Send comes with them.
  const [words, setWords] = $signal('');
  const fieldMode = (): BottomToolbarModeValue => {
    const now = mode();
    return now.kind === 'search' || now.kind === 'reply' ? now : TABS;
  };
  // Search's close (×, Escape): the screen's own (`.onClose`), which decides what comes next; else the words cleared and the mode under
  // the search until the screen asks for it again.
  let searchTab: HTMLElement | undefined;
  const closeSearch = () => {
    const now = untrack(mode);
    const active = document.activeElement;
    const returnFocus = !!panelToolbarHost(bar) && bar.contains(active);
    if (active instanceof HTMLElement && bar.contains(active)) active.blur();
    if (now.close) now.close();
    else {
      now.onText?.('');
      untrack(source).closeSearch();
    }
    if (returnFocus) {
      queueMicrotask(() => {
        // Only go back to the trigger if the action really closed search
        // and the app hasn't already focused a new destination.
        if (
          bar.isConnected &&
          bar.dataset.mode === 'tabs' &&
          document.activeElement === document.body
        ) {
          (searchTab ?? search.querySelector('button'))?.focus({ preventScroll: true });
        }
      });
    }
  };
  // Each field mode's layer and its companion button, built with the bar (so a screen that opens in `.reply` paints the pill in its first
  // frame) and kept, out of sight and of reach while their mode is not the one drawn.
  const companionLayer = (forKind: string, button: HTMLElement) => {
    const layer = el('div', 'bl-bottom-companion-layer');
    layer.dataset.for = forKind;
    layer.appendChild(button);
    companion.appendChild(layer);
    return layer;
  };
  const reply = replyLayer(fieldMode, words, setWords);
  const sendButton = glyphButton(
    GlyphArrowUpward,
    'glassProminent',
    $r(() => bloomWord('send')),
  );
  sendButton.classList.add('bl-bottom-send');
  effect(() => {
    const busy = !!fieldMode().busy;
    sendButton.toggleAttribute('aria-busy', busy);
    sendButton.setAttribute('aria-disabled', String(busy));
  });
  sendButton.addEventListener('click', () => sendReply(fieldMode, words));
  const send = companionLayer('reply', sendButton);
  const searching = searchLayer(fieldMode, setWords, closeSearch);
  const closeButton = glyphButton(
    GlyphMetaFbCross,
    'glass',
    $r(() => bloomWord('close')),
  );
  closeButton.classList.add('bl-bottom-close');
  closeButton.addEventListener('click', closeSearch);
  const close = companionLayer('search', closeButton);
  island.append(searching.layer);
  // Keep both rows mounted. The bar is a column and publishes its measured
  // footprint, so the composer follows a folding rail and grows with its text.
  const composer = hasRail ? el('div', 'bl-bottom-composer') : undefined;
  if (composer) {
    const row = el('div', 'bl-bottom-composer-row');
    const field = el('div', 'bl-bottom-composer-field');
    const trailing = el('div', 'bl-bottom-companion');
    field.append(reply);
    makeGlass(field, true);
    trailing.append(send);
    row.append(field, trailing);
    composer.append(row);
    bar.append(composer);
  } else island.append(reply);
  // The island's geometry follows the last mode that draws it, so `.hidden` slides out the island as it was.
  let shape: 'tabs' | 'search' | 'reply' = 'tabs';
  effect(() => {
    const now = kind();
    const hasWords = words().trim().length > 0;
    const canSend = now === 'reply' && hasWords && !!fieldMode().submit;
    untrack(() => {
      const composing = now === 'reply';
      const layer = composing && hasRail ? 'tabs' : LAYER_OF[now];
      if (layer === 'search' && shape !== 'search') {
        // A search tab and a separate magnifier share this field. Remember
        // the focused tab before making its rail inert.
        searchTab = buttons.find((button) => button === document.activeElement);
      }
      if (layer) shape = layer;
      bar.dataset.mode = now;
      bar.dataset.shape = shape;
      bar.toggleAttribute('data-words', hasWords);
      if (!folds()) fold(false);
      if (composer) showLayer(composer, composing);
      showLayer(rail, shape === 'tabs');
      showLayer(reply, composing);
      showLayer(searching.layer, shape === 'search');
      const companionFor =
        shape === 'tabs' ? 'tabs' : shape === 'search' ? 'search' : canSend ? 'reply' : '';
      showLayer(tabsCompanion, companionFor === 'tabs');
      showLayer(send, canSend);
      showLayer(close, companionFor === 'search');
      bar.dataset.companion = companionFor || 'none';
      // The island is Bloom's glass (`glass.ts`): the bare bar's tabs stand on none; a field is always on it.
      makeGlass(island, appearance() !== 'bare' || shape !== 'tabs');
      // Gone, it is out of reach and of the accessibility tree.
      bar.inert = now === 'hidden';
      bareTabBar(bar);
    });
  });
  // The search is focused as it comes (`.search(…)`: a field, focused).
  effect(() => {
    if (kind() !== 'search') return;
    queueMicrotask(() => {
      if (searching.field.isConnected && bar.dataset.mode === 'search')
        searching.field.focus({ preventScroll: true });
    });
  });
  // The accessory drawn: the app's shown from anywhere (`BottomAccessory`), else the bar's own. The shown view is built here, in this
  // effect's scope, so it ends when another takes its place or the bar goes.
  let own: readonly Child[] = [];
  let shown: ReturnType<typeof frontShellAccessory>;
  const drawAccessory = () => {
    accessory.replaceChildren();
    if (shown) insert(accessory, untrack(() => buildShellAccessory(shown?.view)) as Child);
    else for (const child of own) insert(accessory, child);
    accessory.toggleAttribute('data-shell', shown !== undefined);
    makeGlass(accessory, accessory.childNodes.length > 0);
  };
  // Only a change of the one in front draws it again (another shown or hidden behind it changes nothing here).
  const front = $derive(() => (inPanel() ? undefined : frontShellAccessory()));
  effect(() => {
    shown = front();
    drawAccessory();
  });
  dock.append(accessory, island, companion);
  bar.append(dock);
  bar.$own = {
    selection: (binding: Selection) => bindSelection(binding),
    style: (value: Value<string>) =>
      bind(value, (style) => {
        bar.dataset.appearance = style;
        setAppearance(style === 'bare' ? 'bare' : 'glass');
        bareTabBar(bar);
        makeGlass(island, style !== 'bare' || shape !== 'tabs');
        if (style === 'bare') fold(false);
      }),
    // The mode's source: the stack's screen in front (`navigator.ts`) in place of the channel.
    mode: (given: BarModeSource) => setSource(given),
    // `.inPanel()`: the bar at the foot of a panel whose shell draws no bar of its own (BloomUI's `AppShell` on a wide window): the reply
    // composer the screen in front declares, and nothing, taking no room, in every other mode (the tabs are the sidebar's there). It is
    // its panel's bottom toolbar, which keeps its room: it publishes no inset of the page.
    inPanel: () => {
      bar.setAttribute('data-in-panel', '');
      setInPanel(true);
      // It never draws the tabs, their companion (search, FAB) or search and its close: they leave the bar, so nothing of them is in
      // the panel's tree (a panel's own Close is its own, one per panel).
      rail.remove();
      tabsCompanion.remove();
      searching.layer.remove();
      close.remove();
    },
    action: (content: Child) => {
      action.replaceChildren();
      insert(action, content);
    },
    // `.onSearch(action, label)`: Bloom's one Button, round, on the toolbar's glass in the neutral tone (a glass Button's own tone).
    onSearch: (given: () => unknown, label?: Value<string>) => {
      const run = callback(given) ?? (() => undefined);
      const button = glyphButton(
        GlyphRemixSearch,
        'glass',
        $r(() => (label === undefined ? '' : $v(label)) || bloomWord('search')),
      );
      button.classList.add('bl-bottom-search-button');
      button.addEventListener('click', () => void run());
      search.replaceChildren(button);
    },
    // `.accessory(view)`: the view on its own capsule of the toolbar's glass, above the island (the bar wraps it onto its own row).
    accessory: (...content: Child[]) => {
      own = content;
      if (!shown) drawAccessory();
    },
    // The fold driven by the app (a pager's or a screen's collapse progress, 0 open to 1 folded) in place of the bar's own reading of the scroll.
    minimize: (value: Value<number | boolean | undefined>) =>
      bind(value, (progress) => {
        driven = progress !== undefined && progress !== null;
        if (driven && folds()) fold(Number(progress) > 0.5);
      }),
  };
  return bar;
}
