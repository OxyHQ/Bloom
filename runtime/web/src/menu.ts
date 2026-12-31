// A menu on the DOM (ADR 0004): Bloom's web `DropdownMenu` (`dropdown-menu/DropdownMenu.web.tsx`),
// the menu a `Menu` node draws on the web (`platform/menu-dropdown.tsx`), without React. Its panel
// (placement, stacking, dismissal, motion) is `floating.ts`'s, as the select's list is.
//
// - **The trigger** is the view the menu is given, in a wrapper the panel is placed against
//   (`TriggerSlot`): a button that toggles the menu (`aria-haspopup="menu"`, `aria-expanded`).
// - **Rows** (`floating/menu-rows.tsx`, `shared.tsx`): `Item`s, 28px at `md`, 8px in, a 20px glyph
//   8px before the label in the menu's quiet ink (`.icon`), or a person's or a workspace's picture
//   in its place (`.avatar`: Bloom's `Avatar`, 20 across, round or the silhouette it is given) or any
//   view of the app (`.leadingView`: an agent's avatar, a picture, centred in the same 20px box), a
//   second line under the label in the quiet ink (`.subtitle`, the caption), a negative label and
//   glyph (`.destructive`), a disabled label in the palette's disabled ink. A `.checked` row is a
//   `menuitemcheckbox` with Bloom's check in a 36px gutter; a `Section` with a `.selection` holds
//   `menuitemradio` rows, its chosen one with a dot. Hover, keyboard focus, a press and a checked
//   row share the highlight. A `Section`'s `.title` is a caption over its rows; a section is set
//   apart from the rows beside it by a line, as a `Divider` is (`setApart`).
// - **Keys**, the ARIA menu-button contract (`floating/menu-keyboard.ts`): Enter, Space and
//   ArrowDown on the trigger open it into the first enabled row, ArrowUp into the last; a pointer
//   open leaves focus on the trigger, and an arrow then moves it in. In the menu ArrowDown and
//   ArrowUp move between enabled rows and wrap, Home and End jump, Enter and Space choose. Tab and
//   Escape close it, and focus goes back to the trigger.
// - **Choosing** a row runs it, then closes the menu unless the row is `.keepOpen()`. A disabled
//   row takes no press and no focus.
//
// The rows are built once, with the view, and kept while the menu is closed (as a dialog's content
// is); the panel is in the document only while the menu is open.

import { glass } from './glass';
import { bind, type Child, doc, el, insert } from './core';
import { checkMark, type Floating, openFloating, placeBeside } from './floating';
import { choosingMenuItem } from './navigation';
import { offerMenuOrigin } from './glass-presentation';
import { GlyphMetaChevronleftpano, GlyphMetaChevronrightpano } from './glyphs';
import type { DestinationAvatarValue } from './bottom-bar';
import { Avatar, Skeleton } from './display';
import { applyAdaptiveControls, ownCall } from './environment';
import { Icon, own, type BloomElement } from './nodes';
import { bloomWord, nameWithWord } from './bloom-words';
import { $v, onCleanup, type Value, callback } from './reactive';
import { colors } from './tokens.generated';

/** A menu row: what choosing it does, and whether the menu stays open. */
interface Row extends BloomElement {
  $run?: () => unknown;
  $keepOpen?: boolean;
  $tag?: string;
  /** A submenu's row: the rows it opens, and its title. */
  $submenu?: HTMLElement;
  $title?: Value<string>;
}

/** A section: its selection, which its rows are the choices of. */
interface SectionElement extends BloomElement {
  $selection?: readonly [Value<string | null | undefined>, (value: string) => unknown];
  $mark?: () => void;
}

/** A row's picture (`.avatar`), as big as its glyph: the kit's `xs` avatar. */
const ROW_AVATAR = 20;

/** `MENU_WIDTH`: the menu's floor. */
const MIN_WIDTH = 266;
/** Every row a key can land on. */
const ROWS = '.bl-menu-item';

/** The section of choices `row` is in, when it is one. */
function selectionOf(row: Row): SectionElement | null {
  const section = row.parentElement?.closest('.bl-menu-section') as SectionElement | null;
  return section?.$selection ? section : null;
}

