// Bloom's `Breadcrumb` on the DOM (ADR 0004): the kit's `breadcrumb/create-breadcrumb.tsx` without React. Its rules are
// `breadcrumb.css` (`paint.ts`, only on a page that draws one).
//
//                xs          sm          md          lg
//   item h       24          26          28          32           (44 under a finger)
//   text         caption-1   body-2      body        headline     (regular)
//   icon         14          16          16          20
//   gap          2           4           4           4            (each side of the 12 chevron between items)
//
// A `nav` (its name `Breadcrumb`, or the view's `.label`) holding an `ol`: each `BreadcrumbItem` is a list item with the chevron that
// leads it (the first one's unseen), its leading view, icon and title. A linked item is an anchor (`.link`), a pressed one a button
// (`.onPress`; with a link, a plain click runs the press in place of the opening), the current page (`.active(true)`) is announced as
// such and pressable by nothing, and an item that is neither is the secondary text. A trail too long for its row scrolls sideways; with
// `.collapses()` it folds its earliest ancestors into a `…` button that lists them (`listbox.ts`), keeping the current page readable.
// `.hoverMenu { Item(…) … }` gives an item a menu of related pages (Bloom's menu, `menu.ts`'s panel) that opens while the pointer rests
// on it, without taking its press.

import { bind, type Child, doc, el, insert } from './core';
import { GLYPHS } from './icons';
import { GlyphMetaMorehorizontalpano } from './glyphs';
import { type Listbox, openListbox } from './listbox';
import { type MenuPanel, menuPanel } from './menu';
import { m$iconOnly, m$size, m$style } from './modifiers';
import { type BloomElement, Button, Icon, own } from './nodes';
import { bloomWord, nameWithWord } from './bloom-words';
import { $v, callback, onCleanup, untrack, type Value } from './reactive';

/** A hover menu's waits (the kit's `HOVER_CARD_OPEN_DELAY` and `HOVER_CARD_CLOSE_DELAY`) and its width. */
const HOVER_OPEN_DELAY = 400;
const HOVER_CLOSE_DELAY = 150;
const HOVER_MENU_WIDTH = 240;

/** A mouse and a pen hover; a touch "hover" is the first half of a tap. */
const hovers = (event: Event): boolean => (event as PointerEvent).pointerType !== 'touch';

/** Keyboard focus only: a click focuses what it lands on too, and that is the item's press, not a preview. */
function focusVisible(target: EventTarget | null): boolean {
  try {
    return (target as Element | null)?.matches?.(':focus-visible') ?? false;
  } catch {
    // An engine without `:focus-visible` throws on the selector.
    return false;
  }
}

/** The rungs a breadcrumb draws (`xl` is drawn as `lg`). */
const rung = (size: string | null | undefined): string =>
  size === 'xs' || size === 'sm' || size === 'lg' ? size : size === 'xl' ? 'lg' : 'md';

/** What an item says and does, for the collapsed list. */
interface Crumb {
  label: () => string;
  activate: () => void;
  enabled: () => boolean;
}
const crumbs = new WeakMap<Element, Crumb>();

/** The chevron that leads an item (a separator of the breadcrumb's own once `.separatorView` names one). */
function separator(): HTMLElement {
  const sep = el('span', 'bl-breadcrumb-sep');
  sep.setAttribute('aria-hidden', 'true');
  const mark = Icon(GLYPHS.chevronRight ?? '');
  mark.classList.add('bl-breadcrumb-chevron');
  sep.appendChild(mark);
  return sep;
}

/**
 * `BreadcrumbItem(title)`: one step of the trail, a title (a string in the item's type) or a view. `.link(href)`, `.onPress`, `.active`,
 * `.disabled`, `.icon`, `.prefix` and `.size` are its own.
 */
