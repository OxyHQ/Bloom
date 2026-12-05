import React, { useEffect, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { makeMutable } from 'react-native-reanimated';
import { TabPager } from '../tab-pager/expo-router/TabPager';
import { createPageModel } from '../tab-pager/pages';

jest.mock('react-native-screens', () => ({
  Screen: (props: { children: React.ReactNode }) => props.children,
}));
jest.mock('../tab-pager/expo-router/PredictiveBackHost', () => ({
  isPredictiveBackAvailable: () => false,
}));
jest.mock('../tab-pager/expo-router/pager-view-module', () => ({
  loadPagerView: () => null,
  warnPagerViewUnavailable: () => {},
}));

beforeAll(() => {
  globalThis.requestAnimationFrame = (callback) => setTimeout(callback, 0) as unknown as number;
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
});

it('parks the hidden native screen and restores its existing draft on the next tap', () => {
  const model = createPageModel(
    ['home', 'search'].map((name) => ({
      name,
      href: '/' + name,
      bar: true,
      preload: false,
    })),
  );
  const mounts = jest.fn();
  function Composer() {
    const [text, setText] = useState('');
    useEffect(() => {
      mounts();
    }, []);
    return <TextInput testID="composer" value={text} onChangeText={setText} />;
  }
  const descriptors = {
    home: { render: () => <Composer /> },
    search: { render: () => <Text>Search</Text> },
  };
  const routes = model.pages.map((p) => ({ key: p.name, name: p.name }));
  const progress = makeMutable(0);
  const chrome = makeMutable(0);
  const view = (index: number) => (
    <TabPager
      model={model}
      state={{ index, routes }}
      descriptors={descriptors}
      progress={progress}
      chromeProgress={chrome}
      onCommit={() => {}}
    />
  );
  const tree = render(view(0));
  fireEvent.changeText(tree.getByTestId('composer'), 'Draft');
  expect(tree.queryByText('Search')).toBeNull();
  tree.rerender(view(1));
  expect(tree.getByText('Search')).toBeTruthy();
  const { Screen } = jest.requireMock('react-native-screens');
  const screens = tree.UNSAFE_root.findAllByType(Screen);
  expect(screens[0]?.props).toMatchObject({
    activityState: 0,
    shouldFreeze: true,
    freezeOnBlur: true,
  });
  tree.rerender(view(0));
  expect(tree.getByTestId('composer').props.value).toBe('Draft');
  expect(mounts).toHaveBeenCalledTimes(1);
});