/**
 * A menu row (`Item("Copy link")`): a title, and what choosing it does (`.onPress`, or its `.tag`
 * in a section of choices).
 */
export function Item(title: Value<string>): BloomElement {
  const row: Row = el('div', 'bl-menu-item');
  applyAdaptiveControls(row);
  row.setAttribute('role', 'menuitem');
  row.tabIndex = -1;
  const text = el('span', 'bl-menu-text');
  bind(title, (t) => {
    text.textContent = t ?? '';
  });
  row.appendChild(text);
  // The label and its second line (`.subtitle`), one column in the label's place once there is a second line.
  let copy: HTMLElement | null = null;
  let leading: BloomElement | null = null;
  let destructive = false;
  let ink: string | null = null;
  // The glyph's ink: its own `.iconForeground`, else the negative one or the menu's quiet one.
  const paintGlyph = () => {
    if (!leading) return;
    leading.style.color = colors[ink ?? (destructive ? 'error' : 'muted')] ?? '';
  };
  // The check or the radio dot, in the row's gutter.
  const indicator = (radio: boolean) => {
    if (row.querySelector(':scope > .bl-menu-indicator')) return;
    const mark = el('span', 'bl-menu-indicator');
    mark.setAttribute('aria-hidden', 'true');
    if (radio) mark.appendChild(el('span', 'bl-menu-dot'));
    else mark.appendChild(checkMark());
    row.classList.add('bl-menu-gutter');
    row.insertBefore(mark, row.firstChild);
  };
  return own(row, {
    icon: (glyph: Value<unknown>) => {
      // A glyph of Bloom's set is its path on the DOM; a component from TS has no DOM drawing.
      const path = $v(glyph);
      if (typeof path !== 'string') {
        if (globalThis.console) console.warn("Bloom DOM: .icon() takes a glyph of Bloom's set");
        return;
      }
      const box = el('span', 'bl-menu-leading');
      leading = Icon(glyph as Value<string>);
      box.appendChild(leading);
      row.insertBefore(box, copy ?? text);
      paintGlyph();
    },
    // `.avatar(DestinationAvatar(url:name:loading:), .squircle)`: a person's or a workspace's picture in the glyph's place (the kit's
    // menu row with an `avatar`), 20 across: the picture, else the initial of the name on its tint; the skeleton disc while it loads.
    // Round unless a silhouette is given (a team, a workspace: `.squircle`, so it reads apart from a person in the same menu).
    avatar: (
      picture: Value<DestinationAvatarValue | null | undefined>,
      shape?: Value<string | null | undefined>,
    ) => {
      const box = el('span', 'bl-menu-leading');
      box.setAttribute('aria-hidden', 'true');
      bind(picture, (given) => {
        if (!given) {
          box.replaceChildren();
          return;
        }
        if (given.loading) {
          const disc = Skeleton('circle');
          disc.style.width = disc.style.height = `${ROW_AVATAR}px`;
          box.replaceChildren(disc);
          return;
        }
        const face = Avatar(given.url ?? '', { name: given.name ?? '' });
        ownCall(face, 'size', [ROW_AVATAR]);
        if (shape !== undefined) ownCall(face, 'shape', [shape]);
        box.replaceChildren(face);
      });
      row.insertBefore(box, copy ?? text);
    },
    // `.leadingView(AgentAvatar(…))`: a view of the app in the glyph's place (the kit's row `leading`, a gemie's avatar), centred in
    // the glyph's 20px box; the row's label says what it is, so the view is not read again.
    leadingView: (...views: Child[]) => {
      const box = el('span', 'bl-menu-leading');
      box.setAttribute('aria-hidden', 'true');
      insert(box, views);
      row.insertBefore(box, copy ?? text);
    },
    // `.subtitle("Admin")`: a second line under the label (the kit's row `description`), the caption in the menu's quiet ink; the row
    // says both ("Acme, Admin").
    subtitle: (v: Value<string | null | undefined>) => {
      const line = el('span', 'bl-menu-subtitle');
      copy = el('span', 'bl-menu-copy');
      row.insertBefore(copy, text);
      copy.append(text, line);
      bind(v, (said) => {
        line.textContent = said ?? '';
        line.hidden = !said;
      });
    },
    iconSize: (size: Value<string | number>) => {
      const own = leading?.$own?.size as ((v: Value<string | number>) => void) | undefined;
      own?.(size);
    },
    iconForeground: (v: Value<string>) =>
      bind(v, (c) => {
        ink = c ?? null;
        paintGlyph();
      }),
    destructive: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        destructive = !!d;
        row.classList.toggle('bl-menu-destructive', destructive);
        paintGlyph();
      }),
    disabled: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        row.setAttribute('aria-disabled', d ? 'true' : 'false');
      }),
    checked: (v: Value<boolean | null | undefined>) => {
      row.setAttribute('role', 'menuitemcheckbox');
      indicator(false);
      bind(v, (c) => row.setAttribute('aria-checked', c ? 'true' : 'false'));
    },
    keepOpen: (v: Value<boolean> = true) => {
      row.$keepOpen = !!$v(v);
    },
    tag: (v: Value<string>) => {
      row.$tag = $v(v);
    },
    onPress: (action: (() => unknown) | null | undefined) => {
      row.$run = callback(action);
    },
  });
}

