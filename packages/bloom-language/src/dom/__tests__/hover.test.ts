/** @jest-environment jsdom */
import { $signal, Button, m$allowsHitTesting, m$onHover, Text, VStack } from '../index';

const pointer = (type: string, pointerType = 'mouse') => {
  const event = new Event(type, { bubbles: false });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  return event;
};

test('onHover tells a mouse entering and leaving, and the keyboard focus going in and out', () => {
  const log: string[] = [];
  const inner = Button(Text('More'));
  const row = m$onHover(
    VStack(inner),
    () => log.push('in'),
    () => log.push('out'),
  );
  document.body.append(row);
  row.dispatchEvent(pointer('pointerenter'));
  row.dispatchEvent(pointer('pointerleave'));
  expect(log).toEqual(['in', 'out']);
  // A finger hovers nothing.
  row.dispatchEvent(pointer('pointerenter', 'touch'));
  expect(log).toEqual(['in', 'out']);
  // Focus inside keeps the row "over" until it leaves the row, and the pointer leaving does not end it.
  inner.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  row.dispatchEvent(pointer('pointerenter'));
  row.dispatchEvent(pointer('pointerleave'));
  expect(log).toEqual(['in', 'out', 'in']);
  inner.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
  expect(log).toEqual(['in', 'out', 'in', 'out']);
  row.remove();
});

test('allowsHitTesting(false) lets the pointer through, and it is reactive', async () => {
  const [on, setOn] = $signal(false);
  const view = m$allowsHitTesting(VStack(), on);
  expect(view.style.pointerEvents).toBe('none');
  setOn(true);
  await Promise.resolve();
  expect(view.style.pointerEvents).toBe('');
});

test('a child that grows marks itself, so the row that holds it can fill its column', async () => {
  const { m$flex, m$grow, HStack } = await import('../index');
  expect(m$flex(HStack(), '1').hasAttribute('data-grows')).toBe(true);
  expect(m$flex(HStack(), 0).hasAttribute('data-grows')).toBe(false);
  expect(m$grow(HStack()).hasAttribute('data-grows')).toBe(true);
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  expect(css).toContain('.bl-v > .bl-h:has(> [style*="flex-grow"], > [data-grows])');
});

test('a stack that grows also shrinks, so a fraction-capped bubble is a fraction of the room there is', () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  expect(css).toMatch(/:is\(\.bl-v, \.bl-h\)\[data-grows\] \{\s*flex-shrink: 1;/);
});
