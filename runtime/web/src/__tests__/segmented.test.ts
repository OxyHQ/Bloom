/** @jest-environment jsdom */
// `Segmented($value, Option(…)…)`: the kit's `SegmentedControl`. Its options are radio segments, the chosen one checked and alone in the
// tab order; a press and the arrow keys write the binding; `.tabs()` announces tabs; `.style(.plain)` drops the track.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount } from '../core';
import { m$iconOnly, m$leadingView, m$size, m$style, m$tabs } from '../modifiers';
import { $r, $signal } from '../reactive';
import { Option, Segmented } from '../segmented';

const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));

test('a segmented control checks the chosen option and writes a press and the arrow keys', async () => {
  const [annual, setAnnual] = $signal(false);
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () => Segmented([annual, setAnnual] as const, Option(false, 'Monthly'), Option(true, 'Annual')),
    app,
  );
  try {
    const root = app.querySelector('.bl-segmented')!;
    const [monthly, yearly] = root.querySelectorAll<HTMLButtonElement>('.bl-segment');
    expect(root.getAttribute('role')).toBe('radiogroup');
    expect(root.classList.contains('bl-segmented-md')).toBe(true);
    expect([monthly!.textContent, yearly!.textContent]).toEqual(['Monthly', 'Annual']);
    expect(monthly!.getAttribute('aria-checked')).toBe('true');
    expect([monthly!.tabIndex, yearly!.tabIndex]).toEqual([0, -1]);
    yearly!.click();
    await flush();
    // The press is checked before the app has it.
    expect(yearly!.getAttribute('aria-checked')).toBe('true');
    expect(annual()).toBe(false);
    await painted();
    expect(annual()).toBe(true);
    expect(yearly!.getAttribute('aria-checked')).toBe('true');
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await painted();
    expect(annual()).toBe(false);
  } finally {
    dispose();
    app.remove();
  }
});

test('tabs, a size and the plain style', () => {
  const [value, setValue] = $signal('a');
  const root = m$style(
    m$size(m$tabs(Segmented([value, setValue] as const, Option('a', 'A'), Option('b', 'B'))), 'sm'),
    'plain',
  );
  expect(root.getAttribute('role')).toBe('tablist');
  expect(root.querySelector('.bl-segment')!.getAttribute('aria-selected')).toBe('true');
  expect(root.classList.contains('bl-segmented-sm')).toBe(true);
  expect(root.classList.contains('bl-segmented-plain')).toBe(true);
});

test('the rungs are the kit GEOMETRY: 28 tall with 10 at the sides by default, 4 of track padding and 2 between', () => {
  expect(css).toMatch(
    /\.bl-segmented \{[^}]*--bl-seg-h: 28px; --bl-seg-pad: 10px;[^}]*gap: 2px; padding: 4px; border-radius: 9999px; background: var\(--muted\);/,
  );
  expect(css).toContain(
    '.bl-segmented-sm { --bl-seg-h: 24px; --bl-seg-pad: 8px; --bl-seg-font: 13px; --bl-seg-lh: 18px; }',
  );
});

test('an option draws its leading view before its label, and alone with .iconOnly(), the label then its name', () => {
  const [mode, setMode] = $signal('all');
  const app = document.body.appendChild(document.createElement('div'));
  const glyph = (name: string) => {
    const g = document.createElement('span');
    g.className = `glyph-${name}`;
    return g;
  };
  const dispose = mount(
    () =>
      Segmented(
        [mode, setMode] as const,
        m$iconOnly(m$leadingView(Option('all', 'All'), glyph('folder'))),
        m$leadingView(Option('photos', 'Photos'), glyph('image')),
      ),
    app,
  );
  try {
    const [all, photos] = app.querySelectorAll<HTMLButtonElement>('.bl-segment');
    expect(all!.querySelector('.bl-segment-leading .glyph-folder')).not.toBeNull();
    expect(all!.querySelector<HTMLElement>('.bl-segment-label')!.hidden).toBe(true);
    expect(all!.getAttribute('aria-label')).toBe('All');
    expect(photos!.querySelector('.bl-segment-leading .glyph-image')).not.toBeNull();
    expect(photos!.querySelector<HTMLElement>('.bl-segment-label')!.hidden).toBe(false);
    expect(photos!.textContent).toBe('Photos');
    expect(photos!.hasAttribute('aria-label')).toBe(false);
  } finally {
    dispose();
    app.remove();
  }
});

test('an option a function builds (a getter) is one of the segments', () => {
  const [mode, setMode] = $signal('all');
  const app = document.body.appendChild(document.createElement('div'));
  const option = (value: string, label: string) => Option(value, label);
  const dispose = mount(
    () =>
      Segmented(
        [mode, setMode] as const,
        $r(() => option('all', 'All')),
        $r(() => option('photos', 'Photos')),
      ),
    app,
  );
  try {
    const segments = app.querySelectorAll<HTMLButtonElement>('.bl-segment');
    expect([...segments].map((segment) => segment.textContent)).toEqual(['All', 'Photos']);
  } finally {
    dispose();
    app.remove();
  }
});
