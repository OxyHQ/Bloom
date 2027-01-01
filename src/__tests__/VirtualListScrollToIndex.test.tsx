import React from 'react';
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { VirtualList, type VirtualListHandle } from '../list';

// `scrollToIndex` on native: FlashList's own, animated unless told not to, below the header that
// overlaps the list (none here: a `viewOffset` of 0). The optional peer is installed, hence virtual.
const mockScrollToIndex = jest.fn();
jest.mock(
  '@shopify/flash-list',
  () => {
    const { createElement, forwardRef, useImperativeHandle } = jest.requireActual('react');
    const FlashList = forwardRef(
      (
        props: {
          data: { id: string }[];
          renderItem: (info: { item: unknown; index: number }) => unknown;
        },
        ref: unknown,
      ) => {
        useImperativeHandle(ref, () => ({
          scrollToOffset: () => {},
          scrollToIndex: mockScrollToIndex,
        }));
        return createElement(
          'FlashList',
          null,
          props.data.map((item, index) => props.renderItem({ item, index })),
        );
      },
    );
    return { FlashList };
  },
  { virtual: true },
);

it('scrolls FlashList to the item, animated unless told not to', () => {
  const ref = React.createRef<VirtualListHandle>();
  render(
    <BloomThemeProvider fonts={false}>
      <VirtualList
        ref={ref}
        data={[{ id: 'a' }, { id: 'b' }]}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <Text key={item.id}>Row {item.id}</Text>}
      />
    </BloomThemeProvider>,
  );
  ref.current?.scrollToIndex({ index: 1 });
  expect(mockScrollToIndex).toHaveBeenLastCalledWith({ index: 1, animated: true, viewOffset: 0 });
  ref.current?.scrollToIndex({ index: 0, animated: false });
  expect(mockScrollToIndex).toHaveBeenLastCalledWith({ index: 0, animated: false, viewOffset: 0 });
});
