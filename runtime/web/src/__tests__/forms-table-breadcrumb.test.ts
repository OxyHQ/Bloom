/** @jest-environment jsdom */
// `Field`, `Label`, `Picker`, `RadioGroup` (`forms.ts`), `Table` (`table.ts`), `Breadcrumb` (`breadcrumb.ts`) and `Fill` (`fill.ts`): what
// each draws and announces, and what a press and the keys write. Layout is the browser's (a grid, flex rows): jsdom has none, so these
// hold the structure, roles and state; the rules are read from their stylesheets.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Breadcrumb, BreadcrumbItem, collapsedAncestorCount } from '../breadcrumb';
import { mount } from '../core';
import { Fill } from '../fill';
import { Field, Label, Picker, RadioGroup } from '../forms';
import {
  m$active,
  m$collapses,
  m$description,
  m$disabled,
  m$emptyState,
  m$error,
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

test("a fill holds its children in one cell, and its rules are the page stylesheet's", () => {
  const fill = Fill(document.createElement('span'), document.createElement('i'));
  expect(fill.className).toBe('bl-fill');
  expect(fill.children).toHaveLength(2);
  const paint = readFileSync(join(__dirname, '..', 'paint.ts'), 'utf8');
  expect(paint).toContain('.bl-fill>*{grid-area:1/1');
  for (const sheet of ['forms.css', 'table.css', 'breadcrumb.css'])
    expect(paint).toContain(`'${sheet}'`);
});
