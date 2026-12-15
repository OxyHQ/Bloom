/** @jest-environment jsdom */
// `GroupedSectionCollapse(open) { rows }` on the DOM (the kit's `GroupedSectionCollapse`): rows of a grouped section shown while `open`, revealed
// and hidden in place over the kit's row reveal (320 ms), and set apart as the section's other rows are. Shut, the collapse is no row: it draws
// no separator of its own, and the row after it is set apart from the row before it. The separators are read from the stylesheet's cascade.
import { type Sheet, parseSheet, resolve } from './cascade';
import { GroupedSectionCollapse } from '../collapsible';
import { mount } from '../core';
import { Group, GroupedSection, GroupedSectionItem, Text, m$footerAction, m$style } from '../index';
import { $r, $signal } from '../reactive';
import { STYLESHEET } from '../styles.generated';

let sheet: Sheet;
let stop: (() => void) | undefined;
let host: HTMLElement;

beforeAll(() => {
  sheet = parseSheet(STYLESHEET);
});

afterEach(() => {
  stop?.();
  stop = undefined;
  host?.remove();
  jest.useRealTimers();
});

function draw(build: () => unknown): HTMLElement {
  host = document.body.appendChild(document.createElement('div'));
  stop = mount(build as never, host);
  return host.querySelector('.bl-grouped') as HTMLElement;
}

/** The separator above `el`: its top border, or none. */
const separated = (el: Element | null | undefined): boolean => {
  const border = resolve(sheet, el as Element, 'border-top');
  return border !== undefined && border !== '' && border !== 'none';
};

test('its rows are the section’s: the first is set apart from the row above, the others from each other; the collapse draws none', () => {
  const group = draw(() =>
    GroupedSection(
      GroupedSectionItem('Sign in'),
      GroupedSectionCollapse(true, Text('Type'), Text('Severity')),
      GroupedSectionItem('Sign out'),
    ),
  );
  const collapse = group.querySelector('.bl-grouped-collapse') as HTMLElement;
  expect(collapse.classList.contains('bl-collapsible')).toBe(true);
  const body = collapse.querySelector('.bl-collapsible-body') as HTMLElement;
  const [first, second] = Array.from(body.children);
  expect(separated(collapse)).toBe(false);
  expect(separated(first)).toBe(true);
  expect(separated(second)).toBe(true);
  expect(separated(group.lastElementChild)).toBe(true);
  expect(separated(group.firstElementChild)).toBe(false);
});

test('in a Group (a row and its details, as a list draws them), the collapse’s first row is set apart from the Group’s row', () => {
  const group = draw(() =>
    GroupedSection(
      Group(GroupedSectionItem('Sign in'), GroupedSectionCollapse(true, Text('Details'))),
      Group(GroupedSectionItem('Sign out'), GroupedSectionCollapse(false, Text('More'))),
    ),
  );
  const [firstGroup, secondGroup] = Array.from(group.children);
  const details = firstGroup?.querySelector('.bl-collapsible-body > *');
  expect(separated(firstGroup?.firstElementChild)).toBe(false);
  expect(separated(details)).toBe(true);
  expect(separated(secondGroup?.firstElementChild)).toBe(true);
  expect(separated(secondGroup?.querySelector('.bl-grouped-collapse'))).toBe(false);
});

test('shut it is inert and hidden; opened it plays the kit’s 320 ms reveal, then rests', async () => {
  jest.useFakeTimers();
  const [open, setOpen] = $signal(false);
  const group = draw(() =>
    GroupedSection(
      GroupedSectionItem('Sign in'),
      GroupedSectionCollapse(
        $r(() => open()),
        Text('Details'),
      ),
    ),
  );
  const collapse = group.querySelector('.bl-grouped-collapse') as HTMLElement;
  expect(collapse.hasAttribute('inert')).toBe(true);
  expect(collapse.getAttribute('aria-hidden')).toBe('true');
  expect(resolve(sheet, collapse, '--bl-collapsible-duration')).toBe('320ms');
  setOpen(true);
  await Promise.resolve();
  jest.advanceTimersByTime(300);
  expect(collapse.hasAttribute('data-open')).toBe(true);
  expect(collapse.hasAttribute('data-settled')).toBe(false);
  jest.advanceTimersByTime(20);
  expect(collapse.hasAttribute('data-settled')).toBe(true);
});

test('.footerAction is the card’s last row, set apart as a row is: the one Button, plain and neutral, running its action', () => {
  const open = jest.fn();
  const group = draw(() =>
    m$footerAction(
      GroupedSection(GroupedSectionItem('Coffee'), GroupedSectionItem('Rent')),
      'See all',
      open,
    ),
  );
  const last = group.lastElementChild as HTMLButtonElement;
  expect(last.classList.contains('bl-section-footer-action')).toBe(true);
  expect(last.textContent).toBe('See all');
  expect([...last.classList]).toEqual(
    expect.arrayContaining(['bl-button-plain', 'bl-tone-neutral']),
  );
  expect(separated(last)).toBe(true);
  last.click();
  expect(open).toHaveBeenCalledTimes(1);
});

test('explicit materials follow the palette without replacing the default nested fill', async () => {
  const [style, setStyle] = $signal('plain');
  const group = draw(() => m$style(GroupedSection(Text('One')), style));
  expect(group.dataset.blSectionStyle).toBe('plain');
  expect(resolve(sheet, group, '--bl-fill')).toBe('var(--card)');
  setStyle('filled');
  await Promise.resolve();
  expect(resolve(sheet, group, '--bl-fill')).toBe('var(--surface)');
  setStyle('');
  await Promise.resolve();
  expect(resolve(sheet, group, '--bl-fill')).toBe('var(--bl-surface)');
});