export function BreadcrumbItem(title: Value<unknown>): BloomElement {
  const e: BloomElement = el('li', 'bl-breadcrumb-item');
  e.appendChild(separator());
  // The control: a span until it has an address (an anchor) or a press (a button).
  let control: HTMLElement = el('span', 'bl-breadcrumb-label');
  e.appendChild(control);
  const lead = el('span', 'bl-breadcrumb-prefix');
  const icon = el('span', 'bl-breadcrumb-icon');
  const text = el('span', 'bl-breadcrumb-text');
  lead.hidden = true;
  icon.hidden = true;
  control.append(lead, icon, text);
  let words = '';
  bind(title, (t) => {
    if (typeof t === 'string' || typeof t === 'number') {
      words = String(t);
      text.replaceChildren(words);
    } else {
      words = '';
      text.replaceChildren();
      insert(text, t as Child);
    }
  });
  let href: string | null = null;
  let press: (() => unknown) | undefined;
  let current = false;
  let disabled = false;
  /** `.hoverMenu { … }`: the menu of related pages the pointer resting on the item opens. */
  let hover: MenuPanel | null = null;
  const remake = () => {
    const tag = current ? 'span' : href != null ? 'a' : press ? 'button' : 'span';
    if (control.localName !== tag) {
      const next = el(tag as 'span', 'bl-breadcrumb-label');
      next.append(...Array.from(control.childNodes));
      control.replaceWith(next);
      control = next;
      if (tag === 'button') (next as unknown as HTMLButtonElement).type = 'button';
    }
    control.classList.toggle('bl-breadcrumb-action', tag !== 'span');
    if (tag === 'a') control.setAttribute('href', href ?? '');
    if (current) control.setAttribute('aria-current', 'page');
    else control.removeAttribute('aria-current');
    if (disabled && tag !== 'span') control.setAttribute('aria-disabled', 'true');
    else control.removeAttribute('aria-disabled');
    if (tag === 'button') (control as unknown as HTMLButtonElement).disabled = disabled;
    e.classList.toggle('bl-breadcrumb-current', current);
    if (hover) {
      control.setAttribute('aria-haspopup', 'menu');
      control.setAttribute('aria-expanded', hover.isOpen() ? 'true' : 'false');
    }
  };
  // One listener on the item: the control may be remade, and a click on it reaches here.
  e.addEventListener('click', (event) => {
    if (!control.contains(event.target as globalThis.Node) || current) return;
    if (disabled) {
      event.preventDefault();
      return;
    }
    if (!press) return;
    // A link's own opening stays the browser's for a modified click (a new tab); a plain one runs the press instead.
    if (
      href != null &&
      (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    void press();
  });
  crumbs.set(e, {
    label: () => words || (e.textContent ?? ''),
    activate: () => {
      if (current || disabled) return;
      if (press) void press();
      else if (href != null) doc().defaultView?.location.assign(href);
    },
    enabled: () => !current && !disabled && (press != null || href != null),
  });
  return own(
    e,
    {
      link: (v: Value<string | null | undefined>) =>
        bind(v, (address) => {
          href = address ?? null;
          remake();
        }),
      onPress: (action: Value<(() => unknown) | null | undefined>) => {
        press = callback(action as (() => unknown) | null | undefined);
        remake();
      },
      active: (v: Value<boolean | null | undefined>) =>
        bind(v, (on) => {
          current = !!on;
          remake();
        }),
      disabled: (v: Value<boolean> = true) =>
        bind(v, (off) => {
          disabled = !!off;
          remake();
        }),
      icon: (glyph: Value<string | null | undefined>) =>
        bind(glyph, (path) => {
          icon.replaceChildren(...(path ? [Icon(path)] : []));
          icon.hidden = !path;
        }),
      prefix: (view: Child) => {
        lead.replaceChildren();
        insert(lead, view);
        lead.hidden = false;
      },
      size: (v: Value<string>) =>
        bind(v, (s) => {
          for (const n of ['xs', 'sm', 'md', 'lg'])
            e.classList.toggle(`bl-breadcrumb-${n}`, n === rung(s));
        }),
      hoverMenu: (...rows: Child[]) => {
        if (hover) return;
        hover = hoverMenuOf(
          e,
          () => control,
          rows,
          () => press != null || href != null,
        );
        remake();
      },
    },
    'breadcrumbItem',
  );
}

/**
 * A breadcrumb item's hover menu (the kit's `HoverNavigation`: `DropdownMenu activation="hover"`): Bloom's menu of `rows`, opened
 * while the pointer rests on the item (`HOVER_OPEN_DELAY`) or keyboard focus lands on it, and kept while the pointer travels onto it;
 * it closes `HOVER_CLOSE_DELAY` after the pointer leaves both, and at once on a press of the item that does something (the press goes
 * where it goes). ArrowDown and ArrowUp move focus into it. A touch opens nothing: a tap is the item's press.
 */
function hoverMenuOf(
  item: HTMLElement,
  control: () => HTMLElement,
  rows: Child[],
  acts: () => boolean,
): MenuPanel {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hold = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const dismiss = () => {
    hold();
    menu.hide();
  };
  const menu = menuPanel(rows, {
    anchor: item,
    control,
    dismiss,
    closedWithOwner: () => hold(),
    minWidth: HOVER_MENU_WIDTH,
    anchorPresses: true,
  });
  menu.panel.style.width = `${HOVER_MENU_WIDTH}px`;
  const schedule = (open: boolean, delay: number) => {
    hold();
    timer = setTimeout(() => {
      timer = undefined;
      if (open) menu.show();
      else menu.hide();
    }, delay);
  };
  const focusedInside = () => menu.panel.contains(doc().activeElement);
  item.addEventListener('pointerenter', (event) => {
    if (hovers(event)) schedule(true, HOVER_OPEN_DELAY);
  });
  item.addEventListener('pointerleave', (event) => {
    if (hovers(event) && !focusedInside()) schedule(false, HOVER_CLOSE_DELAY);
  });
  item.addEventListener('pointerdown', () => {
    if (acts()) dismiss();
  });
  item.addEventListener('focusin', (event) => {
    if (focusVisible(event.target)) schedule(true, HOVER_OPEN_DELAY);
  });
  item.addEventListener('focusout', (event) => {
    const next = (event as FocusEvent).relatedTarget as globalThis.Node | null;
    if (next && (item.contains(next) || menu.panel.contains(next))) return;
    schedule(false, HOVER_CLOSE_DELAY);
  });
  item.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      hold();
      const to = event.key === 'ArrowDown' ? 'first' : 'last';
      if (menu.isOpen()) menu.land(to);
      else menu.show(to);
      return;
    }
    if (acts() && (event.key === 'Enter' || event.key === ' ')) dismiss();
  });
  menu.panel.addEventListener('pointerenter', hold);
  menu.panel.addEventListener('pointerleave', (event) => {
    if (hovers(event) && !focusedInside()) schedule(false, HOVER_CLOSE_DELAY);
  });
  menu.panel.addEventListener('focusin', hold);
  menu.panel.addEventListener('focusout', (event) => {
    const next = (event as FocusEvent).relatedTarget as globalThis.Node | null;
    if (next && (menu.panel.contains(next) || item.contains(next))) return;
    schedule(false, HOVER_CLOSE_DELAY);
  });
  onCleanup(hold);
  return menu;
}

