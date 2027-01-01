/** @jest-environment jsdom */
import { $signal, m$lines, m$truncation, mount, RawText, Text } from '../index';

test('clip works on either side of the line limit, including on raw runs', () => {
  for (const label of [
    m$truncation(m$lines(Text('Library'), 1), 'clip'),
    m$lines(m$truncation(RawText('Library'), 'clip'), 1),
  ]) {
    expect(label.style.textOverflow).toBe('clip');
    expect(label.style.whiteSpace).toBe('nowrap');
    expect(label.style.maxWidth).toBe('100%');
    expect(label.style.overflow).toBe('hidden');
    expect(label.children).toHaveLength(0);
  }
  expect(m$truncation(Text('No limit'), 'clip').style.overflow).toBe('');
});

test('a changing line count or cut clears the previous line rules', async () => {
  const [lines, count] = $signal(2);
  const [mode, cut] = $signal('clip');
  const label = m$lines(m$truncation(RawText('A report'), mode), lines);
  expect(label.style.getPropertyValue('max-block-size')).toBe('2lh');
  expect(label.style.getPropertyValue('-webkit-line-clamp')).toBe('');
  cut('tail');
  await Promise.resolve();
  expect(label.style.getPropertyValue('max-block-size')).toBe('');
  expect(label.style.getPropertyValue('-webkit-line-clamp')).toBe('2');
  count(1);
  await Promise.resolve();
  expect(label.style.getPropertyValue('-webkit-line-clamp')).toBe('');
  expect(label.style.textOverflow).toBe('ellipsis');
});

test('the middle cut preserves the full accessible string and live grapheme runs', async () => {
  const host = document.createElement('div');
  const [value, set] = $signal('x👩🏽‍🚀ab');
  const [mode, cut] = $signal('middle');
  const stop = mount(() => m$truncation(m$lines(Text(value), 1), mode), host);
  const label = host.firstElementChild;
  if (!label) throw new Error('Expected a mounted label');
  expect(label.textContent).toBe(value());
  expect(label.firstChild?.textContent).toBe('x👩🏽‍🚀');
  set('🇪🇸e\u0301yz');
  await Promise.resolve();
  expect(label.firstChild?.textContent).toBe('🇪🇸e\u0301');
  expect(label.lastChild?.textContent).toBe('yz');
  cut('head');
  await Promise.resolve();
  expect(label.children).toHaveLength(1);
  expect(label.textContent).toBe(value());
  set('hello');
  cut('clip');
  await Promise.resolve();
  expect(label.children).toHaveLength(0);
  expect(label.textContent).toBe('hello');
  stop();
});

test('styled nested runs are retained in order, never copied', () => {
  const link = Text('A');
  const suffix = Text('B');
  const line = m$lines(m$truncation(Text(link, suffix), 'middle'), 1);
  expect(line.textContent).toBe('AB');
  expect(line.contains(link)).toBe(true);
  expect(line.contains(suffix)).toBe(true);
  m$truncation(line, 'tail');
  expect([...line.childNodes]).toEqual([link, suffix]);
});
