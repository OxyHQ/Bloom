// Bloom's `Table` on the DOM (ADR 0004): the kit's `table/Table.tsx` without React. Its rules are `table.css` (`paint.ts`, only on a
// page that draws one).
//
//                     md          sm
//   cell inset        10 / 12     6 / 10      (vertical / horizontal)
//   text              14/20 500   13/18 500
//   body row          40          30          (+1px hairline between rows)
//   header row        40 (+2)     30 (+2)     (hairline above and below; 44 / 36 with the 24px sort chevron)
//
// No corner and no outer border: the table sits in a surface that owns them. The columns are one CSS grid: each `TableColumn` of the
// header is a track (a fixed `.width`, `fit` to its content, else its `.share` of what is left, at least its `.minWidth`), and every row
// is a subgrid of it, so a cell lines up with its column however its rows are built (a `for` over the data, rows added later). A column's
// `.align` reaches the cells under it through the table's `--bl-tc-align-<n>`. `.minWidth` on the table keeps it at least that wide: a
// narrower container scrolls it sideways. A width is a token or points (`.width(130)`, a column's width the app computes). Roles are
// ARIA's table set (`table` › `rowgroup` › `row` › `columnheader` | `cell`).
//
// `.style(.inset)` is the dashboard's flex-row table: its rows sit behind a 12 leading gutter (the first track is 12 wider, so every column
// keeps its width) that the first column is flush against, a row's hairline starts after the gutter, a selected row takes no fill, a
// sorted column's label reads in the foreground, and the empty state is a 40 band in place of the 160 one.

import { bind, type Child, el, insert } from './core';
import { space } from './modifiers';
import { type BloomElement, own } from './nodes';
import { $r, $signal, $v, type Getter, type Value } from './reactive';

/** A column's layout (or a cell's own): its width, share, least width, alignment, and the table width it drops out under. */
interface Layout {
  width: Getter<string | number | null | undefined>;
  share: Getter<number | null | undefined>;
  minWidth: Getter<string | number | null | undefined>;
  align: Getter<string | null | undefined>;
  hiddenBelow: Getter<string | number | null | undefined>;
}

const layouts = new WeakMap<Element, Layout>();

/** The CSS of a horizontal alignment. */
const JUSTIFY: Record<string, string> = { start: 'flex-start', center: 'center', end: 'flex-end' };

/** The layout modifiers of a column or a cell: its own handlers, read by the table. */
function layoutOf(e: BloomElement): Record<string, (...args: never[]) => void> {
  const [width, setWidth] = $signal<string | number | null | undefined>(undefined);
  const [share, setShare] = $signal<number | null | undefined>(undefined);
  const [minWidth, setMinWidth] = $signal<string | number | null | undefined>(undefined);
  const [align, setAlign] = $signal<string | null | undefined>(undefined);
  const [hiddenBelow, setHiddenBelow] = $signal<string | number | null | undefined>(undefined);
  layouts.set(e, { width, share, minWidth, align, hiddenBelow });
  // A cell's own alignment wins over its column's.
  bind(align, (a) => {
    if (a == null) e.style.removeProperty('--bl-tc-align');
    else e.style.setProperty('--bl-tc-align', JUSTIFY[a] ?? a);
  });
  return {
    width: (v: Value<string | number | null | undefined>) => bind(v, setWidth),
    share: (v: Value<number | null | undefined>) => bind(v, setShare),
    minWidth: (v: Value<string | number | null | undefined>) => bind(v, setMinWidth),
    align: (v: Value<string | null | undefined>) => bind(v, setAlign),
    hiddenBelow: (v: Value<string | number | null | undefined>) => bind(v, setHiddenBelow),
  };
}

/** The columns `.hiddenBelow` reaches, as the cells' `--bl-tc-display-<n>` rules in `table.css` do (`.align`'s twelve). */
const HIDEABLE_COLUMNS = 12;

/** The table widths a column drops out under, each one container query rule of the page's (`belowRule`). */
const belowRules = new Set<string>();

/**
 * `.hiddenBelow(w)`: the custom properties a table narrower than `w` sets on its grid (`--bl-below-<w>-track: 0px`,
 * `--bl-below-<w>-display: none`), one `@container bl-table (width < w)` rule of the page per width, written the first time a column
 * asks for it. CSS decides when: the rule is the table's container query (`table.css`: every table is an inline-size container), and
 * a column's track and its cells read the properties with their own as the fallback.
 */
function belowRule(width: string): string {
  const key = width.replace(/[^a-z0-9]/gi, '-');
  if (belowRules.has(key)) return key;
  belowRules.add(key);
  const document = globalThis.document;
  if (!document) return key;
  let sheet = document.head.querySelector<HTMLStyleElement>('style[data-bloom-table-widths]');
  if (!sheet) {
    sheet = document.createElement('style');
    sheet.setAttribute('data-bloom-table-widths', '');
    document.head.appendChild(sheet);
  }
  sheet.append(
    `@container bl-table (width < ${width}) { .bl-table-grid { --bl-below-${key}-track: 0px; --bl-below-${key}-display: none; } }\n`,
  );
  return key;
}

