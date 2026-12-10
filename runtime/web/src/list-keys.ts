// `.keyboardNavigation(.rows)` on a `VirtualList` (the DOM): its rows are one roving focus group. `j` and `k` move the focus to
// the next and the previous row from anywhere in the page (not while typing, nor with a key held, nor behind a modal), and `↓`/`↑`
// do the same while the focus is in a row; `Enter` opens the row (its view's press, or its link). Only the row that holds the
// group's place is a tab stop, so Tab steps over the list in one go. With no row focused yet, either key starts at the first row
// still readable under the chrome, as Mention's feeds did (`focusAdjacentPost`). A row whose content the window gave back is drawn
// before it is focused, and the list keeps the content of the row holding the focus, so the focus survives the window.

/** What the list hands the group: its rows' body, and how to draw a row whose content was given back. */
export interface KeyRows {
  readonly list: HTMLElement;
  readonly body: HTMLElement;
  readonly draw: (row: HTMLElement) => void;
}

/** A group in the page: what the document's keys move through. */
interface Group extends KeyRows {
  /** The row holding the group's place, once one was focused; until then the first row is the tab stop. */
  current: HTMLElement | null;
  /** The element that is the group's one tab stop now. */
  tabbed: HTMLElement | null;
}

const groups = new Set<Group>();
const watching = new WeakSet<Document>();

/** The rows of the group, in reading order: a pinned row (a profile's tab strip) is the screen's, not a row to read. */
function rowsOf(group: Group): HTMLElement[] {
  return [...group.body.children].filter(isRow);
}

function isRow(row: Element): row is HTMLElement {
  return (
    row instanceof HTMLElement &&
    row.classList.contains('bl-vlist-row') &&
    !row.hasAttribute('data-pinned')
  );
}

/** The row holding the group's place: the one focused last, else the first. */
function placeOf(group: Group): HTMLElement | null {
  if (group.current?.isConnected) return group.current;
  for (const row of group.body.children) if (isRow(row)) return row;
  return null;
}

const FOCUSABLE = 'a[href], button, [tabindex]';

/**
 * The element of a row the focus goes to: the row's view when it is a control (a pressable view, a link around it, a button), found
 * down the row's first views (a context menu's wrapper, a stack around the post) as long as the control is most of the row, never a
 * small control at its start (an avatar's); otherwise the row's block itself.
 */
function stopOf(row: HTMLElement): HTMLElement {
  const height = row.getBoundingClientRect().height;
  let at = row.firstElementChild;
  for (let depth = 0; at instanceof HTMLElement && depth < 4; depth++) {
    if (height > 0 && at.getBoundingClientRect().height < height / 2) break;
    if (at.matches(FOCUSABLE) && !at.hasAttribute('disabled')) return at;
    at = at.firstElementChild;
  }
  return row;
}

/** Makes `row` the group's place: its stop the one tab stop, the stop before it one no more. Only those two are touched. */
function rove(group: Group, row: HTMLElement | null): void {
  group.current = row;
  const place = placeOf(group);
  const stop = place?.firstElementChild ? stopOf(place) : null;
  if (group.tabbed && group.tabbed !== stop) group.tabbed.tabIndex = -1;
  if (stop) stop.tabIndex = 0;
  group.tabbed = stop;
}

/** Whether the page shows a modal that is not around `node`: it owns the keyboard. */
function modalOver(node: Element): boolean {
  const doc = node.ownerDocument;
  for (const modal of doc.querySelectorAll('[aria-modal="true"], dialog[open]')) {
    if (modal.getClientRects().length > 0 && !modal.contains(node)) return true;
  }
  return false;
}

/** Whether `group`'s list is drawn and live: in the page, with a box, not in a tree kept behind another screen. */
function shown(group: Group): boolean {
  return (
    group.list.isConnected &&
    group.list.getClientRects().length > 0 &&
    !group.list.closest('[inert], [aria-hidden="true"]')
  );
}

/** The room the chrome takes at the top of the screen, as the rows' scroll margin says (`nodes.css`). */
function chromeTop(row: HTMLElement): number {
  return parseFloat(getComputedStyle(row).scrollMarginTop) || 0;
}

/** How tall the rows the list holds at the chrome's foot are (`.stickyIndices`, a profile's tab strip): a focused row rests under them. */
function pinnedHeight(group: Group): number {
  let height = 0;
  for (const sticky of group.body.querySelectorAll(':scope > [data-pinned] > [data-sticky]'))
    height += sticky.getBoundingClientRect().height;
  return height;
}

