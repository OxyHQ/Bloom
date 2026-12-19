/** @jest-environment jsdom */
// `Segmented($value, Option(…)…)`: the kit's `SegmentedControl`. Its options are radio segments, the chosen one checked and alone in the
// tab order; a press and the arrow keys write the binding; `.tabs()` announces tabs; `.style(.plain)` drops the island. It is a ButtonGroup
// of Buttons (ADR 0015).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount } from '../core';
import {
  color,
  m$foreground,
  m$iconOnly,
  m$leadingView,
  m$size,
  m$style,
  m$tabs,
} from '../modifiers';
import { $r, $signal } from '../reactive';
import { Option, Segmented } from '../segmented';

const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
/** What jsdom keeps of a colour once set on a style (it normalises it). */
const paintedAs = (c: string): string => {
  const probe = document.createElement('span');
  probe.style.color = c;
  return probe.style.color;
};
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
    // A ButtonGroup of Buttons, regular by default; the chosen one is the Button's `.selected`.
    expect(root.classList.contains('bl-button-group')).toBe(true);
    expect(root.classList.contains('bl-group-regular')).toBe(true);
    expect(monthly!.classList.contains('bl-button')).toBe(true);
    expect(monthly!.classList.contains('bl-pressed')).toBe(true);
    expect(yearly!.classList.contains('bl-pressed')).toBe(false);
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
  expect(root.classList.contains('bl-group-compact')).toBe(true);
  // Plain: no island.
  expect(root.classList.contains('bl-glass')).toBe(false);
});

test('it draws nothing of its own: the chosen segment stands on the island’s selected pill, the ButtonGroup’s rule', () => {
  expect(css).not.toContain('bl-segmented-thumb');
  expect(css).not.toContain('--bl-seg-h');
  expect(css).toMatch(
    /:root \.bl-button-group:not\(\.bl-group-separated\) > \.bl-button\.bl-pressed::after \{[^}]*background: var\(--wash\);/,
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

test("an option's foreground is its segment's ink", async () => {
  const [value, setValue] = $signal('a');
  const [ink, setInk] = $signal<string | null>('destructive');
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () =>
      Segmented(
        [value, setValue] as const,
        m$foreground(Option('a', 'A'), ink as () => string),
        Option('b', 'B'),
      ),
    app,
  );
  try {
    const [a, b] = app.querySelectorAll<HTMLElement>('.bl-segment');
    expect(a!.style.color).not.toBe('');
    expect(a!.style.color).toBe(paintedAs(color('destructive')!));
    expect(b!.style.color).toBe('');
    setInk(null);
    await flush();
    expect(a!.style.color).toBe('');
  } finally {
    dispose();
    app.remove();
  }
});