/** The inset style's leading gutter: the first track is this much wider, and its rows sit behind it. */
const INSET_GUTTER = 12;

/**
 * The grid track of a layout: a fixed width, `max-content` for `fit`, else a share of what is left, at least its least width. `gutter`
 * widens a fixed width and a least width by the inset style's leading gutter (the first track's); `max-content` and a share already
 * take the gutter in, as the rows' own inset.
 */
function track(layout: Layout | undefined, gutter = 0): string {
  const plus = (css: string | undefined) =>
    css == null ? (gutter ? `${gutter}px` : '0') : gutter ? `calc(${css} + ${gutter}px)` : css;
  if (!layout) return `minmax(${plus(undefined)}, 1fr)`;
  const width = layout.width();
  if (width === 'fit' || width === 'auto') return 'max-content';
  const fixed = width != null ? space(width) : undefined;
  if (fixed != null) return plus(fixed);
  return `minmax(${plus(space(layout.minWidth()))}, ${layout.share() ?? 1}fr)`;
}

/** Strings and numbers in the table's type; a view as it is. */
function content(cell: HTMLElement, value: Value<unknown>): void {
  const plain = (v: unknown) => typeof v === 'string' || typeof v === 'number';
  if (typeof value === 'function' || plain(value)) {
    const text = el('span', 'bl-table-text');
    let shown = false;
    bind(value as Value<unknown>, (v) => {
      if (plain(v)) {
        text.textContent = String(v);
        if (!shown) cell.replaceChildren(text);
        shown = true;
      } else {
        shown = false;
        cell.replaceChildren();
        insert(cell, v as Child);
      }
    });
    return;
  }
  insert(cell, value as Child);
}

/** The element children of `e`, in order. */
const elements = (e: Element): Element[] => Array.from(e.children);

/**
 * `Table(TableHeader(…), TableBody(…))`: Bloom's `Table`. `.size(.sm)` is the denser rows, `.minWidth(…)` its narrowest width (a narrower
 * container scrolls it sideways, as the kit's horizontal `ScrollArea` did).
 */
export function Table(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-table bl-table-md');
  e.setAttribute('role', 'table');
  const grid = el('div', 'bl-table-grid');
  e.appendChild(grid);
  insert(grid, children);
  // The tracks: the header's columns, else the cells of the first row.
  const header = grid.querySelector(':scope > .bl-table-header > .bl-table-row');
  const first = grid.querySelector(':scope > .bl-table-body > .bl-table-row');
  const lead = elements(header ?? first ?? grid).filter((c) =>
    c.classList.contains('bl-table-cell'),
  );
  const columns = lead.map((cell) => layouts.get(cell));
  const [inset, setInset] = $signal(false);
  // A column that drops out under a table width: its track, and the display of its cells (`--bl-tc-display-<n>`), take the properties
  // that width's container query sets (`belowRule`), their own as the fallback.
  const below = (layout: Layout | undefined): string | undefined => {
    const given = layout?.hiddenBelow();
    // None, or 0 (a `DataColumn` that never drops out): no rule.
    const width = given == null || given === 0 || given === '0' ? undefined : space(given);
    return width == null ? undefined : belowRule(width);
  };
  bind(
    $r(
      () =>
        columns
          .map((layout, i) => {
            const own = track(layout, i === 0 && inset() ? INSET_GUTTER : 0);
            const key = i < HIDEABLE_COLUMNS ? below(layout) : undefined;
            return key ? `var(--bl-below-${key}-track, ${own})` : own;
          })
          .join(' ') || 'minmax(0, 1fr)',
    ),
    (tracks) => grid.style.setProperty('--bl-table-cols', tracks),
  );
  columns.forEach((layout, i) => {
    if (!layout || i >= HIDEABLE_COLUMNS) return;
    bind(
      $r(() => below(layout)),
      (key) => {
        const name = `--bl-tc-display-${i + 1}`;
        if (key) grid.style.setProperty(name, `var(--bl-below-${key}-display, flex)`);
        else grid.style.removeProperty(name);
      },
    );
  });
  columns.forEach((layout, i) => {
    if (!layout || !header) return;
    bind(layout.align, (a) => {
      const name = `--bl-tc-align-${i + 1}`;
      if (a == null) e.style.removeProperty(name);
      else e.style.setProperty(name, JUSTIFY[a] ?? a);
    });
  });
  return own(
    e,
    {
      size: (v: Value<string>) =>
        bind(v, (s) => {
          const dense = s === 'xs' || s === 'sm';
          e.classList.toggle('bl-table-sm', dense);
          e.classList.toggle('bl-table-md', !dense);
        }),
      minWidth: (v: Value<string | number | null | undefined>) =>
        bind(v, (w) => {
          const width = space(w);
          e.classList.toggle('bl-table-scrolls', width != null);
          if (width == null) grid.style.removeProperty('min-width');
          else grid.style.minWidth = width;
        }),
      style: (v: Value<string | null | undefined>) =>
        bind(v, (s) => {
          e.classList.toggle('bl-table-inset', s === 'inset');
          setInset(s === 'inset');
        }),
    },
    'table',
  );
}

