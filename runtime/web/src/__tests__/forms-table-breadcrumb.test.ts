/** @jest-environment jsdom */
// `Field`, `Label`, `Picker`, `RadioGroup` (`forms.ts`), `Table` (`table.ts`), `Breadcrumb` (`breadcrumb.ts`) and `Fill` (`fill.ts`): what
// each draws and announces, and what a press and the keys write. Layout is the browser's (a grid, flex rows): jsdom has none, so these
// hold the structure, roles and state; the rules are read from their stylesheets.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Breadcrumb, BreadcrumbItem, collapsedAncestorCount } from '../breadcrumb';
import { $each, mount } from '../core';
import { $provide, environmentValues } from '../environment';
import { Fill } from '../fill';
import { Field, Label, Picker, RadioGroup } from '../forms';
import {
  color,
  m$active,
  m$collapses,
  m$description,
  m$disabled,
  m$emptyState,
  m$error,
  m$foreground,
  m$hoverMenu,
  m$link,
  m$minWidth,
  m$multiple,
  m$onPress,
  m$placeholder,
  m$required,
  m$selected,
  m$share,
  m$size,
  m$sort,
  m$style,
  m$width,
} from '../modifiers';
import { $r, $signal } from '../reactive';
import { Item } from '../menu';
import { Option } from '../segmented';
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../table';
import { TextField } from '../text-field';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
/** A radio's press reaches the app once its mark is painted (`choice.ts`). */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));

function inPage(build: () => Node): { app: HTMLElement; dispose: () => void } {
  const app = document.body.appendChild(document.createElement('div'));
  const stop = mount(build as never, app);
  return {
    app,
    dispose: () => {
      stop();
      app.remove();
    },
  };
}

