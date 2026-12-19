/** @jest-environment jsdom */
// A destructive grouped row (Sign out, Cancel the plan): its title in the error colour, as Android's `GroupedSectionItem(destructive =
// true)` draws it. Before, the DOM took `.destructive()` and drew nothing (`does nothing on this node`), so the row read as any other.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GroupedSectionItem, m$destructive } from '../index';

test('a destructive row is marked, and an off one is not', () => {
  const row = m$destructive(GroupedSectionItem('Sign out'));
  expect(row.classList.contains('bl-item-destructive')).toBe(true);
  expect(
    m$destructive(GroupedSectionItem('Sign out'), false).classList.contains('bl-item-destructive'),
  ).toBe(false);
  expect(GroupedSectionItem('Email').classList.contains('bl-item-destructive')).toBe(false);
});

test('the runtime draws it: the title in the error colour, the description as it was', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  m$destructive(GroupedSectionItem('Leave'));
  expect(
    warn.mock.calls
      .map((c) => String(c[0]))
      .filter((m) => m.includes('.destructive() does nothing')),
  ).toEqual([]);
  warn.mockRestore();
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8');
  expect(css).toMatch(
    /\.bl-item-destructive > \.bl-item-text > \.bl-item-title \{\s*color: var\(--error\);\s*\}/,
  );
});
