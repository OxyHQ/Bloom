// A menu on the DOM (ADR 0004): Bloom's web `DropdownMenu` (`dropdown-menu/DropdownMenu.web.tsx`),
// the menu a `Menu` node draws on the web (`platform/menu-dropdown.tsx`), without React. Its panel
// (placement, stacking, dismissal, motion) is `floating.ts`'s, as the select's list is.
//
// - **The trigger** is the view the menu is given, in a wrapper the panel is placed against
//   (`TriggerSlot`): a button that toggles the menu (`aria-haspopup="menu"`, `aria-expanded`).
// - **Rows** (`floating/menu-rows.tsx`, `shared.tsx`): `Item`s, 28px at `md`, 8px in, a 20px glyph
//   8px before the label in the menu's quiet ink (`.icon`), a negative label and glyph
//   (`.destructive`), a disabled label in the palette's disabled ink. A `.checked` row is a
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
import { checkMark, type Floating, openFloating } from './floating';
import { RiArrowLeftSLine, RiArrowRightSLine } from './glyphs.generated';
import { Icon, type BloomElement } from './nodes';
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

/** `MENU_WIDTH`: the menu's floor. */
const MIN_WIDTH = 266;
/** Every row a key can land on. */
const ROWS = '.bl-menu-item';

function own(e: BloomElement, handlers: Record<string, (...args: never[]) => void>): BloomElement {
  e.$own = { ...e.$own, ...handlers };
  return e;
}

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
  row.setAttribute('role', 'menuitem');
  row.tabIndex = -1;
  const text = el('span', 'bl-menu-text');
  bind(title, (t) => {
    text.textContent = t ?? '';
  });
  row.appendChild(text);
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
      row.insertBefore(box, text);
      paintGlyph();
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
 * `Submenu("Share") { Item(…) … }`: a row with a chevron whose rows replace the menu's own (one level deep, as on
 * Android's glass menu); its header, a row with the title, returns to the menu. Its rows are built once with the
 * view and kept in the row while the menu shows its own.
 */
export function Submenu(title: Value<string>, ...rows: Child[]): BloomElement {
  const row = Item(title) as Row;
  row.classList.add('bl-menu-sub');
  row.setAttribute('aria-haspopup', 'menu');
  row.appendChild(Icon(RiArrowRightSLine));
  const sub = el('div', 'bl-menu-subrows');
  sub.hidden = true;
  insert(sub, rows);
  row.appendChild(sub);
  row.$submenu = sub;
  row.$title = title;
  return row;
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
 * submenus one level deep, the choice of a row (its section's selection, else its own action) and the keys inside it.
 */
export function menuPanel(rows: Child[], o: MenuPanelOptions): MenuPanel {
  const { anchor } = o;
  const panel = el('div', 'bl-floating bl-menu bl-surface');
  glass(panel, true, 'overlay');
  panel.setAttribute('role', 'menu');
  panel.setAttribute('aria-label', 'Menu');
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
    const control = o.control();
    const Observer = control.ownerDocument.defaultView?.MutationObserver;
    if (Observer) {
      tintObserver = new Observer(syncTint);
      tintObserver.observe(control, { attributes: true, attributeFilter: ['class', 'style'] });
    }
    floating = openFloating({
      anchor,
      trigger: control,
      panel,
      minWidth: o.minWidth ?? MIN_WIDTH,
      ...(o.anchorPresses ? { anchorPresses: true } : {}),
      dismiss: o.dismiss,
      closeWithOwner: (dismissed) => {
        hide();
        o.closedWithOwner(dismissed);
      },
    });
    control.setAttribute('aria-expanded', 'true');
    list.scrollTop = 0;
    if (pendingEdge) land(pendingEdge);
    pendingEdge = null;
  };
  // The submenu shown in place of the menu's rows, and the row it came from.
  let level: { readonly node: HTMLElement; readonly from: Row } | null = null;
  const leave = () => {
    if (!level) return;
    const { node, from } = level;
    level = null;
    const rows = from.$submenu;
    if (rows) {
      rows.hidden = true;
      from.appendChild(rows);
    }
    node.remove();
    list.hidden = false;
    from.focus({ preventScroll: true });
  };
  const enter = (from: Row) => {
    const rows = from.$submenu;
    if (!rows) return;
    const node = el('div', 'bl-menu-list bl-menu-level');
    const back = el('div', 'bl-menu-item bl-menu-back') as Row;
    back.setAttribute('role', 'menuitem');
    back.tabIndex = -1;
    back.appendChild(Icon(RiArrowLeftSLine));
    const text = el('span', 'bl-menu-text');
    bind(from.$title as Value<string>, (t) => {
      text.textContent = t ?? '';
    });
    back.appendChild(text);
    back.$run = leave;
    back.$keepOpen = true;
    rows.hidden = false;
    node.append(back, rows);
    list.hidden = true;
    panel.appendChild(node);
    level = { node, from };
    node.addEventListener('click', choose);
    for (const section of rows.querySelectorAll<SectionElement>('.bl-menu-section'))
      section.$mark?.();
    land('first');
  };
  const hide = () => {
    leave();
    waitingForAnchor?.disconnect();
    waitingForAnchor = undefined;
    tintObserver?.disconnect();
    tintObserver = undefined;
    floating?.close();
    floating = null;
    o.control().setAttribute('aria-expanded', 'false');
  };

  // Choosing: the row's action (its section's selection, else its own), then the menu closes
  // unless the row keeps it open.
  const choose = (event: Event) => {
    const row = (event.target as HTMLElement | null)?.closest(ROWS) as Row | null;
    if (!row || row.getAttribute('aria-disabled') === 'true') return;
    if (row.$submenu && !row.$submenu.contains(event.target as globalThis.Node)) {
      enter(row);
      return;
    }
    const section = selectionOf(row);
    if (section && row.$tag !== undefined) void section.$selection?.[1](row.$tag);
    else void row.$run?.();
    if (!row.$keepOpen) o.dismiss();
  };
  list.addEventListener('click', choose);
  // The keys inside the open menu: arrows (wrapping), Home and End, Enter and Space.
  panel.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    const current = (doc().activeElement as HTMLElement | null)?.closest(ROWS) as Row | null;
    if (event.key === 'Enter' || isSpace(event.key)) {
      if (!current) return;
      event.preventDefault();
      current.click();
      return;
    }
    const items = enabledRows(panel);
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
  });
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
        panel.setAttribute('aria-label', l ?? 'Menu');
        if (l == null) control.removeAttribute('aria-label');
        else if (!control.hasAttribute('aria-label')) control.setAttribute('aria-label', l);
      }),
    testID: (v: Value<string>) => bind(v, (id) => panel.setAttribute('data-testid', id)),
    // `.menuStyle(.dropdown)`: on the web every menu is Bloom's dropdown.
    menuStyle: () => {},
    // `.menuWidth(361)`: the panel's own width, in place of its content's.
    menuWidth: (v: Value<number>) =>
      bind(v, (w) => {
        panel.style.width = `${w}px`;
      }),
  });
}