/** `TableHeader(TableColumn(…)…)`: the header row, on the header's fill between two hairlines. */
export function TableHeader(...columns: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-table-header');
  e.setAttribute('role', 'rowgroup');
  const row = el('div', 'bl-table-row');
  row.setAttribute('role', 'row');
  insert(row, columns);
  e.appendChild(row);
  return e;
}

const SORT_PATH =
  'M12.7071 15.2929C12.3166 15.6834 11.6834 15.6834 11.2929 15.2929L7.70711 11.7071C7.07714 11.0771 7.52331 10 8.41421 10H15.5858C16.4767 10 16.9229 11.0771 16.2929 11.7071L12.7071 15.2929Z';

function sortChevron(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('class', 'bl-table-sort-chevron');
  s.setAttribute('width', '24');
  s.setAttribute('height', '24');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', SORT_PATH);
  p.setAttribute('fill', 'currentColor');
  s.appendChild(p);
  return s;
}

/**
 * `TableColumn(label)`: a column's header and its layout (`.width`, `.share`, `.minWidth`, `.align`), which the cells under it take.
 * `.sort(direction) { … }` makes the label a button with the sort chevron (down when descending, turned up when ascending, kept but
 * unseen for `none`, so the header never shifts) and announces the order (`aria-sort`); `.prefix(view)` sits before it, outside the
 * button (a select-all checkbox).
 */
export function TableColumn(label: Value<unknown>): BloomElement {
  const e: BloomElement = el('div', 'bl-table-cell bl-table-column');
  e.setAttribute('role', 'columnheader');
  const body = el('div', 'bl-table-column-label');
  content(body, label);
  e.appendChild(body);
  let button: HTMLButtonElement | null = null;
  return own(e, {
    ...layoutOf(e),
    sort: (
      direction: Value<string | null | undefined>,
      action?: Value<(() => unknown) | null | undefined>,
    ) => {
      if (!button) {
        button = el('button', 'bl-table-sort');
        button.type = 'button';
        button.append(body, sortChevron());
        e.appendChild(button);
      }
      const sorter = button;
      sorter.addEventListener('click', () => {
        const run = action === undefined ? undefined : $v(action);
        run?.();
      });
      bind(direction, (d) => {
        const order = d === 'ascending' || d === 'descending' ? d : 'none';
        e.setAttribute('aria-sort', order);
        sorter.dataset.sort = order;
      });
    },
    prefix: (view: Child) => {
      const lead = el('div', 'bl-table-column-prefix');
      insert(lead, view);
      e.insertBefore(lead, e.firstChild);
    },
  });
}

/** `TableBody(TableRow(…)…)`: the rows, a hairline between each; `.emptyState(…)` fills a 160 band while it has none. */
export function TableBody(...rows: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-table-body');
  e.setAttribute('role', 'rowgroup');
  // The empty band leads, so the last row is the body's last element (no hairline under it).
  const empty = el('div', 'bl-table-empty');
  e.appendChild(empty);
  insert(e, rows);
  return own(e, {
    emptyState: (value: Value<unknown>) => {
      empty.replaceChildren();
      content(empty, value);
    },
  });
}

/** `TableRow(TableCell(…)…)`: one row; `.selected(…)` paints it on the selection's fill and announces it either way. */
export function TableRow(...cells: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-table-row');
  e.setAttribute('role', 'row');
  insert(e, cells);
  return own(e, {
    // A row with a press (it opens its object) is a list row: it takes the interaction states (`docs/interaction-states.mdx`).
    didAddPress: () => e.classList.add('bl-states'),
    selected: (v: Value<boolean | null | undefined> = true) =>
      bind(v, (s) => {
        if (s == null) e.removeAttribute('aria-selected');
        else e.setAttribute('aria-selected', s ? 'true' : 'false');
      }),
  });
}

/** `TableCell(content)`: a string or a number in the table's body type, or a view; it lines up with its column. */
export function TableCell(value: Value<unknown>): BloomElement {
  const e: BloomElement = el('div', 'bl-table-cell');
  e.setAttribute('role', 'cell');
  content(e, value);
  return own(e, layoutOf(e));
}
