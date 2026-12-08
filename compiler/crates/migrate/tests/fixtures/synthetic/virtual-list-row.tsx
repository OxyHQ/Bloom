// A row closure typed `VirtualListRow<T>` (FlashList's `{ item, index }`) and handed to
// `VirtualList(rows, renderItem)`: Swift's form, the item closure and a trailing row
// `VirtualList(rows) { item in renderItem(item) }` (the language names no row type).
import { Text, VirtualList, type VirtualListRow, view } from '@oxy.so/bloom-language';
import { useCallback } from 'react';

interface Row {
  id: string;
  label: string;
}

export const Rows = view(function Rows({ rows }: { rows: Row[] }) {
  const renderItem = useCallback(({ item }: VirtualListRow<Row>) => Text(item.label), []);
  return VirtualList(rows, renderItem);
});