/** Rows that belong together (`Section { … }`), set apart from the rows around them. */
export function Section(...rows: Child[]): BloomElement {
  const section: SectionElement = el('div', 'bl-menu-section');
  section.setAttribute('role', 'group');
  insert(section, rows);
  return own(section, {
    title: (title: Value<string | null | undefined>) => {
      const label = el('div', 'bl-menu-label');
      bind(title, (t) => {
        label.textContent = t ?? '';
        label.hidden = t == null || t === '';
      });
      section.insertBefore(label, section.firstChild);
    },
    // `.selection($sort)`: its rows are the choices, each its `.tag`; the chosen one is checked.
    selection: (
      binding: readonly [Value<string | null | undefined>, (value: string) => unknown],
    ) => {
      section.$selection = binding;
      const mark = () => {
        const chosen = $v(binding[0]);
        for (const row of section.querySelectorAll<Row>(`:scope > ${ROWS}`)) {
          if (row.getAttribute('role') !== 'menuitemradio') {
            row.setAttribute('role', 'menuitemradio');
            const dot = el('span', 'bl-menu-indicator');
            dot.setAttribute('aria-hidden', 'true');
            dot.appendChild(el('span', 'bl-menu-dot'));
            row.classList.add('bl-menu-gutter');
            row.insertBefore(dot, row.firstChild);
          }
          row.setAttribute('aria-checked', row.$tag === chosen ? 'true' : 'false');
        }
      };
      section.$mark = mark;
      bind(binding[0], () => mark());
    },
  });
}

/**
 * `Submenu("Share") { Item(…) … }`: a row with a chevron that opens its rows. Under a pointer that hovers they are a panel of their own
 * beside the menu, growing out of the row (resting on the row opens it, → and a press too); on a touch screen, or with no room beside the
 * menu, they replace the menu's rows under a Back row with the title, as a phone's menus do. Submenus nest. Its rows are built once with
 * the view and kept in the row while the menu shows its own.
 */
export function Submenu(title: Value<string>, ...rows: Child[]): BloomElement {
  const row = Item(title) as Row;
  row.classList.add('bl-menu-sub');
  row.setAttribute('aria-haspopup', 'menu');
  row.appendChild(Icon(GlyphMetaChevronrightpano));
  const sub = el('div', 'bl-menu-subrows');
  sub.hidden = true;
  insert(sub, rows);
  row.appendChild(sub);
  row.$submenu = sub;
  row.$title = title;
  return row;
}

/** A menu's panel, its own or a submenu's: the floating material in the menu's glass. */
function menuSurface(): HTMLElement {
  const panel = el('div', 'bl-floating bl-menu bl-surface');
  glass(panel, true, 'overlay');
  panel.setAttribute('role', 'menu');
  return panel;
}

/** A submenu beside its menu closes back into its row over this long (ms): `floating.ts`'s morph back, with a frame to spare. */
const SUBMENU_CLOSE_MS = 320;
/** A pointer resting on a submenu's row opens it after this long (ms): one passing over it opens nothing. */
export const HOVER_OPEN_MS = 120;
/** A pointer on its way to an open submenu (the safe triangle) keeps it this long (ms) before the row it is over takes over. */
export const AIM_MS = 300;

