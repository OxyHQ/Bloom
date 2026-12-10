// `ActivityHeatmap(data)` on the DOM (ADR 0004): Bloom's `ActivityHeatmap` (`activity-heatmap/ActivityHeatmap.tsx`), a GitHub-style contribution graph, without React.
//
// ```swift
// ActivityHeatmap(activity).days(119).endDate("2026-12-06").cellSize("11").spacing("3")
// ```
//
// - **A grid of weeks.** Columns of weeks by seven weekday rows of rounded squares (a quarter of the cell, 2px at least), each coloured by its day's count: a
//   positive count takes `colorScale[number of `levels` it meets]` (clamped), a day with none `emptyTint`. The defaults are the thresholds 3, 6 and 10 (1-2, 3-5,
//   6-9, 10+) over four opacity steps of the primary colour (0.32, 0.52, 0.75, 1) on the muted fill. The first column starts on the week's first day (`weekStart`:
//   0 Sunday, 1 Monday), so the leading week is partial; the days after `endDate` are blank cells.
// - **UTC, and never the clock.** Every date is read and counted in UTC, and the grid ends on `endDate` (`YYYY-MM-DD`), else on the latest day of `data`: the
//   component never reads the system clock, so a page that wants today passes it.
// - **Its natural size.** The graph is exactly the grid's width (`columns * cellSize + gaps`), at the start of its parent's cross axis: it neither stretches nor
//   shrinks, and its cells keep `cellSize` (12 by default; `spacing` is 3). A month's short name labels the first column of that month, in the locale (`labels`
//   gives words of your own, with weekday names for a column of them to the left).
// - **Pressing.** With `onPressDay` each populated cell is a button named "date: count".

import { bind, el } from './core';
import { type BloomElement, own } from './nodes';
import * as tokens from './tokens.generated';
import { $v, type Value, callback } from './reactive';

/** A day of the graph. */
export interface ActivityHeatmapDay {
  /** `YYYY-MM-DD` (read in UTC). */
  readonly date: string;
  readonly count: number;
}

/** Words of the app's own for the graph's axes. */
export interface ActivityHeatmapLabels {
  /** Twelve short month names, January first. */
  readonly months?: readonly string[];
  /** Seven short weekday names, Sunday first; given, a column of them is drawn to the left of the grid. */
  readonly weekdays?: readonly string[];
}

const DAY_MS = 86_400_000;
const DEFAULT_DAYS = 364;
/** One threshold per step above the first: 1-2, 3-5, 6-9, 10+. */
const DEFAULT_LEVELS: readonly number[] = [3, 6, 10];
/** Four steps for three thresholds: a level is the number of thresholds a count meets, so `N` thresholds address `N + 1` colours. */
const DEFAULT_ALPHAS = [0.32, 0.52, 0.75, 1];
const MONTH_ROW_HEIGHT = 16;
const WEEKDAY_COLUMN = 26;
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})/;

