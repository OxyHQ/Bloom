// `DatePicker($day)` and `TimeField($time)` on the DOM (ADR 0004): Bloom's web `DatePicker` and `TimeField` (`src/date-picker`)
// without React, as Android's `DatePicker.kt` draws the same tree.
//
// - **DatePicker** (`DatePicker.tsx`, `PickerShell.tsx`): the trigger is Bloom's neutral outline `Button` at `md`, held at 38, a 20
//   calendar glyph and the day (`Sep 16, 2026`) or the placeholder. It opens Bloom's anchored panel (`floating.ts`, the popover the
//   pickers open on the web: 24 round, no padding of its own, the secondary background) holding one month (`CalendarMonth.tsx`: a
//   326 card, 16 round, 15 in, the chevrons either side of the title, the weekday row and the 32 days 12 apart, the chosen one on the
//   primary's subtle pill) and the footer: the pending day as an editable `DD/MM/YYYY` chip (`DateChipInput.tsx`), then Cancel and
//   Apply. The choice is pending until Apply; Cancel, Escape or a press outside drop it, and every open starts from the bound day.
// - **TimeField** (`TimeField.tsx`, `time.ts`): a text field 104 × 38 (`sm` 96 × 32), 10 round, the chip's border and fill, its
//   own draft while typing, committed on blur or Enter (forgiving: `9`, `930`, `9.30`, `9pm`, `21:30`), Escape reverts, the arrows
//   move by `.step` and commit at once, clamped to `.bounds`. Its value is always the 24h `"HH:mm"`; `.hourFormat("12h")` draws it
//   as `2:30 PM`.

import { glass } from './glass';
import { bind, doc, el } from './core';
import { type Floating, openFloating } from './floating';
import { RiCalendarLine } from './glyphs.generated';
import { m$iconOnly, m$shape, m$size, m$style } from './modifiers';
import { Button, Icon, type BloomElement, own } from './nodes';
import { $v, type Value } from './reactive';

/** A day binding `[get, set]`. */
type DateBinding = readonly [Value<Date | null | undefined>, (value: Date | null) => unknown];
/** A time binding `[get, set]`. */
type TimeBinding = readonly [Value<string | null | undefined>, (value: string | null) => unknown];
/** A presented binding `[get, set]`. */
type OpenBinding = readonly [Value<boolean>, (open: boolean) => unknown];

/** `.labels({ … })`: wording of the caller's own. */
interface DatePickerLabels {
  readonly cancel?: string;
  readonly apply?: string;
  readonly previousMonth?: string;
  readonly nextMonth?: string;
}

// ---- strings (src/date-picker/messages.ts) ------------------------------------------------------

type Messages = readonly [
  cancel: string,
  apply: string,
  previousMonth: string,
  nextMonth: string,
  datePlaceholder: string,
  dateLabel: string,
];

/** `DATE_PICKER_MESSAGES` in each Bloom language, by its language subtag; English otherwise. */
const MESSAGES: Readonly<Record<string, Messages>> = {
  en: ['Cancel', 'Apply', 'Previous month', 'Next month', 'Select date', 'Date'],
  ar: ['إلغاء', 'تطبيق', 'الشهر السابق', 'الشهر التالي', 'اختر تاريخًا', 'التاريخ'],
  bn: ['বাতিল', 'প্রয়োগ করুন', 'আগের মাস', 'পরের মাস', 'তারিখ বেছে নিন', 'তারিখ'],
  ca: ['Cancel·la', 'Aplica', 'Mes anterior', 'Mes següent', 'Selecciona una data', 'Data'],
  de: ['Abbrechen', 'Übernehmen', 'Vorheriger Monat', 'Nächster Monat', 'Datum auswählen', 'Datum'],
  es: ['Cancelar', 'Aplicar', 'Mes anterior', 'Mes siguiente', 'Seleccionar fecha', 'Fecha'],
  fr: ['Annuler', 'Appliquer', 'Mois précédent', 'Mois suivant', 'Sélectionner une date', 'Date'],
  hi: ['रद्द करें', 'लागू करें', 'पिछला महीना', 'अगला महीना', 'तारीख़ चुनें', 'तारीख़'],
  id: ['Batal', 'Terapkan', 'Bulan sebelumnya', 'Bulan berikutnya', 'Pilih tanggal', 'Tanggal'],
  it: ['Annulla', 'Applica', 'Mese precedente', 'Mese successivo', 'Seleziona una data', 'Data'],
  ja: ['キャンセル', '適用', '前の月', '次の月', '日付を選択', '日付'],
  pt: ['Cancelar', 'Aplicar', 'Mês anterior', 'Próximo mês', 'Selecionar data', 'Data'],
  ru: ['Отмена', 'Применить', 'Предыдущий месяц', 'Следующий месяц', 'Выберите дату', 'Дата'],
  tr: ['İptal', 'Uygula', 'Önceki ay', 'Sonraki ay', 'Tarih seçin', 'Tarih'],
  zh: ['取消', '应用', '上个月', '下个月', '选择日期', '日期'],
};