/**
 * Whether a pointer that moved from `from` to `to` is heading for the submenu at `box`: `to` is inside the triangle from `from` to the
 * submenu's two corners on the side facing it (a pixel of slack), so a diagonal move across the menu's other rows keeps it open.
 */
export function aiming(
  from: { x: number; y: number },
  to: { x: number; y: number },
  box: { left: number; right: number; top: number; bottom: number },
): boolean {
  const edge = to.x <= box.left ? box.left : to.x >= box.right ? box.right : null;
  if (edge === null) return to.y >= box.top && to.y <= box.bottom;
  const a = from;
  const b = { x: edge, y: box.top - 1 };
  const c = { x: edge, y: box.bottom + 1 };
  const side = (
    p: { x: number; y: number },
    q: { x: number; y: number },
    r: { x: number; y: number },
  ) => (p.x - r.x) * (q.y - r.y) - (q.x - r.x) * (p.y - r.y);
  const d1 = side(to, a, b);
  const d2 = side(to, b, c);
  const d3 = side(to, c, a);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
}

/** The enabled rows of `panel`, in document order. */
function enabledRows(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(ROWS)).filter(
    (row) => row.getAttribute('aria-disabled') !== 'true' && row.closest('[hidden]') === null,
  );
}

function isSpace(key: string): boolean {
  return key === ' ' || key === 'Spacebar';
}

/** What a menu's panel is opened for: the box it is placed against, the control it belongs to, and its closing. */
export interface MenuPanelOptions {
  /** The box the panel is placed against (`TriggerSlot`'s wrapper). */
  readonly anchor: HTMLElement;
  /** The control that opens it: told it is expanded, and given focus back as the panel closes. */
  readonly control: () => HTMLElement;
  /** A context menu belongs to an existing control, which keeps its own appearance and expanded state. */
  readonly contextual?: boolean;
  /** The person closed it (a press outside, Escape, a row chosen): its owner closes it. */
  readonly dismiss: () => void;
  /** It closed with the layer it is in; `dismissed` when the person closed that layer. */
  readonly closedWithOwner: (dismissed: boolean) => void;
  /** Its least width (the menu's floor, 266, by default). */
  readonly minWidth?: number;
  /** A press on the anchor closes it and goes on to the anchor (a hover menu's item keeps its press). */
  readonly anchorPresses?: boolean;
}

/** A menu's panel: its rows, shown against its anchor and hidden. */
export interface MenuPanel {
  readonly panel: HTMLElement;
  /** Shows it; `edge` is where keyboard focus lands (none for a pointer's open). */
  show(edge?: 'first' | 'last' | null): void;
  hide(): void;
  /** Whether it is shown. */
  isOpen(): boolean;
  /** Moves keyboard focus to its first or last enabled row. */
  land(to: 'first' | 'last'): void;
  /** Where keyboard focus lands when it next shows (a keyboard's open, through its owner's binding or not). */
  prepare(edge: 'first' | 'last'): void;
}

/**
 * The panel of a menu (`Menu`'s, a breadcrumb item's hover menu): its rows, placed against `anchor` (`floating.ts`), its
 * submenus (beside it or in place of its rows, nested), the choice of a row (its section's selection, else its own action; every level
 * closes) and the keys inside it (→ opens a submenu, ← and Escape close it, level by level).
 */