function parseKey(key: string): number | null {
  const match = DATE_KEY.exec(key);
  if (match) return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const parsed = Date.parse(key);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatKey(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** The thresholds `count` meets: its index in the colour scale. */
function levelFor(count: number, levels: readonly number[]): number {
  if (count <= 0) return 0;
  let level = 0;
  for (const threshold of levels) {
    if (count >= threshold) level += 1;
    else break;
  }
  return level;
}

/** A length as the language writes one: a space token (`"11"`, `.md`) or pixels. */
function pixels(value: string | number | null | undefined, fallback: number): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const named = tokens.space[value];
    if (typeof named === 'number') return named;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/** The locale's short month names, January first. */
function monthNames(): string[] {
  const format = new Intl.DateTimeFormat(globalThis.document?.documentElement.lang || undefined, {
    month: 'short',
    timeZone: 'UTC',
  });
  return Array.from({ length: 12 }, (_, month) => format.format(Date.UTC(2021, month, 1)));
}

/** A colour the language names (`.primary`) or writes (`#fff`). */
function colour(value: string): string {
  return tokens.colors[value] ?? value;
}

/** `ActivityHeatmap(data)`: see the file's header. */
export function ActivityHeatmap(
  data: Value<readonly ActivityHeatmapDay[] | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-heatmap');
  let days = DEFAULT_DAYS;
  let endDate: string | undefined;
  let levels: readonly number[] = DEFAULT_LEVELS;
  let scale: readonly string[] | undefined;
  let empty: string | undefined;
  let cellSize = 12;
  let gap = 3;
  let weekStart = 0;
  let labels: ActivityHeatmapLabels | undefined;
  let press: ((day: ActivityHeatmapDay) => unknown) | undefined;
  let pending = false;

  const draw = (): void => {
    pending = false;
    e.replaceChildren();
    const counts = new Map<string, number>();
    let latest: number | null = null;
    for (const entry of $v(data) ?? []) {
      const ts = parseKey(entry.date);
      if (ts === null) continue;
      const key = formatKey(ts);
      counts.set(key, (counts.get(key) ?? 0) + entry.count);
      if (latest === null || ts > latest) latest = ts;
    }
    const given = endDate ? parseKey(endDate) : null;
    const end = given ?? latest;
    if (end === null) return;

    const total = Math.max(1, Math.floor(days));
    const rawStart = end - (total - 1) * DAY_MS;
    const back = (new Date(rawStart).getUTCDay() - weekStart + 7) % 7;
    const start = rawStart - back * DAY_MS;
    const columns = Math.ceil((Math.floor((end - start) / DAY_MS) + 1) / 7);
    const sorted = [...levels].sort((a, b) => a - b);
    const colours =
      scale?.map(colour) ??
      DEFAULT_ALPHAS.map(
        (alpha) => `color-mix(in srgb, var(--primary) ${alpha * 100}%, transparent)`,
      );
    const none = empty === undefined ? 'var(--muted)' : colour(empty);

    const weekdays = labels?.weekdays;
    const gutter = weekdays ? WEEKDAY_COLUMN + gap : 0;
    const gridWidth = columns * cellSize + Math.max(0, columns - 1) * gap;
    e.style.width = `${gutter + gridWidth}px`;
    e.style.setProperty('--bl-heatmap-cell', `${cellSize}px`);
    e.style.setProperty('--bl-heatmap-gap', `${gap}px`);
    e.style.setProperty('--bl-heatmap-radius', `${Math.max(2, Math.round(cellSize * 0.25))}px`);

    const names = labels?.months ?? monthNames();
    const monthRow = el('div', 'bl-heatmap-months');
    monthRow.style.height = `${MONTH_ROW_HEIGHT}px`;
    monthRow.style.width = `${gridWidth}px`;
    monthRow.style.marginLeft = `${gutter}px`;
    let lastMonth = -1;
    for (let c = 0; c < columns; c++) {
      const month = new Date(start + c * 7 * DAY_MS).getUTCMonth();
      if (month === lastMonth) continue;
      lastMonth = month;
      const label = el('span', 'bl-heatmap-month');
      label.style.left = `${c * (cellSize + gap)}px`;
      label.textContent = names[month] ?? '';
      monthRow.appendChild(label);
    }
    e.appendChild(monthRow);

    const body = el('div', 'bl-heatmap-body');
    if (weekdays) {
      const column = el('div', 'bl-heatmap-weekdays');
      column.style.width = `${WEEKDAY_COLUMN}px`;
      column.style.marginRight = `${gap}px`;
      for (let r = 0; r < 7; r++) {
        const row = el('div', 'bl-heatmap-weekday');
        row.style.height = `${cellSize}px`;
        row.style.marginBottom = r < 6 ? `${gap}px` : '0';
        row.textContent = weekdays[(weekStart + r) % 7] ?? '';
        column.appendChild(row);
      }
      body.appendChild(column);
    }
    const grid = el('div', 'bl-heatmap-grid');
    for (let c = 0; c < columns; c++) {
      const column = el('div', 'bl-heatmap-column');
      column.style.marginRight = c < columns - 1 ? `${gap}px` : '0';
      for (let r = 0; r < 7; r++) {
        const ts = start + (c * 7 + r) * DAY_MS;
        const blank = ts > end;
        const key = blank ? '' : formatKey(ts);
        const count = blank ? 0 : (counts.get(key) ?? 0);
        const pressable = !blank && press !== undefined;
        const cell = el(pressable ? 'button' : 'div', 'bl-heatmap-cell');
        cell.style.marginBottom = r < 6 ? `${gap}px` : '0';
        if (!blank) {
          const level = Math.min(levelFor(count, sorted), colours.length - 1);
          cell.style.backgroundColor = count <= 0 ? none : (colours[level] ?? none);
        }
        if (cell instanceof HTMLButtonElement) {
          cell.type = 'button';
          cell.setAttribute('aria-label', `${key}: ${count}`);
          const day: ActivityHeatmapDay = { date: key, count };
          cell.addEventListener('click', () => void press?.(day));
        }
        column.appendChild(cell);
      }
      grid.appendChild(column);
    }
    body.appendChild(grid);
    e.appendChild(body);
  };

  /** One redraw for every modifier of the chain, after it is applied. */
  const redraw = (): void => {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      if (pending) draw();
    });
  };
  bind(data as Value<unknown>, redraw);

  return own(e, {
    days: (v: Value<number>) =>
      bind(v, (n) => {
        days = n;
        redraw();
      }),
    endDate: (v: Value<string | null | undefined>) =>
      bind(v, (d) => {
        endDate = d ?? undefined;
        redraw();
      }),
    levels: (v: Value<readonly number[]>) =>
      bind(v, (l) => {
        levels = l;
        redraw();
      }),
    emptyTint: (v: Value<string>) =>
      bind(v, (c) => {
        empty = c;
        redraw();
      }),
    cellSize: (v: Value<string | number>) =>
      bind(v, (s) => {
        cellSize = pixels(s, 12);
        redraw();
      }),
    spacing: (v: Value<string | number>) =>
      bind(v, (s) => {
        gap = pixels(s, 3);
        redraw();
      }),
    weekStart: (v: Value<number>) =>
      bind(v, (w) => {
        weekStart = w === 1 ? 1 : 0;
        redraw();
      }),
    labels: (v: Value<ActivityHeatmapLabels | undefined>) =>
      bind(v, (l) => {
        labels = l;
        redraw();
      }),
    onPressDay: (v: (day: ActivityHeatmapDay) => unknown) => {
      press = callback(v);
      redraw();
    },
    colorScale: (v: Value<readonly string[]>) =>
      bind(v, (s) => {
        scale = s;
        redraw();
      }),
  });
}