function messagesOf(locale: string): Messages {
  const lang = locale.split(/[-_]/)[0]?.toLowerCase() ?? 'en';
  return MESSAGES[lang] ?? MESSAGES.en!;
}

/** The page's language: the document's, else the browser's. */
function pageLocale(): string {
  return (
    doc().documentElement.lang ||
    (globalThis as { navigator?: { language?: string } }).navigator?.language ||
    'en'
  );
}

// ---- the calendar's date maths (src/date-picker/calendar-grid.ts) -------------------------------

/** A day at its local midnight (`startOfDay`). */
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameDay(a: Date | null, b: Date | null): boolean {
  return (
    a != null &&
    b != null &&
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** `addMonths`, the day clamped into the target month (Jan 31 + 1 → Feb 28). */
export function addMonths(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return new Date(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), last));
}

/** `buildMonthGrid`: week rows of seven, as many as the month needs (4 to 6); `null` outside it. */
export function monthGrid(month: Date, weekStart: number): (Date | null)[][] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const leading = (first.getDay() - weekStart + 7) % 7;
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const rows = Math.ceil((leading + length) / 7);
  const out: (Date | null)[][] = [];
  for (let r = 0; r < rows; r++) {
    const week: (Date | null)[] = [];
    for (let c = 0; c < 7; c++) {
      const day = r * 7 + c - leading + 1;
      week.push(
        day >= 1 && day <= length ? new Date(first.getFullYear(), first.getMonth(), day) : null,
      );
    }
    out.push(week);
  }
  return out;
}

/** `isDateDisabled`: before `min`, after `max`, or rejected by `unavailable`. */
function disabledDay(
  day: Date,
  min: Date | null,
  max: Date | null,
  unavailable: ((date: Date) => boolean) | null,
): boolean {
  if (min && day < startOfDay(min)) return true;
  if (max && day > startOfDay(max)) return true;
  return unavailable ? !!unavailable(day) : false;
}

/** The locale tag formatting uses: the Gregorian calendar, whatever the locale's own. */
function gregorian(locale: string): string {
  return locale === '' || locale.includes('-u-') ? locale : `${locale}-u-ca-gregory`;
}

function format(date: Date, locale: string, options: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat(gregorian(locale), options).format(date);
  } catch {
    return new Intl.DateTimeFormat('en', options).format(date);
  }
}

/** `formatChipDate`: `DD/MM/YYYY`. */
export function formatChipDate(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** `parseChipDate`: `DD/MM/YYYY` back, or `null` when it is not a real day (Feb 30 is rejected). */
export function parseChipDate(text: string): Date | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
    ? date
    : null;
}

// ---- time (src/date-picker/time.ts) -------------------------------------------------------------