export function menuPanel(rows: Child[], o: MenuPanelOptions): MenuPanel {
  const { anchor } = o;
  const panel = menuSurface();
  nameWithWord(panel, 'menu');
  const list = el('div', 'bl-menu-list');
  insert(list, rows);
  panel.appendChild(list);

  let floating: Floating | null = null;
  let waitingForAnchor: MutationObserver | undefined;
  let tintObserver: MutationObserver | undefined;
  const syncTint = () => {
    const control = o.control();
    const tint =
      control.ownerDocument.defaultView
        ?.getComputedStyle(control)
        .getPropertyValue('--bl-trigger-menu-surface')
        .trim() || anchor.closest<HTMLElement>('.bl-menu')?.style.getPropertyValue('--bl-fill');
    if (tint) panel.style.setProperty('--bl-fill', tint);
    else panel.style.removeProperty('--bl-fill');
  };

  const land = (to: 'first' | 'last') => {
    const items = enabledRows(panel);
    (to === 'first' ? items[0] : items[items.length - 1])?.focus({ preventScroll: true });
  };
  let pendingEdge: 'first' | 'last' | null = null;
  const show = (edge: 'first' | 'last' | null = null) => {
    if (edge) pendingEdge = edge;
    if (floating) return;
    // A controlled menu may already be open while its dialog is still detached.
    // Take the anchor's actual modal rank only once the trigger is on the page.
    if (!anchor.isConnected) {
      if (!waitingForAnchor) {
        waitingForAnchor = new MutationObserver(() => {
          if (anchor.isConnected) show();
        });
        waitingForAnchor.observe(doc().body, { childList: true, subtree: true });
      }
      return;
    }
    waitingForAnchor?.disconnect();
    waitingForAnchor = undefined;
    for (const section of panel.querySelectorAll<SectionElement>('.bl-menu-section'))
      section.$mark?.();
    syncTint();
    panel.style.removeProperty('visibility');
    const control = o.control();
    const Observer = control.ownerDocument.defaultView?.MutationObserver;
    if (Observer) {
      tintObserver = new Observer(syncTint);
      tintObserver.observe(control, { attributes: true, attributeFilter: ['class', 'style'] });
    }
    floating = openFloating({
      // Keyboard context menus follow the focused row. A pointer supplies its own point.
      anchor: o.contextual && pendingEdge ? control : anchor,
      trigger: control,
      panel,
      minWidth: o.minWidth ?? MIN_WIDTH,
      ...(o.contextual ? { morph: false } : {}),
      ...(o.anchorPresses ? { anchorPresses: true } : {}),
      dismiss: o.dismiss,
      closeWithOwner: (dismissed) => {
        hide();
        o.closedWithOwner(dismissed);
      },
    });
    if (!o.contextual) control.setAttribute('aria-expanded', 'true');
    list.scrollTop = 0;
    if (pendingEdge) land(pendingEdge);
    pendingEdge = null;
  };
  // Submenus, innermost last. Under a pointer that hovers, with room beside the menu, a submenu is a panel of its own beside its row
  // (`cascade`: `floating.ts`'s `beside`); on a touch screen, or with no room on either side, its rows replace the menu's own under a
  // Back row (`inplace`), as a phone's menus do.
  type Level =
    | {
        readonly kind: 'cascade';
        readonly from: Row;
        readonly panel: HTMLElement;
        floating: Floating | null;
      }
    | { readonly kind: 'inplace'; readonly from: Row; readonly node: HTMLElement };
  const levels: Level[] = [];
  /** The panel a row is shown in: the menu's own, or a submenu's. */
  const panelOf = (row: HTMLElement): HTMLElement =>
    (row.closest('.bl-menu') as HTMLElement | null) ?? panel;
  /** How deep the panel `p` is: 0 the menu's own, else its submenu's level plus one. */
  const depthOf = (p: HTMLElement): number => {
    const at = levels.findIndex((l) => l.kind === 'cascade' && l.panel === p);
    return at < 0 ? 0 : at + 1;
  };
  /**
   * Closes the levels from `index` on, innermost first; focus goes back to the row the first of them came from. A level in place gives the
   * menu's panel its rows back and the panel is placed again (`refit`), unless the menu itself is closing.
   */
  const closeFrom = (index: number, refocus = true, refit = true) => {
    if (index < 0) return;
    while (levels.length > index) {
      const level = levels.pop()!;
      const rows = level.from.$submenu;
      // Its rows go back to their row (hidden), once a submenu beside its menu has closed back into its row (`floating.ts` removes
      // its panel), unless it opened again meanwhile.
      const restore = () => {
        if (!rows || levels.some((l) => l.from === level.from)) return;
        rows.hidden = true;
        level.from.appendChild(rows);
      };
      level.from.setAttribute('aria-expanded', 'false');
      if (level.kind === 'cascade') {
        level.floating?.close();
        level.floating = null;
        setTimeout(restore, SUBMENU_CLOSE_MS);
      } else {
        const back = () => {
          restore();
          level.node.remove();
          const shown = levels[levels.length - 1];
          const host = shown?.kind === 'inplace' ? shown.node : list;
          host.hidden = false;
        };
        if (refit && floating) floating.refit(back);
        else back();
      }
      if (refocus && levels.length === index) level.from.focus({ preventScroll: true });
    }
  };
  /** Whether a submenu opens beside its menu: a pointer that hovers (a mouse, a trackpad). */
  const hovers = () =>
    globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches === true;
  /** Opens `from`'s submenu; `edge` lands keyboard focus in it (a key's or a press's open), none for a hover's. */
  const open = (from: Row, edge: 'first' | null) => {
    const rows = from.$submenu;
    if (!rows) return;
    const host = panelOf(from);
    const depth = depthOf(host);
    const shown = levels[depth];
    if (shown?.from === from) {
      if (edge) landIn(shown.kind === 'cascade' ? shown.panel : shown.node, edge);
      return;
    }
    closeFrom(depth, false);
    for (const section of rows.querySelectorAll<SectionElement>('.bl-menu-section'))
      section.$mark?.();
    from.setAttribute('aria-expanded', 'true');
    // Beside the menu when a pointer hovers and it fits on one side (`placeBeside`), else in place of its rows.
    const m = host.getBoundingClientRect();
    const view = doc().documentElement;
    const rtl = globalThis.getComputedStyle?.(host).direction === 'rtl';
    const room =
      placeBeside(
        from.getBoundingClientRect(),
        m,
        Math.max(MIN_WIDTH, m.width),
        0,
        view.clientWidth,
        view.clientHeight,
        rtl,
      ) !== null;
    if (hovers() && room) {
      const sub = menuSurface();
      sub.setAttribute('aria-label', String($v(from.$title as Value<string>) ?? ''));
      const subList = el('div', 'bl-menu-list');
      rows.hidden = false;
      subList.appendChild(rows);
      sub.appendChild(subList);
      wire(sub);
      const level: Level = { kind: 'cascade', from, panel: sub, floating: null };
      levels.push(level);
      level.floating = openFloating({
        anchor: from,
        trigger: from,
        panel: sub,
        minWidth: MIN_WIDTH,
        beside: { panel: host, outside: o.dismiss },
        dismiss: () => closeFrom(levels.indexOf(level)),
        closeWithOwner: (dismissed) => {
          hide();
          o.closedWithOwner(dismissed);
        },
      });
      if (edge) landIn(sub, edge);
      return;
    }
    // In place: its rows under a Back row (its title), in the menu's own panel.
    const node = el('div', 'bl-menu-list bl-menu-level');
    const back = el('div', 'bl-menu-item bl-menu-back') as Row;
    back.setAttribute('role', 'menuitem');
    // A submenu is opened after the trigger's environment has gone out of scope.
    back.toggleAttribute('data-adaptive-controls', from.hasAttribute('data-adaptive-controls'));
    back.tabIndex = -1;
    back.appendChild(Icon(GlyphMetaChevronleftpano));
    const text = el('span', 'bl-menu-text');
    bind(from.$title as Value<string>, (t) => {
      text.textContent = t ?? '';
    });
    back.appendChild(text);
    const level: Level = { kind: 'inplace', from, node };
    back.$run = () => closeFrom(levels.indexOf(level));
    back.$keepOpen = true;
    rows.hidden = false;
    node.append(back, rows);
    const above = levels[levels.length - 1];
    // Its rows in place of the menu's, the panel placed again for them: it still fits the window (it flips up from its trigger, or is
    // clamped and scrolls), going there on the morph's curve.
    const swap = () => {
      (above?.kind === 'inplace' ? above.node : list).hidden = true;
      panel.appendChild(node);
    };
    if (floating) floating.refit(swap);
    else swap();
    levels.push(level);
    node.addEventListener('click', choose);
    landIn(node, 'first');
  };
  const landIn = (host: HTMLElement, to: 'first' | 'last') => {
    const items = enabledRows(host);
    (to === 'first' ? items[0] : items[items.length - 1])?.focus({ preventScroll: true });
  };
  let pendingMove: (() => void) | undefined;
  const hide = () => {
    closeFrom(0, false, false);
    waitingForAnchor?.disconnect();
    waitingForAnchor = undefined;
    tintObserver?.disconnect();
    tintObserver = undefined;
    const closing = floating;
    floating = null;
    if (!o.contextual) o.control().setAttribute('aria-expanded', 'false');
    const move = pendingMove;
    pendingMove = undefined;
    closing?.close(move);
  };

  // Choosing: a submenu's row opens it; any other runs its action (its section's selection, else its own), then every level closes
  // unless the row keeps the menu open.
  const choose = (event: Event) => {
    const row = (event.target as HTMLElement | null)?.closest(ROWS) as Row | null;
    if (!floating || !row || row.getAttribute('aria-disabled') === 'true') return;
    if (row.$submenu && !row.$submenu.contains(event.target as globalThis.Node)) {
      open(row, 'first');
      return;
    }
    const section = selectionOf(row);
    if (!row.$keepOpen) offerMenuOrigin(o.control(), panel);
    choosingMenuItem(
      () => {
        if (section && row.$tag !== undefined) void section.$selection?.[1](row.$tag);
        else void row.$run?.();
      },
      row.$keepOpen
        ? undefined
        : (move) => {
            pendingMove = move;
          },
    );
    if (!row.$keepOpen) o.dismiss();
  };

  // A pointer that hovers: resting on a submenu's row opens it after `HOVER_OPEN_MS`; moving onto another row closes it, unless the
  // pointer is on its way to it (inside the triangle from where it was to the submenu's near edge: the safe triangle), which waits
  // `AIM_MS` for it to arrive.
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  let aimTimer: ReturnType<typeof setTimeout> | undefined;
  let last: { x: number; y: number } | null = null;
  const onHover = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || !hovers()) return;
    const host = event.currentTarget as HTMLElement;
    const depth = depthOf(host);
    const row = (event.target as HTMLElement | null)?.closest(ROWS) as Row | null;
    const point = { x: event.clientX, y: event.clientY };
    const from = last;
    last = point;
    const child = levels[depth];
    const decide = () => {
      aimTimer = undefined;
      const now = levels[depth];
      if (now && now.from !== row) closeFrom(depth, false);
      if (
        row?.$submenu &&
        row.getAttribute('aria-disabled') !== 'true' &&
        levels[depth]?.from !== row
      )
        open(row, null);
    };
    clearTimeout(hoverTimer);
    if (child && child.kind === 'cascade' && row !== child.from) {
      if (from && aiming(from, point, child.panel.getBoundingClientRect())) {
        clearTimeout(aimTimer);
        aimTimer = setTimeout(decide, AIM_MS);
        return;
      }
      clearTimeout(aimTimer);
      decide();
      return;
    }
    clearTimeout(aimTimer);
    aimTimer = undefined;
    if (row?.$submenu && child?.from !== row) hoverTimer = setTimeout(decide, HOVER_OPEN_MS);
  };
  // A pointer that reaches a submenu keeps it: the wait for it ends.
  const onEnterSubmenu = () => {
    clearTimeout(aimTimer);
    aimTimer = undefined;
  };

  // The keys inside an open panel: arrows (wrapping), Home and End, Enter and Space; → opens a submenu (← in a right-to-left page), ←
  // closes it, and Escape closes the submenu shown in place (one beside its menu is the innermost panel: `floating.ts` closes it).
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const host = event.currentTarget as HTMLElement;
    const current = (doc().activeElement as HTMLElement | null)?.closest(ROWS) as Row | null;
    const rtl = globalThis.getComputedStyle?.(host).direction === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
    const inplace = levels[levels.length - 1]?.kind === 'inplace' ? levels.length - 1 : -1;
    if (event.key === 'Enter' || isSpace(event.key)) {
      if (!current) return;
      event.preventDefault();
      current.click();
      return;
    }
    if (event.key === forward && current?.$submenu) {
      event.preventDefault();
      open(current, 'first');
      return;
    }
    if (event.key === backward || (event.key === 'Escape' && inplace >= 0)) {
      const depth = inplace >= 0 ? inplace : depthOf(host) - 1;
      if (depth < 0) return;
      event.preventDefault();
      closeFrom(depth);
      return;
    }
    const scope = inplace >= 0 ? (levels[inplace] as { node: HTMLElement }).node : host;
    const items = enabledRows(scope);
    if (items.length === 0) return;
    const at = current ? items.indexOf(current) : -1;
    const next =
      event.key === 'ArrowDown'
        ? (at + 1) % items.length
        : event.key === 'ArrowUp'
          ? at <= 0
            ? items.length - 1
            : at - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  };
  /** A panel's rows, presses, hover and keys. */
  const wire = (p: HTMLElement) => {
    p.addEventListener('keydown', onKey);
    p.addEventListener('pointermove', onHover);
    if (p !== panel) {
      p.addEventListener('click', choose);
      p.addEventListener('pointerenter', onEnterSubmenu);
    }
  };
  list.addEventListener('click', choose);
  wire(panel);
  // The view going away closes it (no dismissal: its owner's binding is left as it is).
  onCleanup(hide);
  return {
    panel,
    show,
    hide,
    isOpen: () => floating !== null,
    land,
    prepare: (edge) => {
      pendingEdge = edge;
    },
  };
}

