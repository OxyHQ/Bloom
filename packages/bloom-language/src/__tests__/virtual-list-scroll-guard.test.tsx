import { createElement, type ReactElement } from 'react';
import { act } from 'react-test-renderer';

import { ListItem } from '../controls/list';
import { VirtualList } from '../controls/virtual-list';
import type { Child } from '../node';
import { toElement } from '../render';
import { LIGHT, PaintContext } from './support/bloom-theme';
import { listHandle, listScrolls } from './support/bloom-controls';
import { mount, quietRenderer } from './support/mount';

quietRenderer();

type Entry = { id: string; title: string };
const entries: Entry[] = [
  { id: 'a', title: 'Ana' },
  { id: 'b', title: 'Rui' },
];
const row = ({ item }: { item: Entry }): Child => ListItem(item.title);
const themed = (element: ReactElement) =>
  createElement(PaintContext.Provider, { value: LIGHT }, element);
const list = (top: string | undefined, written: unknown[]) =>
  toElement(
    VirtualList(entries, row).scrollPosition({
      id: [top, (id: unknown) => written.push(id)] as const,
    }),
  );

// The language's peer allows Bloom 24.1.0, whose VirtualList handle has no `scrollToIndex`
// (Bloom 24.3.0's): `.scrollPosition(id:)` on a list that does not page then skips the scroll,
// says so once in development, and still writes none back.
describe('VirtualList().scrollPosition(id:) and the handle of the installed Bloom', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    listScrolls.length = 0;
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    listHandle.scrollToIndex = true;
    warn.mockRestore();
  });

  it('scrolls through the handle when it has scrollToIndex, with no warning', () => {
    const written: unknown[] = [];
    const r = mount(list(undefined, written));
    act(() => r.update(themed(list('b', written))));
    expect(listScrolls).toEqual([1]);
    expect(written).toEqual([undefined]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('skips the scroll without throwing when the handle has none, warning once', () => {
    listHandle.scrollToIndex = false;
    const written: unknown[] = [];
    const r = mount(list(undefined, written));
    act(() => r.update(themed(list('b', written))));
    act(() => r.update(themed(list(undefined, written))));
    act(() => r.update(themed(list('a', written))));
    expect(listScrolls).toEqual([]);
    expect(written).toEqual([undefined, undefined]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('@oxy.so/bloom 24.3.0');
  });
});