/**
 * Fits a suffix of ancestors in `available` (the kit's `collapsedAncestorCount`): how many of the first items fold into the `…`
 * button. The current page keeps at least 64, or 40% of the row.
 */
export function collapsedAncestorCount(
  widths: readonly number[],
  available: number,
  trigger: number,
  between: number,
): number {
  if (widths.length < 2) return 0;
  if (widths.some((width) => width <= 0) || available <= 0) return widths.length - 1;
  const full = widths.reduce((sum, width) => sum + width, 0) + between * (widths.length - 1);
  if (full <= available) return 0;
  const current = Math.min(widths[widths.length - 1] ?? 0, Math.max(64, available * 0.4));
  let remaining = available - trigger - between - current;
  let hidden = widths.length - 1;
  for (let index = widths.length - 2; index >= 0; index--) {
    const cost = (widths[index] ?? 0) + between;
    if (cost > remaining) break;
    remaining -= cost;
    hidden--;
  }
  return hidden;
}

/**
 * `Breadcrumb(BreadcrumbItem(…)…)`: the trail, the current page last. `.size` is every item's that names none; `.separatorView(view)`
 * sits between items in place of the chevron; `.collapses()` folds the earliest ancestors into a menu when the row is too narrow;
 * `.labels(BreadcrumbLabels(overflow:))` names that menu (`Show more`).
 */
