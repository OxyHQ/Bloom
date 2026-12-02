import { createElement, type ReactElement } from 'react';
import { act } from 'react-test-renderer';

import { ListItem } from '../controls/list';
import { VirtualList } from '../controls/virtual-list';
import type { Child } from '../node';
import { toElement } from '../render';
import { LIGHT, PaintContext } from './support/bloom-theme';
import { listScrolls } from './support/bloom-controls';
import { hosts, mount, only, quietRenderer } from './support/mount';

quietRenderer();

type Entry = { id: string; title: string };
const entries: Entry[] = [
  { id: 'tabs', title: 'Tabs' },
  { id: 'a', title: 'Ana' },
  { id: 'b', title: 'Rui' },
];
const row = ({ item }: { item: Entry }): Child => ListItem(item.title);
const themed = (element: ReactElement) =>
  createElement(PaintContext.Provider, { value: LIGHT }, element);

// `.scrollPosition(id:)` on a list that does not page is a request, as on Kotlin (#1499): the row
// whose id is written scrolls to the top, then the list writes `none` back.
describe('VirtualList().scrollPosition(id:) on a list that does not page', () => {
  beforeEach(() => {
    listScrolls.length = 0;
  });

  const list = (rows: Entry[], top: string | undefined, written: unknown[]) =>
    toElement(
      VirtualList(rows, row)
        .stickyIndices([0])
        .scrollPosition({ id: [top, (id: unknown) => written.push(id)] as const })
        .refreshable({ refreshing: false, onRefresh: () => {} }),
    );

  it('scrolls the written row to the top, then writes none back', () => {
    const written: unknown[] = [];
    const r = mount(list(entries, undefined, written));
    expect(hosts(r, 'ScreenPager')).toHaveLength(0);
    expect(listScrolls).toEqual([]);
    expect(written).toEqual([]);
    // Neither binding nor its key reaches Bloom's list.
    expect(only(r, 'VirtualList').props).not.toHaveProperty('position');
    expect(only(r, 'VirtualList').props).not.toHaveProperty('idOf');
    act(() => r.update(themed(list(entries, 'b', written))));
    expect(listScrolls).toEqual([2]);
    expect(written).toEqual([undefined]);
  });

  it('scrolls again when the same id is written again', () => {
    const written: unknown[] = [];
    const r = mount(list(entries, 'tabs', written));
    act(() => r.update(themed(list(entries, undefined, written))));
    act(() => r.update(themed(list(entries, 'tabs', written))));
    expect(listScrolls).toEqual([0, 0]);
    expect(written).toEqual([undefined, undefined]);
  });

  it('waits for an id no row has yet', () => {
    const written: unknown[] = [];
    const r = mount(list(entries.slice(0, 1), 'b', written));
    expect(listScrolls).toEqual([]);
    expect(written).toEqual([]);
    act(() => r.update(themed(list(entries, 'b', written))));
    expect(listScrolls).toEqual([2]);
    expect(written).toEqual([undefined]);
  });

  it('keys rows by .itemKey when the list has one', () => {
    const written: unknown[] = [];
    const r = mount(
      toElement(
        VirtualList(entries, row)
          .itemKey((item) => `k-${item.id}`)
          .scrollPosition({ id: ['k-a', (id: unknown) => written.push(id)] as const }),
      ),
    );
    expect(listScrolls).toEqual([1]);
    expect(written).toEqual([undefined]);
    expect(only(r, 'VirtualList').props.keyExtractor(entries[1], 1)).toBe('k-a');
  });
});