const HH_MM = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** `"14:30"` → 870; `null` for anything that is not a 24h `HH:mm`. */
export function toMinutes(value: string): number | null {
  const match = HH_MM.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 870 → `"14:30"`, wrapping within the day. */
export function fromMinutes(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

/** `"14:30"` → `"14:30"` (24h) or `"2:30 PM"` (12h). */
export function formatTime(value: string, hourFormat: string): string {
  const minutes = toMinutes(value);
  if (minutes == null) return value;
  if (hourFormat !== '12h') return fromMinutes(minutes);
  const h = Math.floor(minutes / 60);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** What somebody typed → `"HH:mm"`, or `null` (`9`, `930`, `9.30`, `9:3`, `0930`, `9 30`, `9pm`, `9:30 p.m.`, `21:30`). */
export function parseTime(text: string, hourFormat = '24h'): string | null {
  const raw = text.trim().toLowerCase();
  if (raw === '') return null;
  const period = /(^|[^a-z])(a\.?m\.?|p\.?m\.?)\s*$/.exec(raw);
  const meridiem = period ? (period[2]!.startsWith('a') ? 'am' : 'pm') : null;
  const digits = (meridiem ? raw.slice(0, period!.index + period![1]!.length) : raw).trim();
  let hour: number;
  let minute: number;
  const separated = /^(\d{1,2})\s*[:.\s]\s*(\d{1,2})$/.exec(digits);
  if (separated) {
    hour = Number(separated[1]);
    minute = Number(separated[2]!.padEnd(2, '0'));
  } else if (/^\d{3,4}$/.test(digits)) {
    hour = Number(digits.slice(0, digits.length - 2));
    minute = Number(digits.slice(-2));
  } else if (/^\d{1,2}$/.test(digits)) {
    hour = Number(digits);
    minute = 0;
  } else return null;
  if (minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = meridiem === 'pm' ? (hour % 12) + 12 : hour % 12;
  } else if (hour > 23) return null;
  void hourFormat;
  return fromMinutes(hour * 60 + minute);
}

interface TimeBounds {
  step?: number;
  min?: string | null;
  max?: string | null;
}

/** The nearest multiple of `step` minutes from midnight, inside `min`..`max`, never past the day's end. */
export function snapTime(
  value: string,
  {
    step = 1,
    min,
    max,
    round = 'nearest',
  }: TimeBounds & { round?: 'nearest' | 'up' | 'down' } = {},
): string | null {
  const minutes = toMinutes(value);
  if (minutes == null) return null;
  const size = Math.max(1, Math.round(step));
  const scaled = minutes / size;
  let snapped =
    (round === 'up'
      ? Math.ceil(scaled)
      : round === 'down'
        ? Math.floor(scaled)
        : Math.round(scaled)) * size;
  const low = min ? toMinutes(min) : null;
  const high = max ? toMinutes(max) : null;
  if (low != null && high != null && low > high) return null;
  if (low != null && snapped < low) snapped = low;
  if (high != null && snapped > high) snapped = high;
  if (snapped > 1439) snapped = high ?? 1439;
  if (snapped < 0) snapped = low ?? 0;
  return fromMinutes(snapped);
}

/** One arrow press: `direction * step` minutes, or the first time inside the bounds when there is none; clamped, never wrapped. */
export function stepTime(
  value: string | null,
  direction: 1 | -1,
  { step = 1, min, max }: TimeBounds = {},
): string | null {
  const size = Math.max(1, Math.round(step));
  const low = min ? toMinutes(min) : null;
  const high = max ? toMinutes(max) : null;
  if (low != null && high != null && low > high) return null;
  const current = value ? toMinutes(value) : null;
  if (current == null) {
    const start = direction === 1 ? (low ?? 0) : (high ?? 1439);
    return snapTime(fromMinutes(start), {
      step: size,
      min,
      max,
      round: direction === 1 ? 'up' : 'down',
    });
  }
  let next = current + direction * size;
  if (low != null && next < low) next = low;
  if (high != null && next > high) next = high;
  return fromMinutes(Math.min(1439, Math.max(0, next)));
}

// ---- DatePicker -----------------------------------------------------------------------------------

const SVG_NS = 'http://www.w3.org/2000/svg';
/** `MonthChevron`: a 2px round-capped stroke in a 16 box (MonthNavButton.tsx's own path). */
const CHEVRON_LEFT = 'M9 4L5.70711 7.29289C5.31658 7.68342 5.31658 8.31658 5.70711 8.70711L9 12';
const CHEVRON_RIGHT = 'M7 4L10.2929 7.29289C10.6834 7.68342 10.6834 8.31658 10.2929 8.70711L7 12';

function chevron(path: string): SVGSVGElement {
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 16 16');
  s.setAttribute('width', '16');
  s.setAttribute('height', '16');
  s.setAttribute('fill', 'none');
  s.setAttribute('aria-hidden', 'true');
  const p = doc().createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '2');
  p.setAttribute('stroke-linecap', 'round');
  s.appendChild(p);
  return s;
}

/** Calls a node's own handler (`.style`, `.tint`) as a chain would. */
function call(e: BloomElement, name: string, ...args: unknown[]): void {
  (e.$own?.[name] as ((...a: unknown[]) => void) | undefined)?.(...args);
}

function textButton(label: string, appearance: 'subtle' | 'solid'): BloomElement {
  const span = el('span');
  span.textContent = label;
  const button = Button(span);
  if (appearance === 'subtle') {
    call(button, 'style', 'subtle');
    call(button, 'tint', 'neutral');
  }
  return button;
}

/**
 * `DatePicker($day)`: a trigger that opens one month and a footer (the editable chip, Cancel and Apply). The bound day is set on
 * Apply, as its local midnight.
 */
export function DatePicker(selection: DateBinding): BloomElement {
  const text = el('span', 'bl-date-picker-text');
  const trigger = Button(Icon(RiCalendarLine), text);
  call(trigger, 'style', 'outline');
  call(trigger, 'tint', 'neutral');
  trigger.classList.add('bl-date-picker');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-expanded', 'false');

  let min: Date | null = null;
  let max: Date | null = null;
  let unavailable: ((date: Date) => boolean) | null = null;
  let weekStart = 0;
  let localeOverride: string | null = null;
  let placeholder: string | null = null;
  let labels: DatePickerLabels = {};
  let presented: OpenBinding | null = null;
  let floating: Floating | null = null;

  const locale = () => localeOverride ?? pageLocale();
  const committed = (): Date | null => {
    const value = $v(selection[0]);
    return value instanceof Date && !Number.isNaN(value.getTime()) ? startOfDay(value) : null;
  };
  const paint = () => {
    const day = committed();
    const messages = messagesOf(locale());
    const shown = day
      ? format(day, locale(), { month: 'short', day: 'numeric', year: 'numeric' })
      : (placeholder ?? messages[4]);
    text.textContent = shown;
    trigger.setAttribute('aria-label', `${messages[5]}, ${shown}`);
  };
  bind(selection[0], paint);

  const setOpen = (open: boolean) => {
    if (presented) void presented[1](open);
    else if (open) show();
    else hide();
  };

  const hide = () => {
    floating?.close();
    floating = null;
    trigger.setAttribute('aria-expanded', 'false');
  };

  const show = () => {
    if (floating || trigger.getAttribute('aria-disabled') === 'true') return;
    const messages = messagesOf(locale());
    let pending = committed();
    let month = startOfDay(pending ?? new Date());
    month.setDate(1);

    const panel = el('div', 'bl-floating bl-date-picker-panel');
    glass(panel, true, 'overlay');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', messages[5]);
    const card = el('div', 'bl-date-picker-month');
    const header = el('div', 'bl-date-picker-header');
    const rtl = globalThis.getComputedStyle?.(trigger).direction === 'rtl';
    // Bloom's Buttons (ADR 0015): icon-only, plain, compact, round.
    const nav = (path: string) => {
      const b = m$iconOnly(
        m$shape(m$size(m$style(Button(chevron(path)), 'plain'), 'compact'), 'circle'),
      );
      b.classList.add('bl-date-picker-nav');
      return b as HTMLButtonElement;
    };
    const previous = nav(rtl ? CHEVRON_RIGHT : CHEVRON_LEFT);
    const next = nav(rtl ? CHEVRON_LEFT : CHEVRON_RIGHT);
    previous.setAttribute('aria-label', labels.previousMonth ?? messages[2]);
    next.setAttribute('aria-label', labels.nextMonth ?? messages[3]);
    const title = el('div', 'bl-date-picker-title');
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '2');
    header.append(previous, title, next);
    const grid = el('div', 'bl-date-picker-grid');
    grid.setAttribute('role', 'grid');
    card.append(header, grid);

    const footer = el('div', 'bl-date-picker-footer');
    const chipSlot = el('div', 'bl-date-picker-chip-slot');
    const chip = el('input', 'bl-date-picker-chip') as HTMLInputElement;
    chip.type = 'text';
    chip.inputMode = 'numeric';
    chip.setAttribute('aria-label', messages[5]);
    chip.dir = 'ltr';
    const actions = el('div', 'bl-date-picker-actions');
    const cancel = textButton(labels.cancel ?? messages[0], 'subtle');
    const apply = textButton(labels.apply ?? messages[1], 'solid');
    actions.append(cancel, apply);
    footer.append(chipSlot, actions);
    panel.append(card, footer);

    const weekdays = Array.from({ length: 7 }, (_, column) => {
      // 2023-01-01 was a Sunday.
      const day = new Date(2023, 0, 1 + ((weekStart + column) % 7));
      const long = format(day, locale(), { weekday: 'long' });
      return [format(day, locale(), { weekday: 'short' }).slice(0, 2), long] as const;
    });

    const render = () => {
      title.textContent = format(month, locale(), { month: 'long', year: 'numeric' });
      const lastOfPrevious = new Date(month.getFullYear(), month.getMonth(), 0);
      previous.disabled = !!min && lastOfPrevious < startOfDay(min);
      next.disabled = !!max && addMonths(month, 1) > startOfDay(max);
      const rows: HTMLElement[] = [];
      const head = el('div', 'bl-date-picker-week bl-date-picker-weekdays');
      head.setAttribute('role', 'row');
      for (const [short, long] of weekdays) {
        const cell = el('span', 'bl-date-picker-weekday');
        cell.setAttribute('role', 'columnheader');
        cell.setAttribute('aria-label', long);
        cell.textContent = short;
        head.appendChild(cell);
      }
      rows.push(head);
      for (const week of monthGrid(month, weekStart)) {
        const row = el('div', 'bl-date-picker-week');
        row.setAttribute('role', 'row');
        for (const day of week) {
          if (!day) {
            row.appendChild(el('span', 'bl-date-picker-blank'));
            continue;
          }
          const cell = el('button', 'bl-date-picker-day') as HTMLButtonElement;
          cell.type = 'button';
          cell.setAttribute('role', 'gridcell');
          cell.textContent = String(day.getDate());
          cell.setAttribute(
            'aria-label',
            format(day, locale(), {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            }),
          );
          const chosen = sameDay(day, pending);
          cell.setAttribute('aria-selected', chosen ? 'true' : 'false');
          cell.disabled = disabledDay(day, min, max, unavailable);
          cell.addEventListener('click', () => {
            pending = day;
            render();
          });
          row.appendChild(cell);
        }
        rows.push(row);
      }
      grid.replaceChildren(...rows);
      // The chip drops in once a day is pending (`SummaryPresence`).
      if (pending) {
        if (doc().activeElement !== chip) chip.value = formatChipDate(pending);
        if (!chip.isConnected) {
          chipSlot.appendChild(chip);
          chip.animate?.(
            [
              { opacity: 0, transform: 'translateY(-12px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 250, easing: 'cubic-bezier(0.34, 1.2, 0.64, 1)' },
          );
        }
      } else chip.remove();
      (apply as HTMLButtonElement).disabled = !pending;
      apply.setAttribute('aria-disabled', pending ? 'false' : 'true');
      floating?.place();
    };

    const commitChip = () => {
      const parsed = parseChipDate(chip.value);
      if (parsed) pending = parsed;
      if (pending) chip.value = formatChipDate(pending);
      render();
    };
    chip.addEventListener('blur', commitChip);
    chip.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        commitChip();
      }
    });
    previous.addEventListener('click', () => {
      month = addMonths(month, -1);
      render();
    });
    next.addEventListener('click', () => {
      month = addMonths(month, 1);
      render();
    });
    cancel.addEventListener('click', () => setOpen(false));
    apply.addEventListener('click', () => {
      if (!pending) return;
      void selection[1](startOfDay(pending));
      setOpen(false);
    });

    render();
    floating = openFloating({
      anchor: trigger,
      trigger,
      panel,
      minWidth: 0,
      morph: false,
      dismiss: () => setOpen(false),
    });
    trigger.setAttribute('aria-expanded', 'true');
  };

  trigger.addEventListener('click', () => setOpen(!floating));

  return own(trigger, {
    bounds: (low: Value<Date | null | undefined>, high?: Value<Date | null | undefined>) => {
      bind(low, (v) => {
        min = v instanceof Date ? v : null;
      });
      if (high !== undefined)
        bind(high, (v) => {
          max = v instanceof Date ? v : null;
        });
    },
    unavailable: (fn: (date: Date) => boolean) => {
      unavailable = fn;
    },
    weekStart: (v: Value<number>) =>
      bind(v, (w) => {
        weekStart = Math.min(6, Math.max(0, Math.round(Number(w) || 0)));
      }),
    locale: (v: Value<string | null | undefined>) =>
      bind(v, (tag) => {
        localeOverride = tag || null;
        paint();
      }),
    placeholder: (v: Value<string | null | undefined>) =>
      bind(v, (p) => {
        placeholder = p ?? null;
        paint();
      }),
    labels: (v: Value<DatePickerLabels | null | undefined>) =>
      bind(v, (l) => {
        labels = l ?? {};
      }),
    presented: (binding: OpenBinding) => {
      presented = binding;
      bind(binding[0], (open) => (open ? show() : hide()));
    },
  });
}

