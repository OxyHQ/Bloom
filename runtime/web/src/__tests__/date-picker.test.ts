/** @jest-environment jsdom */
// `DatePicker` and `TimeField` on the DOM: the trigger and its month in Bloom's anchored panel (the day pending until Apply), and the
// typed time of day (its own draft, committed on blur or Enter, the arrows by `.step`, clamped to `.bounds`).

import {
  $signal,
  DatePicker,
  m$bounds,
  m$disabled,
  m$hourFormat,
  m$labels,
  m$locale,
  m$placeholder,
  m$presented,
  m$step,
  m$unavailable,
  mount,
  TimeField,
} from '../index';
import {
  addMonths,
  formatChipDate,
  monthGrid,
  parseChipDate,
  parseTime,
  snapTime,
  stepTime,
} from '../date-picker';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.firstElementChild as HTMLElement;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
  for (const panel of document.querySelectorAll('.bl-date-picker-panel')) panel.remove();
});

// The open panel: one closing keeps its exit for a moment.
const panel = () =>
  document.querySelector('.bl-date-picker-panel:not(.bl-floating-out)') as HTMLElement | null;
const day = (n: number) =>
  [...(panel()?.querySelectorAll<HTMLButtonElement>('.bl-date-picker-day') ?? [])].find(
    (b) => b.textContent === String(n),
  )!;
const button = (label: string) =>
  [...(panel()?.querySelectorAll<HTMLButtonElement>('.bl-button') ?? [])].find(
    (b) => b.textContent === label,
  )!;

describe('the calendar maths', () => {
  it('lays a month out in weeks from the chosen first weekday', () => {
    // September 2026 starts on a Tuesday.
    const sunday = monthGrid(new Date(2026, 8, 1), 0);
    expect(sunday[0]!.map((d) => d?.getDate() ?? null)).toEqual([null, null, 1, 2, 3, 4, 5]);
    expect(sunday.length).toBe(5);
    const monday = monthGrid(new Date(2026, 8, 1), 1);
    expect(monday[0]!.map((d) => d?.getDate() ?? null)).toEqual([null, 1, 2, 3, 4, 5, 6]);
  });

  it('moves by months with the day clamped, and reads its chip back', () => {
    expect(addMonths(new Date(2026, 0, 31), 1).getDate()).toBe(28);
    expect(formatChipDate(new Date(2026, 8, 6))).toBe('06/09/2026');
    expect(parseChipDate('6/9/2026')?.getMonth()).toBe(8);
    expect(parseChipDate('30/02/2026')).toBeNull();
    expect(parseChipDate('tomorrow')).toBeNull();
  });

  it('reads what somebody types as a time, snaps it to the step and steps within the bounds', () => {
    expect(parseTime('9')).toBe('09:00');
    expect(parseTime('930')).toBe('09:30');
    expect(parseTime('9.30')).toBe('09:30');
    expect(parseTime('9pm')).toBe('21:00');
    expect(parseTime('12:15 a.m.')).toBe('00:15');
    expect(parseTime('25:00')).toBeNull();
    expect(snapTime('09:08', { step: 15 })).toBe('09:15');
    expect(snapTime('07:00', { min: '09:00' })).toBe('09:00');
    expect(stepTime('23:50', 1, { step: 15 })).toBe('23:59');
    expect(stepTime(null, 1, { step: 30, min: '09:10' })).toBe('09:30');
  });
});