test('a field names its control, describes it and says its error as an alert', async () => {
  const [text, setText] = $signal('');
  const [problem, setProblem] = $signal<string | null>(null);
  const { app, dispose } = inPage(() =>
    m$required(
      m$error(
        m$description(
          Field('Email', TextField([text, setText] as const, 'Email')),
          'For the receipt',
        ),
        $r(() => problem()),
      ),
    ),
  );
  try {
    const field = app.querySelector('.bl-field')!;
    const label = field.querySelector('label.bl-field-label') as HTMLLabelElement;
    const input = field.querySelector('input')!;
    expect(label.textContent).toBe('Email*');
    expect(label.htmlFor).toBe(input.id);
    expect(field.querySelector('.bl-label-required')!.hasAttribute('hidden')).toBe(false);
    expect(input.getAttribute('aria-required')).toBe('true');
    const description = field.querySelector('.bl-field-description')!;
    expect(description.textContent).toBe('For the receipt');
    expect(input.getAttribute('aria-describedby')).toBe(description.id);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    setProblem('Enter an email');
    await flush();
    const alert = field.querySelector('.bl-field-error')!;
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toBe('Enter an email');
    expect(field.querySelector('.bl-field-description')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(alert.id);
  } finally {
    dispose();
  }
});

test('a field of several controls names the group; a label takes its size and required mark', () => {
  const [on, setOn] = $signal('a');
  const field = m$multiple(
    Field('Pay with', RadioGroup([on, setOn] as const, Option('a', 'A'), Option('b', 'B'))),
  );
  expect(field.getAttribute('role')).toBe('group');
  expect(field.getAttribute('aria-labelledby')).toBe(field.querySelector('label')!.id);
  expect(field.querySelector('[role="radiogroup"]')!.hasAttribute('aria-labelledby')).toBe(false);
  const label = m$required(m$size(Label('Notes'), 'xs'));
  expect(label.classList.contains('bl-label-xs')).toBe(true);
  expect(label.querySelector('.bl-label-required')!.hasAttribute('hidden')).toBe(false);
});

test('a picker shows the placeholder, then the chosen option, and writes a choice from its list', async () => {
  const [country, setCountry] = $signal<string | null>(null);
  const { app, dispose } = inPage(() =>
    m$size(
      m$placeholder(
        Picker(
          [country, setCountry] as const,
          Option('es', 'Spain'),
          m$disabled(Option('fr', 'France')),
          Option('pt', 'Portugal'),
        ),
        'Choose a country',
      ),
      'sm',
    ),
  );
  try {
    const trigger = app.querySelector<HTMLButtonElement>('.bl-picker')!;
    const value = trigger.querySelector('.bl-select-value')!;
    expect(trigger.classList.contains('bl-select-sm')).toBe(true);
    expect(value.textContent).toBe('Choose a country');
    expect(value.classList.contains('bl-picker-placeholder')).toBe(true);
    trigger.click();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const options = Array.from(
      document.querySelectorAll<HTMLElement>('.bl-listbox [role="option"]'),
    );
    expect(options.map((o) => o.textContent)).toEqual(['Spain', 'France', 'Portugal']);
    expect(options[1]!.getAttribute('aria-disabled')).toBe('true');
    options[1]!.click();
    expect(country()).toBeNull();
    options[2]!.click();
    await flush();
    expect(country()).toBe('pt');
    expect(value.textContent).toBe('Portugal');
    expect(value.classList.contains('bl-picker-placeholder')).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  } finally {
    dispose();
  }
});

test("a picker takes its options from a `for` over the screen's data, and follows the list", async () => {
  const [status, setStatus] = $signal('paid');
  const [statuses, setStatuses] = $signal([
    { value: 'all', label: 'All statuses' },
    { value: 'paid', label: 'Paid' },
  ]);
  // Under an environment (the compiler's `$provide` for a `.disabled(…)` on the picker), as a data table's filter writes it.
  const { app, dispose } = inPage(() =>
    Picker(
      [status, setStatus] as const,
      ...$provide([[environmentValues.disabled, false]], () => [
        $each(statuses, (option) =>
          Option(
            $r(() => option().value),
            $r(() => option().label),
          ),
        ),
      ]),
    ),
  );
  try {
    const value = app.querySelector('.bl-picker .bl-select-value')!;
    expect(value.textContent).toBe('Paid');
    setStatuses([
      { value: 'all', label: 'All statuses' },
      { value: 'paid', label: 'Settled' },
    ]);
    await flush();
    expect(value.textContent).toBe('Settled');
    app.querySelector<HTMLButtonElement>('.bl-picker')!.click();
    const lists = document.querySelectorAll('.bl-listbox');
    const options = Array.from(
      lists[lists.length - 1]!.querySelectorAll<HTMLElement>('[role="option"]'),
    );
    expect(options.map((o) => o.textContent)).toEqual(['All statuses', 'Settled']);
    options[0]!.click();
    await flush();
    expect(status()).toBe('all');
    expect(value.textContent).toBe('All statuses');
  } finally {
    dispose();
  }
});

test('a radio group checks the chosen option, moves with the arrows and skips a disabled one', async () => {
  const [method, setMethod] = $signal('card');
  const { app, dispose } = inPage(() =>
    m$style(
      RadioGroup(
        [method, setMethod] as const,
        m$description(Option('card', 'Card'), 'Visa, Mastercard'),
        m$disabled(Option('bank', 'Bank')),
        Option('fair', 'FairCoin'),
      ),
      'card',
    ),
  );
  try {
    const group = app.querySelector('[role="radiogroup"]')!;
    const radios = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'));
    expect(group.classList.contains('bl-radio-group-card')).toBe(true);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    expect(radios[0]!.querySelector('.bl-radio-option-description')!.textContent).toBe(
      'Visa, Mastercard',
    );
    expect(radios[1]!.getAttribute('aria-disabled')).toBe('true');
    radios[1]!.click();
    await painted();
    expect(method()).toBe('card');
    radios[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await painted();
    expect(method()).toBe('fair');
    expect(radios[2]!.getAttribute('aria-checked')).toBe('true');
    expect(radios[2]!.tabIndex).toBe(0);
  } finally {
    dispose();
  }
});

test('a table lays its rows on its columns, sorts from a header and shows its empty state', () => {
  const sorted: string[] = [];
  const [direction] = $signal('descending');
  const table = m$minWidth(
    m$size(
      Table(
        TableHeader(
          m$sort(m$width(TableColumn('Amount'), '120'), direction, () => sorted.push('amount')),
          m$share(TableColumn('Description'), 2),
          m$width(TableColumn('Status'), 'fit'),
        ),
        TableBody(
          m$selected(TableRow(TableCell('10.00'), TableCell('Coffee'), TableCell('paid')), true),
        ),
      ),
      'sm',
    ),
    '640',
  );
  expect(table.getAttribute('role')).toBe('table');
  expect(table.classList.contains('bl-table-sm')).toBe(true);
  expect(table.classList.contains('bl-table-scrolls')).toBe(true);
  const grid = table.querySelector<HTMLElement>('.bl-table-grid')!;
  expect(grid.style.getPropertyValue('--bl-table-cols')).toBe('120px minmax(0, 2fr) max-content');
  expect(grid.style.minWidth).toBe('640px');
  const header = table.querySelector('[role="columnheader"]')!;
  expect(header.getAttribute('aria-sort')).toBe('descending');
  header.querySelector<HTMLButtonElement>('.bl-table-sort')!.click();
  expect(sorted).toEqual(['amount']);
  const row = table.querySelector('.bl-table-body > [role="row"]')!;
  expect(row.getAttribute('aria-selected')).toBe('true');
  expect(Array.from(row.querySelectorAll('[role="cell"]')).map((c) => c.textContent)).toEqual([
    '10.00',
    'Coffee',
    'paid',
  ]);
  const empty = m$emptyState(TableBody(), 'No payments');
  expect(empty.querySelector('.bl-table-empty')!.textContent).toBe('No payments');
});

test('a table takes points for its widths, and its inset style widens the first track by the gutter', async () => {
  const table = m$style(
    m$minWidth(
      Table(
        TableHeader(
          m$width(TableColumn('Name'), 130),
          m$minWidth(m$share(TableColumn('Plan'), 2), 170),
        ),
        TableBody(TableRow(TableCell('Ana'), TableCell('Pro'))),
      ),
      770,
    ),
    'inset',
  );
  expect(table.classList.contains('bl-table-inset')).toBe(true);
  await flush();
  const grid = table.querySelector<HTMLElement>('.bl-table-grid')!;
  expect(grid.style.getPropertyValue('--bl-table-cols')).toBe(
    'calc(130px + 12px) minmax(170px, 2fr)',
  );
  expect(grid.style.minWidth).toBe('770px');
  const plain = m$style(
    Table(TableHeader(m$width(TableColumn('Name'), 130)), TableBody()),
    'table',
  );
  expect(plain.classList.contains('bl-table-inset')).toBe(false);
  expect(
    plain.querySelector<HTMLElement>('.bl-table-grid')!.style.getPropertyValue('--bl-table-cols'),
  ).toBe('130px');
  // The inset's rules: the rows' gutter, the cells' hairlines after it, the first column flush, no selection's fill.
  const css = readFileSync(join(__dirname, '../table.css'), 'utf8');
  expect(css).toContain('.bl-table-inset .bl-table-row {\n  padding-left: 12px;');
  expect(css).toContain(
    '.bl-table-inset .bl-table-row > .bl-table-cell:first-child {\n  padding-left: 0;',
  );
  expect(css).toContain(
    '.bl-table-inset .bl-table-row[aria-selected="true"] {\n  background: none;',
  );
  expect(css).not.toMatch(/\.bl-table-inset[^{]*\{[^}]*margin/);
});

test('a breadcrumb is a list in a nav: links, a pressed item and the current page', () => {
  const pressed: string[] = [];
  const trail = Breadcrumb(
    m$link(BreadcrumbItem('Home'), '/'),
    m$onPress(m$link(BreadcrumbItem('Payments'), '/payments'), () => pressed.push('payments')),
    m$active(BreadcrumbItem('pi_1'), true),
  );
  expect(trail.localName).toBe('nav');
  expect(trail.getAttribute('aria-label')).toBe('Breadcrumb');
  const items = Array.from(trail.querySelectorAll('ol > .bl-breadcrumb-item'));
  expect(items.map((i) => i.textContent)).toEqual(['Home', 'Payments', 'pi_1']);
  const [home, payments, current] = items.map(
    (i) => i.querySelector<HTMLElement>('.bl-breadcrumb-label')!,
  );
  expect(home!.localName).toBe('a');
  expect(home!.getAttribute('href')).toBe('/');
  expect(current!.getAttribute('aria-current')).toBe('page');
  expect(current!.localName).toBe('span');
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  payments!.dispatchEvent(click);
  expect(pressed).toEqual(['payments']);
  expect(click.defaultPrevented).toBe(true);
  expect(trail.querySelector('.bl-breadcrumb-overflow')!.hasAttribute('hidden')).toBe(true);
  m$collapses(trail);
  expect(trail.classList.contains('bl-breadcrumb-collapses')).toBe(true);
});

test('a collapsing trail folds its earliest ancestors and keeps the current page readable', () => {
  expect(collapsedAncestorCount([80, 80, 80], 400, 28, 20)).toBe(0);
  expect(collapsedAncestorCount([80, 80, 80, 200], 300, 28, 20)).toBe(2);
  expect(collapsedAncestorCount([80], 10, 28, 20)).toBe(0);
});

test('a breadcrumb item opens its hover menu while the pointer rests on it, and its press closes it', async () => {
  jest.useFakeTimers();
  try {
    const chose: string[] = [];
    const pressed: string[] = [];
    const page = inPage(() =>
      Breadcrumb(
        m$hoverMenu(
          m$onPress(m$link(BreadcrumbItem('Payments'), '/payments'), () =>
            pressed.push('payments'),
          ),
          m$onPress(Item('Payouts'), () => chose.push('payouts')),
          m$onPress(Item('Balances'), () => chose.push('balances')),
        ),
        m$active(BreadcrumbItem('pi_1'), true),
      ),
    );
    const item = page.app.querySelector<HTMLElement>('.bl-breadcrumb-item')!;
    const label = item.querySelector<HTMLElement>('.bl-breadcrumb-label')!;
    expect(label.getAttribute('aria-haspopup')).toBe('menu');
    expect(label.getAttribute('aria-expanded')).toBe('false');
    const menu = () => document.querySelector<HTMLElement>('.bl-menu[role="menu"]');
    // A touch "hover" is the start of a tap: nothing opens.
    item.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'touch' }));
    jest.advanceTimersByTime(500);
    expect(menu()).toBeNull();
    // The pointer resting on it opens it after the wait, not before.
    item.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'mouse' }));
    jest.advanceTimersByTime(300);
    expect(menu()).toBeNull();
    jest.advanceTimersByTime(150);
    expect(menu()).not.toBeNull();
    expect(label.getAttribute('aria-expanded')).toBe('true');
    expect(menu()!.style.width).toBe('240px');
    // Leaving the item for the menu keeps it; leaving both closes it after the close wait.
    item.dispatchEvent(Object.assign(new Event('pointerleave'), { pointerType: 'mouse' }));
    menu()!.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'mouse' }));
    jest.advanceTimersByTime(200);
    expect(label.getAttribute('aria-expanded')).toBe('true');
    // A row is chosen as in any menu, and the menu closes.
    menu()!.querySelectorAll<HTMLElement>('.bl-menu-item')[1]!.click();
    expect(chose).toEqual(['balances']);
    expect(label.getAttribute('aria-expanded')).toBe('false');
    // Open again: a press of the item does what it does and closes the menu.
    item.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'mouse' }));
    jest.advanceTimersByTime(450);
    expect(label.getAttribute('aria-expanded')).toBe('true');
    item.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(pressed).toEqual(['payments']);
    expect(label.getAttribute('aria-expanded')).toBe('false');
    page.dispose();
  } finally {
    jest.useRealTimers();
  }
});

test("a fill holds its children in one cell, and its rules are the page stylesheet's", () => {
  const fill = Fill(document.createElement('span'), document.createElement('i'));
  expect(fill.className).toBe('bl-fill');
  expect(fill.children).toHaveLength(2);
  const paint = readFileSync(join(__dirname, '..', 'paint.ts'), 'utf8');
  expect(paint).toContain('.bl-fill>*{grid-area:1/1');
  for (const sheet of ['forms.css', 'table.css', 'breadcrumb.css'])
    expect(paint).toContain(`'${sheet}'`);
});

test("a radio option's foreground is its label's ink", () => {
  const [on, setOn] = $signal('a');
  const group = RadioGroup(
    [on, setOn] as const,
    m$foreground(Option('a', 'A'), 'destructive'),
    Option('b', 'B'),
  );
  const [a, b] = group.querySelectorAll<HTMLElement>('.bl-radio-option-label');
  const probe = document.createElement('span');
  probe.style.color = color('destructive')!;
  expect(a!.style.color).toBe(probe.style.color);
  expect(b!.style.color).toBe('');
});