/**
 * A menu (`Menu(trigger) { rows }`): `trigger` opens it, and its rows are what it presents.
 * `.presented($open)` binds whether it is open; `.label` names it (its trigger, and the panel).
 */
export function Menu(trigger: Child, ...rows: Child[]): BloomElement {
  // `TriggerSlot`'s wrapper: what the panel is placed against.
  const wrapper: BloomElement = el('div', 'bl-menu-trigger');
  insert(wrapper, trigger);
  const control = (wrapper.firstElementChild as HTMLElement | null) ?? wrapper;
  if (!(control instanceof HTMLButtonElement) && control.tabIndex < 0) {
    control.tabIndex = 0;
    if (!control.hasAttribute('role')) control.setAttribute('role', 'button');
    control.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.target !== control) return;
      if (event.key === 'Enter' || isSpace(event.key)) {
        event.preventDefault();
        control.click();
      }
    });
  }
  control.setAttribute('aria-haspopup', 'menu');
  control.setAttribute('aria-expanded', 'false');

  let binding: readonly [Value<boolean>, (open: boolean) => unknown] | null = null;
  const setOpen = (open: boolean) => {
    if (binding) void binding[1](open);
    else if (open) menu.show();
    else menu.hide();
  };
  const menu = menuPanel(rows, {
    anchor: wrapper,
    control: () => control,
    dismiss: () => setOpen(false),
    closedWithOwner: (dismissed) => {
      if (dismissed) void binding?.[1](false);
    },
  });
  const { panel } = menu;

  // A dropdown trigger toggles. Enter and Space press it (a keyboard open lands on the first
  // row); ArrowDown and ArrowUp open it too, and move focus into a menu the pointer opened.
  control.addEventListener('click', () => {
    if ((control as HTMLButtonElement).disabled) return;
    const opening = !menu.isOpen();
    if (opening && keyboard) menu.prepare('first');
    keyboard = false;
    setOpen(opening);
  });
  let keyboard = false;
  control.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Enter' || isSpace(event.key)) {
      if (!menu.isOpen()) keyboard = true;
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const to = event.key === 'ArrowDown' ? 'first' : 'last';
    if (menu.isOpen()) menu.land(to);
    else {
      menu.prepare(to);
      setOpen(true);
    }
  });

  return own(wrapper, {
    presented: (b: readonly [Value<boolean>, (open: boolean) => unknown]) => {
      binding = b;
      bind(b[0], (open) => {
        if (open) menu.show();
        else menu.hide();
      });
    },
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => {
        panel.setAttribute('aria-label', l ?? bloomWord('menu'));
        if (l == null) control.removeAttribute('aria-label');
        else if (!control.hasAttribute('aria-label')) control.setAttribute('aria-label', l);
      }),
    testID: (v: Value<string>) => bind(v, (id) => panel.setAttribute('data-testid', id)),
    menuStyle: (v: Value<string>) =>
      bind(v, (style) => {
        panel.classList.toggle('bl-menu-prominent', style === 'prominent');
      }),
    // `.menuWidth(361)`: the panel's own width, in place of its content's.
    menuWidth: (v: Value<number>) =>
      bind(v, (w) => {
        panel.style.width = `${w}px`;
      }),
  });
}
