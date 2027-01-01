/** @jest-environment jsdom */

import {
  $signal,
  m$clipped,
  m$topToolbar,
  m$bottomToolbar,
  ScrollView,
  Text,
  TopToolbar,
  BottomToolbar,
  VirtualList,
  VStack,
} from '../index';
import { STYLESHEET } from '../styles.generated';
import { matching, parseSheet, resolve } from './cascade';

const rules = parseSheet(STYLESHEET);

test('a viewport keeps the scroll policy of its list, while rows still clip', () => {
  const view = ScrollView(Text('first'));
  const list = VirtualList(['row'], ({ item }) => Text(item as string));
  for (const node of [view, list]) {
    const target = node as HTMLElement;
    const before = target.style.overflow;
    m$clipped(node);
    expect(target.style.overflow).toBe(before);
  }
  expect((m$clipped(VStack(Text('row'))) as HTMLElement).style.overflow).toBe('hidden');
});

test('clipping follows the toolbar wrapper without stealing the pane scroll', async () => {
  const [clipped, set] = $signal(true);
  const panel = document.createElement('div');
  panel.dataset.blId = 'app-shell-bounded';
  const screen = m$clipped(
    m$topToolbar(ScrollView(Text('first')), TopToolbar('Inbox')),
    clipped,
  ) as HTMLElement;
  panel.append(screen);
  expect(screen.style.overflow).toBe('');
  expect(screen.hasAttribute('data-bl-clip')).toBe(true);
  expect(resolve(rules, screen, 'overflow-y')).toBe('auto');
  set(false);
  await Promise.resolve();
  expect(screen.hasAttribute('data-bl-clip')).toBe(false);
  expect(resolve(rules, screen, 'overflow-y')).toBe('auto');
  const controls = m$clipped(
    m$bottomToolbar(ScrollView(Text('first')), BottomToolbar(Text('Edit'))),
  ) as HTMLElement;
  expect(controls.hasAttribute('data-bl-clip')).toBe(true);
  expect(controls.style.overflow).toBe('');
});

test('a rounded reader panel does not trap sticky children in a hidden scroll box', () => {
  const card = document.createElement('div');
  card.className = 'bl-card bl-card-panel bl-card-clipped';
  expect(resolve(rules, card, 'overflow')).toBe('clip');
});

test('a deck card owns the vertical scroll even when it clips its rounded corners', () => {
  const part = document.createElement('div');
  part.className = 'bl-deck-part bl-card bl-card-panel bl-card-clipped';
  // Shorthand overflow also sets overflow-y. Check the declaration that
  // actually wins after specificity, including both forms of the property.
  const winner = matching(rules, part)
    .map(({ rule }) => rule.decls.get('overflow-y') ?? rule.decls.get('overflow'))
    .filter(Boolean)
    .pop();
  expect(winner).toBe('auto');
});