export function Breadcrumb(...items: Child[]): BloomElement {
  const e: BloomElement = el('nav', 'bl-breadcrumb bl-breadcrumb-md');
  nameWithWord(e, 'breadcrumb');
  const list = el('ol', 'bl-breadcrumb-list');
  e.appendChild(list);
  // The `…` of a collapsed trail: always the list's first child, unseen until something folds into it.
  const overflow = el('li', 'bl-breadcrumb-overflow');
  overflow.hidden = true;
  // Bloom's Button (ADR 0015): icon-only, plain, compact.
  const more = m$iconOnly(
    m$size(m$style(Button(Icon(GlyphMetaMorehorizontalpano)), 'plain'), 'compact'),
  );
  more.classList.add('bl-breadcrumb-more');
  more.setAttribute('aria-haspopup', 'listbox');
  more.setAttribute('aria-expanded', 'false');
  nameWithWord(more, 'showMore');
  overflow.appendChild(more);
  list.appendChild(overflow);
  insert(list, items);

  const steps = () =>
    Array.from(list.children).filter((c) =>
      c.classList.contains('bl-breadcrumb-item'),
    ) as HTMLElement[];
  let open: Listbox | null = null;
  const close = () => {
    open?.close();
    open = null;
    more.setAttribute('aria-expanded', 'false');
  };
  more.addEventListener('click', () => {
    if (open) return close();
    const folded = steps().filter((s) => s.hidden);
    open = openListbox({
      anchor: more,
      label: more.getAttribute('aria-label') ?? '',
      options: folded.map((step, i) => {
        const crumb = crumbs.get(step);
        return { value: String(i), label: crumb?.label() ?? '', disabled: !crumb?.enabled() };
      }),
      selected: '',
      keyboard: false,
      checks: false,
      choose: (v) => crumbs.get(folded[Number(v)] as Element)?.activate(),
      dismiss: close,
    });
    more.setAttribute('aria-expanded', 'true');
  });
  onCleanup(close);

  // Collapsing: each item's width measured while it shows, the row's width as it changes.
  let collapses = false;
  const widths = new WeakMap<Element, number>();
  const fitTrail = () => {
    const all = steps();
    if (!collapses || all.length < 2) {
      for (const step of all) step.hidden = false;
      overflow.hidden = true;
      return;
    }
    // Measure what has no width yet (shown for the measure, in the same frame as the fit).
    if (all.some((step) => !widths.get(step))) {
      for (const step of all) step.hidden = false;
      overflow.hidden = true;
      for (const step of all) widths.set(step, Math.ceil(step.getBoundingClientRect().width));
    }
    const available = e.getBoundingClientRect().width;
    const trigger = Math.ceil(overflow.getBoundingClientRect().width) || 28;
    const hidden = collapsedAncestorCount(
      all.map((step) => widths.get(step) ?? 0),
      available,
      trigger,
      0,
    );
    all.forEach((step, i) => {
      step.hidden = i < hidden;
    });
    overflow.hidden = hidden === 0;
  };
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => untrack(fitTrail));
    observer.observe(e);
    onCleanup(() => observer.disconnect());
  }

  return own(
    e,
    {
      size: (v: Value<string>) =>
        bind(v, (s) => {
          for (const n of ['xs', 'sm', 'md', 'lg'])
            e.classList.toggle(`bl-breadcrumb-${n}`, n === rung(s));
        }),
      collapses: (v: Value<boolean> = true) =>
        bind(v, (on) => {
          collapses = on !== false;
          e.classList.toggle('bl-breadcrumb-collapses', collapses);
          fitTrail();
        }),
      separatorView: (view: Child) => {
        // Each gap draws its own copy of the view (it is a picture: a slash, a dot).
        const holder = el('span');
        insert(holder, view);
        for (const sep of list.querySelectorAll(
          ':scope > .bl-breadcrumb-item > .bl-breadcrumb-sep',
        ))
          sep.replaceChildren(...Array.from(holder.childNodes).map((n) => n.cloneNode(true)));
      },
      labels: (v: Value<{ readonly overflow?: string | null } | null | undefined>) =>
        bind(v, (labels) =>
          more.setAttribute('aria-label', $v(labels?.overflow ?? null) ?? bloomWord('showMore')),
        ),
    },
    'breadcrumb',
  );
}