// ---- TimeField ------------------------------------------------------------------------------------

/** `TimeField($time)`: a typed hour and minute, its value the 24h `"HH:mm"` (`null` while empty). */
export function TimeField(selection: TimeBinding): BloomElement {
  const input = el('input', 'bl-time-field bl-time-field-md') as HTMLInputElement & BloomElement;
  input.type = 'text';
  input.autocomplete = 'off';
  input.dir = 'ltr';
  let step = 1;
  let min: string | null = null;
  let max: string | null = null;
  let hourFormat = '24h';
  let placeholder: string | null = null;

  const value = (): string | null => {
    const v = $v(selection[0]);
    return typeof v === 'string' && toMinutes(v) != null ? fromMinutes(toMinutes(v)!) : null;
  };
  const shown = () => {
    const v = value();
    return v ? formatTime(v, hourFormat) : '';
  };
  const paint = () => {
    input.placeholder = placeholder ?? (hourFormat === '12h' ? '--:-- --' : '--:--');
    input.inputMode = hourFormat === '12h' ? 'text' : 'numeric';
    if (doc().activeElement !== input) input.value = shown();
  };
  bind(selection[0], paint);

  const write = (next: string | null) => {
    input.value = next ? formatTime(next, hourFormat) : '';
    if (next !== value()) void selection[1](next);
  };
  const commit = () => {
    const draft = input.value;
    if (draft.trim() === '') {
      write(null);
      return;
    }
    const parsed = parseTime(draft, hourFormat);
    const next = parsed ? snapTime(parsed, { step, min, max }) : null;
    if (!next) input.value = shown();
    else write(next);
  };
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Escape') {
      input.value = shown();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const next = stepTime(value(), event.key === 'ArrowUp' ? 1 : -1, { step, min, max });
      if (next) write(next);
    }
  });

  return own(input, {
    bounds: (low: Value<string | null | undefined>, high?: Value<string | null | undefined>) => {
      bind(low, (v) => {
        min = v ?? null;
      });
      if (high !== undefined)
        bind(high, (v) => {
          max = v ?? null;
        });
    },
    step: (v: Value<number>) =>
      bind(v, (s) => {
        step = Math.max(1, Math.round(Number(s) || 1));
      }),
    hourFormat: (v: Value<string>) =>
      bind(v, (f) => {
        hourFormat = f === '12h' ? '12h' : '24h';
        paint();
      }),
    size: (v: Value<string>) =>
      bind(v, (s) => {
        const small = s === 'sm' || s === 'xs';
        input.classList.toggle('bl-time-field-sm', small);
        input.classList.toggle('bl-time-field-md', !small);
      }),
    placeholder: (v: Value<string | null | undefined>) =>
      bind(v, (p) => {
        placeholder = p ?? null;
        paint();
      }),
  });
}
