/** @jest-environment jsdom */
// A scroll's and a list's own modifiers the DOM draws as Android does (`scripts/check-modifier-coverage.mjs`): `ScrollView`'s `.contentGrows()`
// (its content as tall as its room, `bl-scroll-grows`) and `.refreshable(…)` (the pull past the top, `refresh.ts`, as a list's), and
// `VirtualList`'s `.spacing` (the room between its items) and `.itemType` (a row not drawn yet holds the height measured for its kind).

import {
  $r,
  $signal,
  m$contentGrows,
  m$itemType,
  m$refreshable,
  m$spacing,
  mount,
  ScrollView,
  Text,
  VirtualList,
} from '../index';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function touch(target: Element, type: string, y?: number): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: y === undefined ? [] : [{ clientY: y }] });
  target.dispatchEvent(event);
}

beforeEach(() => {
  document.body.innerHTML = '<div id="pane" style="overflow-y: auto"><div id="root"></div></div>';
});

describe('a ScrollView', () => {
  test('grows its content to its room with .contentGrows(), and stops when it is false', async () => {
    const [grows, setGrows] = $signal(true);
    let scroll!: HTMLElement;
    mount(() => {
      scroll = m$contentGrows(ScrollView(Text('a')), grows) as HTMLElement;
      return scroll;
    }, document.getElementById('root')!);
    expect(scroll.classList.contains('bl-scroll-grows')).toBe(true);
    setGrows(false);
    await settle();
    expect(scroll.classList.contains('bl-scroll-grows')).toBe(false);
  });

  test('refreshes on a pull past the top, as a list does', async () => {
    const refreshes: number[] = [];
    const told: number[] = [];
    let scroll!: HTMLElement;
    mount(() => {
      scroll = m$refreshable(
        ScrollView(Text('a')),
        $r(() => ({
          refreshing: false,
          onRefresh: () => refreshes.push(1),
          onPull: (progress: number) => told.push(progress),
        })),
      ) as HTMLElement;
      return scroll;
    }, document.getElementById('root')!);
    await settle();
    touch(scroll, 'touchstart', 100);
    for (let at = 10; at <= 200; at += 10) touch(scroll, 'touchmove', 100 + at);
    touch(scroll, 'touchend');
    expect(told).toContain(1);
    expect(refreshes).toEqual([1]);
  });
});

describe('a VirtualList', () => {
  test('.spacing is the room between its items, not the gap of its own box', async () => {
    let list!: HTMLElement;
    mount(() => {
      list = m$spacing(
        VirtualList(['a', 'b'], ({ item }) => Text(item)),
        'md',
      ) as HTMLElement;
      return list;
    }, document.getElementById('root')!);
    await settle();
    expect(list.style.getPropertyValue('--bl-vlist-gap')).not.toBe('');
    expect(list.style.gap).toBe('');
  });

  test('.itemType reads each row its kind', async () => {
    const asked: [string, number][] = [];
    mount(
      () =>
        m$itemType(
          VirtualList(['head', 'a', 'b'], ({ item }) => Text(item)),
          (item: string, index: number) => {
            asked.push([item, index]);
            return item === 'head' ? 'header' : 'row';
          },
        ),
      document.getElementById('root')!,
    );
    await settle();
    expect(asked).toEqual([
      ['head', 0],
      ['a', 1],
      ['b', 2],
    ]);
  });
});