describe('DatePicker', () => {
  it('is a trigger with the placeholder, which opens the month and sets the day only on Apply', async () => {
    const [value, setValue] = $signal<Date | null>(null);
    const trigger = draw(() => m$locale(DatePicker([value, setValue]), 'en-US'));
    expect(trigger.classList.contains('bl-date-picker')).toBe(true);
    expect(trigger.textContent).toBe('Select date');
    expect(trigger.getAttribute('aria-label')).toBe('Date, Select date');
    trigger.click();
    expect(panel()).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(button('Apply').disabled).toBe(true);
    const title = panel()!.querySelector('.bl-date-picker-title')!.textContent!;
    const shown = new Date();
    expect(title).toBe(shown.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
    day(12).click();
    expect(day(12).getAttribute('aria-selected')).toBe('true');
    expect(value()).toBeNull();
    const chip = panel()!.querySelector('.bl-date-picker-chip') as HTMLInputElement;
    expect(chip.value).toBe(formatChipDate(new Date(shown.getFullYear(), shown.getMonth(), 12)));
    button('Apply').click();
    await settle();
    expect(value()?.getDate()).toBe(12);
    expect(value()?.getHours()).toBe(0);
    expect(trigger.textContent).toBe(
      new Date(shown.getFullYear(), shown.getMonth(), 12).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    );
  });

  it('drops the pending day on Cancel and starts the next open from the bound one', () => {
    const [value, setValue] = $signal<Date | null>(new Date(2026, 8, 16, 15, 30));
    const trigger = draw(() => m$locale(DatePicker([value, setValue]), 'en-US'));
    expect(trigger.textContent).toBe('Sep 16, 2026');
    trigger.click();
    expect(panel()!.querySelector('.bl-date-picker-title')!.textContent).toBe('September 2026');
    expect(day(16).getAttribute('aria-selected')).toBe('true');
    day(20).click();
    button('Cancel').click();
    expect(value()?.getDate()).toBe(16);
    trigger.click();
    expect(day(16).getAttribute('aria-selected')).toBe('true');
  });

  it('refuses the days outside its bounds or unavailable, and the month beyond them', () => {
    const [value, setValue] = $signal<Date | null>(new Date(2026, 8, 16));
    const trigger = draw(() =>
      m$unavailable(
        m$bounds(DatePicker([value, setValue]), new Date(2026, 8, 10), new Date(2026, 8, 25)),
        (date: Date) => date.getDate() === 18,
      ),
    );
    trigger.click();
    expect(day(9).disabled).toBe(true);
    expect(day(10).disabled).toBe(false);
    expect(day(18).disabled).toBe(true);
    expect(day(26).disabled).toBe(true);
    const [previous, next] = panel()!.querySelectorAll<HTMLButtonElement>('.bl-date-picker-nav');
    expect(previous!.disabled).toBe(true);
    expect(next!.disabled).toBe(true);
  });

  it('moves between months, types a day in its chip and speaks its labels and placeholder', async () => {
    const [value, setValue] = $signal<Date | null>(new Date(2026, 8, 16));
    const trigger = draw(() =>
      m$placeholder(
        m$labels(m$locale(DatePicker([value, setValue]), 'en-US'), {
          cancel: 'Back',
          apply: 'Use',
          nextMonth: 'Later',
        }),
        'When',
      ),
    );
    trigger.click();
    const next = panel()!.querySelectorAll<HTMLButtonElement>('.bl-date-picker-nav')[1]!;
    expect(next.getAttribute('aria-label')).toBe('Later');
    next.click();
    expect(panel()!.querySelector('.bl-date-picker-title')!.textContent).toBe('October 2026');
    const chip = panel()!.querySelector('.bl-date-picker-chip') as HTMLInputElement;
    chip.value = '03/11/2026';
    chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    button('Use').click();
    expect(value()?.getMonth()).toBe(10);
    expect(value()?.getDate()).toBe(3);
    setValue(null);
    await settle();
    expect(trigger.textContent).toBe('When');
  });

  it('opens and closes with its presented binding, and not at all while disabled', async () => {
    const [value, setValue] = $signal<Date | null>(null);
    const [open, setOpen] = $signal(false);
    const [off, setOff] = $signal(false);
    const trigger = draw(() =>
      m$disabled(m$presented(DatePicker([value, setValue]), [open, setOpen]), off),
    );
    setOpen(true);
    await settle();
    expect(panel()).not.toBeNull();
    button('Cancel').click();
    await settle();
    expect(open()).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    setOff(true);
    await settle();
    trigger.click();
    expect(open()).toBe(false);
  });
});

describe('TimeField', () => {
  it('commits what is typed on blur as "HH:mm", snapped to its step', async () => {
    const [value, setValue] = $signal<string | null>(null);
    const input = draw(() => m$step(TimeField([value, setValue]), 15)) as HTMLInputElement;
    expect(input.classList.contains('bl-time-field')).toBe(true);
    expect(input.placeholder).toBe('--:--');
    input.focus();
    input.value = '9.08';
    input.blur();
    expect(value()).toBe('09:15');
    expect(input.value).toBe('09:15');
    input.focus();
    input.value = 'later';
    input.blur();
    expect(value()).toBe('09:15');
    expect(input.value).toBe('09:15');
    input.focus();
    input.value = '';
    input.blur();
    expect(value()).toBeNull();
  });

  it('moves by its step with the arrows, clamped to its bounds, and draws a 12-hour time', async () => {
    const [value, setValue] = $signal<string | null>('17:30');
    const input = draw(() =>
      m$hourFormat(m$bounds(m$step(TimeField([value, setValue]), 30), '09:00', '18:00'), '12h'),
    ) as HTMLInputElement;
    expect(input.value).toBe('5:30 PM');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    expect(value()).toBe('18:00');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    expect(value()).toBe('18:00');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    expect(value()).toBe('17:30');
    input.focus();
    input.value = '7am';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(value()).toBe('09:00');
    input.value = 'x';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(input.value).toBe('9:00 AM');
  });
});
