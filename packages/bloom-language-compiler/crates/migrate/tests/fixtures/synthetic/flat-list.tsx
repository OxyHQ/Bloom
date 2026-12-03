// React Native's FlatList as Bloom's VirtualList (main's ruling: a behaviour proof, render-2's list
// trace): the data and a named row are the list and its trailing row, and keyExtractor,
// keyboardShouldPersistTaps, the empty, header and footer content and onEndReached are its
// modifiers. A list with a prop the trace has not proven (a class, an end threshold) stays React
// Native's.
import { Embed, Text, VStack, toElement, view } from '@oxy.so/bloom-language';
import { useCallback } from 'react';
import { FlatList } from 'react-native';

interface Lane {
  id: string;
  name: string;
}

const keyExtractor = (lane: Lane) => lane.id;

export const LanePicker = view(function LanePicker({
  lanes,
  onMore,
}: {
  lanes: Lane[];
  onMore: () => void;
}) {
  const renderItem = useCallback(({ item }: { item: Lane }) => toElement(Text(item.name)), []);
  return VStack(
    Embed(
      <FlatList
        data={lanes}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={toElement(Text('No lanes'))}
        onEndReached={onMore}
      />,
    ),
  );
});

// An inline row is the trailing row; an end threshold is onEndReached's, hidden scroll indicators
// `.scrollbar(.never)`, and the list's classes the modifiers the codemod writes for them.
export const Results = view(function Results({ lanes, onMore }: { lanes: Lane[]; onMore: () => void }) {
  return VStack(
    Embed(
      <FlatList
        data={lanes}
        keyExtractor={keyExtractor}
        renderItem={({ item }) => toElement(Text(item.name))}
        className="max-h-[300px]"
        showsVerticalScrollIndicator={false}
        onEndReached={onMore}
        onEndReachedThreshold={0.4}
      />,
    ),
  );
});
