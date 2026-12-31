/** @jest-environment jsdom */

import {
  $signal,
  BottomToolbar,
  Button,
  ButtonGroup,
  Grid,
  HStack,
  Icon,
  m$colors,
  m$frame,
  m$iconSize,
  m$id,
  m$padding,
  m$shape,
  m$size,
  m$style,
  Search,
  TextEditor,
  ToolbarGroup,
} from '../index';
import { islandEdge } from '../composer-bar.generated';
import { STYLESHEET } from '../styles.generated';
import { parseSheet, resolve } from './cascade';

function islandSheet(pointer: string) {
  return parseSheet(STYLESHEET, {
    media: (query) => query.replace(/\s+/g, '').includes(`pointer:${pointer}`),
  });
}

test('a full-width Grid includes both horizontal insets in its width', () => {
  const grid = m$frame(m$padding(Grid(Button('Album')), 'horizontal', 16), { width: 'full' });
  expect(grid.style.width).toBe('100%');
  expect(grid.style.paddingInlineStart).toBe('16px');
  expect(grid.style.paddingInlineEnd).toBe('16px');
  expect(grid.style.boxSizing).toBe('border-box');
});

test('Button.colors preserves the opacity of both colours over artwork', () => {
  const button = m$colors(Button('Play'), 'white/20', 'black/60');
  expect(button.style.getPropertyValue('--bl-btn-bg')).toBe(
    'color-mix(in srgb, #ffffff 20%, transparent)',
  );
  expect(button.style.getPropertyValue('--bl-btn-fg')).toBe(
    'color-mix(in srgb, #000000 60%, transparent)',
  );
});

test.each(['fine', 'coarse'])(
  'a featured IslandRow gives the solid circle and its icon more room than the other circles (%s pointer)',
  (pointer) => {
    const sheet = islandSheet(pointer);
    const primaryIcon = Icon('M0 0');
    const secondaryIcon = Icon('M0 1');
    const primary = m$shape(m$style(Button(primaryIcon), 'solid'), 'circle');
    const secondary = m$shape(m$style(Button(secondaryIcon), 'glass'), 'circle');
    const label = m$style(Button('Details'), 'solid');
    const row = HStack(secondary, primary, label);
    const height = (button: HTMLElement) => resolve(sheet, button, '--bl-btn-height');
    const regular = 'var(--bl-control-regular)';

    m$id(row, 'app-shell-featured');
    expect(height(secondary)).toBe('var(--bl-control-xl)');
    expect(height(primary)).toBe('calc(var(--bl-control-xl) + 2 * var(--bl-toolbar-gap))');
    expect(height(label)).toBe(regular);
    for (const circle of [primary, secondary]) {
      expect(resolve(sheet, circle, 'block-size')).toBe('var(--bl-btn-height)');
      expect(resolve(sheet, circle, 'inline-size')).toBe('var(--bl-btn-height)');
    }
    expect(resolve(sheet, secondaryIcon, '--bl-icon')).toBe('24px');
    expect(resolve(sheet, primaryIcon, '--bl-icon')).toBe('32px');
    expect(resolve(sheet, primary, '--glass-veil')).toBe('1');
    m$iconSize(secondary, 'xl');
    expect(resolve(sheet, secondaryIcon, '--bl-icon')).toBe('var(--bl-button-glyph)');
    expect(secondary.style.getPropertyValue('--bl-button-glyph')).toBe('28px');
    expect(resolve(sheet, primaryIcon, '--bl-icon')).toBe('32px');

    m$id(row, 'app-shell-islands');
    expect(height(secondary)).toBe(regular);
    expect(height(primary)).toBe(regular);
    expect(resolve(sheet, primaryIcon, '--bl-icon')).not.toBe('32px');
  },
);

test.each(['fine', 'coarse'])(
  'IslandRow keeps buttons, groups and search at regular height and leaves multiline editors free to grow (%s pointer)',
  (pointer) => {
    const sheet = islandSheet(pointer);
    const button = m$size(Button('Add'), 'compact');
    const group = m$size(ButtonGroup(Button('Back'), Button('Next')), 'large');
    const search = Search($signal(''));
    const editor = TextEditor($signal('Line one\nLine two'));
    const row = HStack(button, group, search, editor);
    const heights = ['height', 'min-height', 'max-height'];
    const editorHeights = () => heights.map((prop) => resolve(sheet, editor, prop));
    const outside = editorHeights();
    expect(resolve(sheet, button, '--bl-btn-height')).toBe('var(--bl-control-compact)');
    expect(resolve(sheet, group, '--bl-group-h')).toBe('var(--bl-control-large)');

    // AppShell's IslandRow names the stack. Its controls share the toolbar size on mouse and touch.
    m$id(row, 'app-shell-islands');
    const regular = 'var(--bl-control-regular)';
    expect(resolve(sheet, button, '--bl-btn-height')).toBe(regular);
    expect(resolve(sheet, button, 'height')).toBe('var(--bl-btn-height)');
    expect(resolve(sheet, group, '--bl-group-h')).toBe(regular);
    expect(resolve(sheet, group, 'height')).toBe('var(--bl-group-h)');
    for (const prop of heights) expect(resolve(sheet, search, prop)).toBe(regular);
    expect(editorHeights()).toEqual(outside);
  },
);

test.each(['fine', 'coarse'])(
  'the panel sizes independent plates and leaves a group’s controls on the regular rung (%s pointer)',
  (pointer) => {
    const sheet = islandSheet(pointer);
    const add = m$shape(m$style(Button(Icon('M0 0')), 'glass'), 'circle');
    const play = m$style(Button(Icon('M1 1')), 'plain');
    const group = ToolbarGroup(play);
    const field = Search($signal(''));
    const row = m$id(HStack(add, field, group), 'app-shell-islands');
    const dock = m$id(BottomToolbar(row), 'app-shell-dock');
    dock.dataset.presentation = 'floating';
    document.body.appendChild(dock);
    try {
      expect(resolve(sheet, document.documentElement, '--bl-control-island')).toBe(
        `${islandEdge}px`,
      );
      expect(resolve(sheet, dock, '--bl-field-edge')).toBe('var(--bl-control-island)');
      expect(resolve(sheet, dock, '--bl-dock-gap')).toBe('var(--bl-toolbar-gap)');
      expect(resolve(sheet, row, '--bl-row-edge')).toBe('var(--bl-control-island)');
      expect(resolve(sheet, add, '--bl-btn-height')).toBe('var(--bl-row-edge)');
      expect(resolve(sheet, field, 'height')).toBe('var(--bl-row-edge)');
      expect(resolve(sheet, group, '--bl-row-edge')).toBe('var(--bl-control-regular)');
      expect(resolve(sheet, group, 'min-block-size')).toBe('var(--bl-control-island)');
      expect(group.classList.contains('bl-glass')).toBe(true);
      expect(group.querySelector('.bl-glass')).toBeNull();
      expect(play.closest('.bl-glass')).toBe(group);
    } finally {
      dock.remove();
    }
  },
);
