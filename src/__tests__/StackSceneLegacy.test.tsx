import { useLayoutEffect } from 'react';
import { act, render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { stackSceneLayout } from '../panel-routing/expo-router';
import { useScreenEntered } from '../screen';

jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('expo-router/react-navigation', () => {
  throw new Error('This version of Expo Router has no React Navigation entry point.');
});

it.each([false, true])('reads an older router only after commit (with history %s)', (history) => {
  let mounted = false;
  let entered: boolean | undefined;
  let finish: (() => void) | undefined;
  function Probe() {
    entered = useScreenEntered();
    useLayoutEffect(() => {
      mounted = true;
    }, []);
    return null;
  }
  const navigation = {
    getState: jest.fn(() => {
      expect(mounted).toBe(true);
      return history
        ? { routes: [{ key: 'tabs' }, { key: 'post' }], index: 1 }
        : { routes: [{ key: 'post' }], index: 0 };
    }),
    addListener: (
      _type: 'transitionEnd',
      listener: (event: { data?: { closing?: boolean } }) => void,
    ) => {
      finish = () => listener({ data: { closing: false } });
      return () => {
        finish = undefined;
      };
    },
  };
  render(
    <BloomThemeProvider fonts={false}>
      {stackSceneLayout({ navigation, route: { key: 'post' }, children: <Probe /> })}
    </BloomThemeProvider>,
  );
  expect(navigation.getState).toHaveBeenCalledTimes(1);
  expect(entered).toBe(!history);
  if (history) act(() => finish?.());
  expect(entered).toBe(true);
  expect(finish).toBeUndefined();
});
