/** @jest-environment jsdom */
// `view.badge(Badge(…))` (`m$badge`): a badge on a corner of any view, as the kit's attached badge. The view and the badge share one grid
// cell (`.bl-overlaid`), so the view keeps its size and place; the badge is the cell's second item, its corner its `.placement`
// (`data-placement`, read in CSS: `nodes.css`' `.bl-badge-attached`). Before, `.badge` was B0960 on the DOM.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Avatar,
  Badge,
  m$badge,
  m$dot,
  m$max,
  m$placement,
  m$tint,
  mount,
  Text,
  VStack,
} from '../index';

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

test('the badge is the second item of the view’s cell, on the corner its placement names', () => {
  const { host, dispose } = mounted(() =>
    m$badge(Avatar('Alia'), m$placement(m$tint(m$dot(Badge()), 'success'), 'bottom-right')),
  );
  const cell = host.querySelector('.bl-overlaid')!;
  expect(cell.children).toHaveLength(2);
  const badge = cell.children[1] as HTMLElement;
  expect(badge.classList.contains('bl-badge')).toBe(true);
  expect(badge.classList.contains('bl-badge-attached')).toBe(true);
  expect(badge.classList.contains('bl-badge-dot')).toBe(true);
  expect(badge.dataset.placement).toBe('bottom-right');
  dispose();
});

test('a badge with no placement sits on the top right, and a count reads its max', () => {
  const { host, dispose } = mounted(() => m$badge(VStack(Text('Inbox')), m$max(Badge(120), 99)));
  const badge = host.querySelector('.bl-overlaid > .bl-badge-attached') as HTMLElement;
  expect(badge.dataset.placement).toBeUndefined();
  expect(badge.textContent).toBe('99+');
  dispose();
});

test('the corners are CSS: each placement its own self-alignment and its 4 past the view, physical whatever the direction', () => {
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8');
  for (const [placement, align, justify, translate] of [
    [null, 'start', 'right', '4px -4px'],
    ['top-left', null, 'left', '-4px -4px'],
    ['bottom-right', 'end', null, '4px 4px'],
    ['bottom-left', 'end', 'left', '-4px 4px'],
  ] as const) {
    const selector = placement
      ? `.bl-overlaid > .bl-badge-attached[data-placement="${placement}"] {`
      : '.bl-overlaid > .bl-badge-attached {';
    const at = css.indexOf(selector);
    expect([placement, at >= 0]).toEqual([placement, true]);
    const rule = css.slice(at, css.indexOf('}', at));
    if (align) expect(rule).toContain(`align-self: ${align};`);
    if (justify) expect(rule).toContain(`justify-self: ${justify};`);
    expect(rule).toContain(`translate: ${translate};`);
  }
});
