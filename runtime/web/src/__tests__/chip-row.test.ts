/** @jest-environment jsdom */
// `ChipRow { … }` on the DOM: its chips in a row that scrolls sideways (a group by default), the gap, the room for a chip's focus ring
// and the room at its ends as written; its ends fade by the row's own mask, moved by its scroll.

import { ChipRow } from '../app-nodes';
import { mount } from '../core';
import { Chip } from '../display';
import { m$contentInset, m$label, m$ringInset, m$spacing } from '../modifiers';
import { Text } from '../nodes';
import { STYLESHEET } from '../styles.generated';

test('the chips in a group row, its gaps and insets as written', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const stop = mount(
    (() =>
      m$label(
        m$ringInset(
          m$contentInset(m$spacing(ChipRow(Chip(Text('Open')), Chip(Text('Closed'))), 'md'), 'lg'),
          'none',
        ),
        'State',
      )) as never,
    host,
  );
  const row = host.querySelector<HTMLElement>('.bl-chip-row');
  expect(row?.getAttribute('role')).toBe('group');
  // As wide as its column offers, whatever the column's alignment.
  expect(row?.classList.contains('bl-wide')).toBe(true);
  expect(row?.getAttribute('aria-label')).toBe('State');
  expect(row?.querySelectorAll('.bl-chip').length).toBe(2);
  expect(row?.style.getPropertyValue('--bl-chip-row-gap')).toBe('12px');
  expect(row?.style.getPropertyValue('--bl-chip-row-inset')).toBe('16px');
  expect(row?.style.getPropertyValue('--bl-chip-row-ring')).toBe('0px');
  stop();
  host.remove();
});

test('the stylesheet scrolls it sideways and fades its ends by a scroll-driven mask', () => {
  const rule = STYLESHEET.match(/\.bl-chip-row\{[^}]*\}/)?.[0] ?? '';
  expect(rule).toContain('overflow-x:auto');
  expect(rule).toContain('gap:var(--bl-chip-row-gap, 8px)');
  expect(rule).toContain('padding-block:var(--bl-chip-row-ring, 4px)');
  expect(rule).toContain('mask-image:var(--bl-chip-row-mask)');
  expect(rule).toContain('animation-timeline:scroll(self inline)');
  expect(STYLESHEET).toContain('@keyframes bl-chip-row-fade');
});
