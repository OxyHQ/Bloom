/** @jest-environment jsdom */
// `ActivityHeatmap` on the DOM (`activity-heatmap.ts`): the grid of weeks Bloom's React heatmap draws, in UTC, ending on `endDate`, a day a cell coloured by
// the thresholds its count meets.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import {
  ActivityHeatmap,
  m$cellSize,
  m$colorScale,
  m$days,
  m$endDate,
  m$labels,
  m$levels,
  m$onPressDay,
  m$spacing,
  m$weekStart,
} from '../index';

const flush = async () => {
  await Promise.resolve();
};
const columns = (h: HTMLElement) => h.querySelectorAll('.bl-heatmap-column');
const cells = (h: HTMLElement) => Array.from(h.querySelectorAll<HTMLElement>('.bl-heatmap-cell'));

afterEach(() => {
  document.body.innerHTML = '';
});

test("119 days ending on a Sunday is 17 weeks, and on a Wednesday 18 columns: the card's 249px graph", async () => {
  // 2026-12-06 is a Sunday: 119 days back starts on a Monday (2026-08-10), the grid on the Sunday before it.
  const heat = m$spacing(
    m$cellSize(m$endDate(m$days(ActivityHeatmap([]), 119), '2026-12-06'), '11'),
    '3',
  );
  document.body.append(heat);
  await flush();
  expect(columns(heat)).toHaveLength(18);
  // 18 columns of 11px and 17 gaps of 3: 249px, inside the card's 256.
  expect(heat.style.width).toBe('249px');
  expect(cells(heat)).toHaveLength(18 * 7);
});

test('a day with a count takes the step of the thresholds it meets; none takes the empty fill', async () => {
  const heat = m$endDate(
    ActivityHeatmap([
      { date: '2026-12-06', count: 1 },
      { date: '2026-12-05', count: 3 },
      { date: '2026-12-04', count: 6 },
      { date: '2026-12-03', count: 10 },
      { date: '2026-12-02', count: 0 },
    ]),
    '2026-12-06',
  );
  document.body.append(heat);
  await flush();
  const paint = (key: string) => {
    const all = cells(heat);
    // Cells run down each column, a week at a time, from the first Sunday: find the day by its place.
    const end = Date.UTC(2026, 11, 6);
    const day = Date.UTC(
      Number(key.slice(0, 4)),
      Number(key.slice(5, 7)) - 1,
      Number(key.slice(8)),
    );
    const start = end - 363 * 86_400_000;
    const back = new Date(start).getUTCDay();
    const index = Math.round((day - (start - back * 86_400_000)) / 86_400_000);
    return all[index]!.style.backgroundColor;
  };
  expect(paint('2026-12-06')).toContain('32%');
  expect(paint('2026-12-05')).toContain('52%');
  expect(paint('2026-12-04')).toContain('75%');
  expect(paint('2026-12-03')).toContain('100%');
  expect(paint('2026-12-02')).toBe('var(--muted)');
});

test('the grid ends on the latest day of its data when it is given no end, and never reads the clock', async () => {
  const heat = m$days(ActivityHeatmap([{ date: '2020-02-29', count: 4 }]), 7);
  document.body.append(heat);
  await flush();
  // The days after the end are blank cells: no fill.
  const filled = cells(heat).filter((c) => c.style.backgroundColor !== '');
  expect(filled.length).toBeLessThanOrEqual(7);
  expect(filled.some((c) => c.style.backgroundColor.includes('52%'))).toBe(true);
});

test("Monday first moves the grid's first column", async () => {
  const sunday = ActivityHeatmap([]);
  m$endDate(m$days(sunday, 10), '2026-12-06');
  const monday = m$weekStart(m$endDate(m$days(ActivityHeatmap([]), 10), '2026-12-06'), 1);
  document.body.append(sunday, monday);
  await flush();
  // Ten days ending on Sunday the 6th start on Friday the 27th: a Sunday-first grid begins on the 22nd (three weeks), a Monday-first one on the 23rd (two).
  expect(columns(sunday).length).toBe(3);
  expect(columns(monday).length).toBe(2);
  // Every day of the grid up to the end is a cell with a fill, those before the first of the ten included.
  expect(cells(sunday).filter((c) => c.style.backgroundColor !== '')).toHaveLength(15);
  expect(cells(monday).filter((c) => c.style.backgroundColor !== '')).toHaveLength(14);
});

test("a month's name labels the first column of the month, and words of the app's own replace them", async () => {
  const heat = m$labels(m$endDate(m$days(ActivityHeatmap([]), 60), '2026-12-06'), {
    months: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
    weekdays: ['D', 'L', 'M', 'X', 'J', 'V', 'S'],
  });
  document.body.append(heat);
  await flush();
  const names = Array.from(heat.querySelectorAll('.bl-heatmap-month')).map((m) => m.textContent);
  expect(names).toEqual(expect.arrayContaining(['Nov', 'Dic']));
  expect(
    Array.from(heat.querySelectorAll('.bl-heatmap-weekday')).map((m) => m.textContent),
  ).toEqual(['D', 'L', 'M', 'X', 'J', 'V', 'S']);
  // A weekday column puts the grid 26 + 3 to the right.
  expect(heat.querySelector<HTMLElement>('.bl-heatmap-months')?.style.marginLeft).toBe('29px');
});

test('levels and colours of its own, and a press on a populated day', async () => {
  const pressed = jest.fn();
  const heat = m$onPressDay(
    m$colorScale(
      m$levels(m$endDate(ActivityHeatmap([{ date: '2026-12-06', count: 2 }]), '2026-12-06'), [2]),
      ['#111', '#222'],
    ),
    pressed,
  );
  document.body.append(heat);
  await flush();
  const hit = cells(heat).find(
    (c) => c.style.backgroundColor === 'rgb(34, 34, 34)',
  ) as HTMLButtonElement;
  expect(hit.tagName).toBe('BUTTON');
  expect(hit.getAttribute('aria-label')).toBe('2026-12-06: 2');
  hit.click();
  expect(pressed).toHaveBeenCalledWith({ date: '2026-12-06', count: 2 });
});