/**
 * Focuses `row`: drawn first if the window gave its content back, then brought to the top of the screen, under the chrome (the rows'
 * scroll margin, `nodes.css`) and the list's pinned rows.
 */
function focusRow(group: Group, row: HTMLElement): void {
  if (!row.firstElementChild) group.draw(row);
  rove(group, row);
  const target = group.tabbed ?? row;
  target.focus({ preventScroll: true });
  const pinned = pinnedHeight(group);
  const top = chromeTop(row) + pinned;
  if (pinned > 0) row.style.scrollMarginTop = `${top}px`;
  const go = () => row.scrollIntoView({ block: 'start' });
  go();
  // The rows above it that were never drawn hold an estimate, and draw as the scroll reaches them: go again over the next frames
  // while the row has moved off its place and still holds the focus.
  let frames = 0;
  const settle = () => {
    if (frames++ >= 3 || !row.contains(row.ownerDocument.activeElement)) {
      if (pinned > 0) row.style.removeProperty('scroll-margin-top');
      return;
    }
    if (Math.abs(row.getBoundingClientRect().top - top) > 1) go();
    requestAnimationFrame(settle);
  };
  requestAnimationFrame(settle);
}

/** The group a key moves through: the one holding the focus, else the first shown whose list is on screen. */
function groupFor(active: Element | null): Group | undefined {
  for (const group of groups) if (active && group.body.contains(active)) return group;
  const height = globalThis.innerHeight || Number.POSITIVE_INFINITY;
  for (const group of groups) {
    if (!shown(group) || modalOver(group.list)) continue;
    const box = group.list.getBoundingClientRect();
    if (box.bottom > 0 && box.top < height) return group;
  }
  return undefined;
}

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

function onKey(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing)
    return;
  if (typing(event.target)) return;
  const doc = (event.currentTarget as Document | null) ?? document;
  const active = doc.activeElement;
  const key = event.key;
  const step = key === 'j' || key === 'ArrowDown' ? 1 : key === 'k' || key === 'ArrowUp' ? -1 : 0;
  if (step === 0 && key !== 'Enter') return;
  const group = groupFor(active);
  if (!group || !shown(group) || modalOver(group.list)) return;
  const rows = rowsOf(group);
  const at = rows.findIndex((row) => active !== null && row.contains(active));
  if (key === 'Enter') {
    // A row's own block holds the focus only when its view is not a control: its view takes the press.
    const row = rows[at];
    if (row && active === row) {
      event.preventDefault();
      (row.firstElementChild as HTMLElement | null)?.click();
    }
    return;
  }
  // The arrows move between rows only from a row; elsewhere they scroll the page, as they always do.
  if (at < 0 && key.startsWith('Arrow')) return;
  let to: number;
  if (at >= 0) to = Math.min(rows.length - 1, Math.max(0, at + step));
  else {
    const reading = rows.findIndex((row) => row.getBoundingClientRect().bottom > chromeTop(row));
    to = reading === -1 ? rows.length - 1 : reading;
  }
  const row = rows[to];
  if (!row) return;
  event.preventDefault();
  focusRow(group, row);
}

/** Starts the group for a list; the answer stops it. */
export function keyboardRows(rows: KeyRows): {
  drawn: (row: HTMLElement) => void;
  stop: () => void;
} {
  const group: Group = { ...rows, current: null, tabbed: null };
  groups.add(group);
  const doc = rows.list.ownerDocument;
  if (!watching.has(doc)) {
    watching.add(doc);
    doc.addEventListener('keydown', onKey);
  }
  // A row focused another way (a click, Tab) holds the group's place from then on.
  const onFocus = (event: FocusEvent) => {
    const row = rowsOf(group).find((r) => event.target instanceof Node && r.contains(event.target));
    if (row && row !== group.current) rove(group, row);
  };
  rows.body.addEventListener('focusin', onFocus);
  // The rows drawn in one pass (the first screen, a page the app read, a row drawn again after the window gave its content back)
  // are settled together once they are in the body: a row's control is a tab stop only in the row holding the group's place.
  const drawn = new Set<HTMLElement>();
  return {
    drawn: (row) => {
      drawn.add(row);
      if (drawn.size > 1) return;
      queueMicrotask(() => {
        const place = placeOf(group);
        for (const each of drawn) {
          if (!each.isConnected || !each.firstElementChild) continue;
          if (each === place) rove(group, group.current);
          else {
            const stop = stopOf(each);
            if (stop !== each) stop.tabIndex = -1;
          }
        }
        drawn.clear();
      });
    },
    stop: () => {
      groups.delete(group);
      rows.body.removeEventListener('focusin', onFocus);
    },
  };
}
