/** @jest-environment jsdom */
// `.onAwayFromTop { away in … }`: a VirtualList says when the scroller it is in leaves its top and comes back to it, only when that changes.

import { m$onAwayFromTop, mount, Text, VirtualList } from '../index';

beforeEach(() => {
  document.body.innerHTML = '<div id="pane" style="overflow-y: auto"><div id="root"></div></div>';
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const scrollTo = (pane: HTMLElement, top: number) => {
  pane.scrollTop = top;
  pane.dispatchEvent(new Event('scroll'));
};

test('a list in a pane says away once the pane leaves its top, and back once it returns', async () => {
  const told: boolean[] = [];
  mount(
    () =>
      m$onAwayFromTop(
        VirtualList(['a', 'b'], ({ item }) => Text(item)),
        (away: boolean) => told.push(away),
      ),
    document.getElementById('root')!,
  );
  await settle();
  const pane = document.getElementById('pane')!;
  expect(told).toEqual([]);
  scrollTo(pane, 1);
  expect(told).toEqual([]);
  scrollTo(pane, 40);
  scrollTo(pane, 80);
  expect(told).toEqual([true]);
  scrollTo(pane, 0);
  expect(told).toEqual([true, false]);
});
