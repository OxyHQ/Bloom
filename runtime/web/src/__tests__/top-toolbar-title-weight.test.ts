/** @jest-environment jsdom */
import { $signal, m$titleAppearance, m$titleWeight, TopToolbar } from '../index';

const nameOf = (bar: HTMLElement) => bar.querySelector('.bl-top-toolbar-title-name') as HTMLElement;

test(".titleWeight(.bold) draws the bar title in a weight of Text's set, on the name itself", () => {
  const plain = TopToolbar('New post');
  expect(nameOf(plain).style.fontWeight).toBe('');
  const bold = m$titleWeight(TopToolbar('New post'), 'bold');
  expect(nameOf(bold).style.fontWeight).toBe('700');
  expect(nameOf(bold).textContent).toBe('New post');
  // On the name, so a capsule round it keeps its look and the weight still wins over the capsule's own.
  const capsule = m$titleWeight(m$titleAppearance(TopToolbar('Pepe'), 'capsule'), 'regular');
  expect(nameOf(capsule).style.fontWeight).toBe('400');
});

test('a weight the program computes follows its value', async () => {
  const [weight, setWeight] = $signal('medium');
  const bar = m$titleWeight(TopToolbar('New post'), weight);
  expect(nameOf(bar).style.fontWeight).toBe('500');
  setWeight('semibold');
  await Promise.resolve();
  expect(nameOf(bar).style.fontWeight).toBe('600');
});
