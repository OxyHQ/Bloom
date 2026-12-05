import { act, render } from '@testing-library/react-native';
import * as Native from 'react-native';
import { makeMutable, withTiming } from 'react-native-reanimated';

import { DrawerBack } from '../app-shell/DrawerBack.native';
import { registerOverlayRank, releaseOverlayRank } from '../overlay/stack';

// Reanimated registers a handler once unless the caller requests a rebuild.
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('../../__mocks__/react-native-reanimated');
  const react = jest.requireActual('react');
  return {
    ...actual,
    __esModule: true,
    withTiming: jest.fn(actual.withTiming),
    useEvent: (handler: unknown) => react.useRef(handler).current,
  };
});

jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  return new Proxy(actual, {
    get(target, property, receiver) {
      if (property === 'Platform') return { ...target.Platform, OS: 'android', Version: 35 };
      if (property === 'requireNativeComponent') {
        return (name: string) =>
          name === 'BloomDrawerBack' ? actual.View : actual.requireNativeComponent(name);
      }
      if (property === 'UIManager') {
        return { getViewManagerConfig: (name: string) => (name === 'BloomDrawerBack' ? {} : null) };
      }
      return Reflect.get(target, property, receiver);
    },
  });
});

function setup(reducedMotion: boolean) {
  const reveal = makeMutable(1);
  const commit = jest.fn();
  const screen = render(
    <DrawerBack
      open
      testID="veil"
      reveal={reveal}
      reducedMotion={reducedMotion}
      onCommit={commit}
      onPress={() => {
        throw new Error('Hit native veil');
      }}
    />,
  );
  const input = () => screen.UNSAFE_getByType(Native.View).props;
  const send = (phase: string, progress = 0) =>
    act(() => input().onDrawerBack({ phase, progress }));
  return { reveal, commit, input, send };
}

it('follows system Back on the existing reveal and cancels without changing navigation', () => {
  const { reveal, commit, send } = setup(false);
  send('start');
  send('progress', 0.34);
  expect(reveal.value).toBeCloseTo(0.66);
  send('cancel');
  expect(reveal.value).toBe(1);
  expect(commit).not.toHaveBeenCalled();
  send('start');
  send('progress', 0.7);
  send('commit');
  expect(reveal.value).toBe(0);
  expect(commit.mock.calls).toEqual([[false]]);
});

it('does not animate reduced motion or take Android Back away from an open overlay', () => {
  const { reveal, commit, input, send } = setup(true);
  expect(input().ownsBack).toBe(true);
  act(() => registerOverlayRank(41));
  expect(input().ownsBack).toBe(false);
  act(() => releaseOverlayRank(41));
  expect(input().ownsBack).toBe(true);
  send('start');
  send('progress', 0.6);
  expect(reveal.value).toBe(1);
  send('commit');
  expect(reveal.value).toBe(0);
  expect(commit.mock.calls).toEqual([[false]]);
});

it('routes a retained native subscription to the current controlled drawer after opening', () => {
  const old = jest.fn(),
    current = jest.fn();
  const reveal = makeMutable(1);
  const view = (open: boolean, onCommit: (open: boolean) => void) => (
    <DrawerBack
      open={open}
      reveal={reveal}
      reducedMotion={false}
      onCommit={onCommit}
      onPress={() => {}}
    />
  );
  const screen = render(view(false, old));
  const host = screen.UNSAFE_getByType(Native.View);
  const firstHandler = host.props.onDrawerBack;
  screen.rerender(view(true, current));
  expect(screen.UNSAFE_getByType(Native.View)).toBe(host);
  act(() => firstHandler({ phase: 'commit', progress: 1 }));
  expect(old).not.toHaveBeenCalled();
  expect(current.mock.calls).toEqual([[false]]);
});

it('commits navigation before a close settles and cannot overwrite a newer open request', () => {
  const finish = jest.fn();
  const close = jest.fn();
  const reveal = makeMutable(1);
  let completed: ((finished: boolean) => void) | undefined;
  const timing = jest.mocked(withTiming);
  timing.mockImplementationOnce((value, _config, callback) => {
    completed = callback as typeof completed;
    return value;
  });
  const tree = render(
    <DrawerBack
      open
      testID="veil"
      reveal={reveal}
      reducedMotion={false}
      onCommit={close}
      onClosed={finish}
      onPress={() => {}}
    />,
  );
  const host = tree.UNSAFE_getByType(Native.View);
  act(() => host.props.onDrawerBack({ phase: 'commit', progress: 1 }));
  expect(close).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
  // Starting the opening timing interrupts the earlier animation on the UI thread.
  act(() => {
    reveal.value = 1;
    completed?.(false);
  });
  expect(finish).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
  expect(reveal.value).toBe(1);
});
