import { StrictMode } from 'react';
import { render } from '@testing-library/react-native';
import { BackHandler, Platform } from 'react-native';
import { usePredictiveBackRuntime } from '../panel-routing/expo-router/use-predictive-back-runtime';
import { stackSceneLayout } from '../panel-routing/expo-router/StackScene';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

jest.mock('expo-router', () => ({ useIsFocused: () => true }));
let mockNativeAvailable = true;
jest.mock('../panel-routing/expo-router/PredictiveBackHost', () => ({
  isPredictiveBackAvailable: () => mockNativeAvailable,
}));
const navigation = { registerNativeBackNavigation() {}, dispatchWithResult() {} };
const setter = jest.fn();
const handler = BackHandler as typeof BackHandler & {
  setNativeNavigationEnabled?: (enabled: boolean) => void;
};
function Owner({ supported = true }: { supported?: boolean }) {
  usePredictiveBackRuntime(supported ? navigation : {});
  return null;
}
beforeEach(() => {
  Platform.OS = 'android';
  mockNativeAvailable = true;
  setter.mockClear();
  handler.setNativeNavigationEnabled = setter;
});
afterEach(() => {
  delete handler.setNativeNavigationEnabled;
});
test('new JavaScript on an older binary never opts into native routing', () => {
  mockNativeAvailable = false;
  render(<Owner />);
  expect(setter).not.toHaveBeenCalled();
});
test('unsupported router or RN API preserves the existing Back path', () => {
  const unsupported = render(<Owner supported={false} />);
  expect(setter).not.toHaveBeenCalled();
  unsupported.unmount();
  delete handler.setNativeNavigationEnabled;
  render(<Owner />);
  expect(setter).not.toHaveBeenCalled();
});
test('web and iOS do not change global Back ownership', () => {
  Platform.OS = 'web';
  const web = render(<Owner />);
  web.unmount();
  Platform.OS = 'ios';
  render(<Owner />);
  expect(setter).not.toHaveBeenCalled();
});
test('nested providers release runtime ownership only after the final unmount', () => {
  const first = render(<Owner />);
  const second = render(<Owner />);
  expect(setter.mock.calls).toEqual([[true]]);
  first.unmount();
  expect(setter.mock.calls).toEqual([[true]]);
  second.unmount();
  expect(setter.mock.calls).toEqual([[true], [false]]);
});
test('StrictMode setup and cleanup leave the runtime balanced', () => {
  const tree = render(
    <StrictMode>
      <Owner />
    </StrictMode>,
  );
  expect(setter.mock.calls[setter.mock.calls.length - 1]).toEqual([true]);
  tree.unmount();
  expect(setter.mock.calls[setter.mock.calls.length - 1]).toEqual([false]);
  expect(setter.mock.calls.filter(([enabled]) => enabled)).toHaveLength(
    setter.mock.calls.filter(([enabled]) => !enabled).length,
  );
});

const stack = {
  getState: () => ({ index: 0, routes: [{ key: 'detail' }] }),
  addListener: () => () => {},
};
function Scene({ capable = true, detached = false }) {
  const owner = capable ? { ...stack, ...navigation } : stack;
  return (
    <BloomThemeProvider fonts={false}>
      {stackSceneLayout({
        navigation: detached ? undefined : owner,
        route: { key: 'detail' },
        children: null,
      })}
    </BloomThemeProvider>
  );
}

test('a stack-only app owns Back before any tab has rendered', () => {
  const scene = render(<Scene />);
  expect(setter.mock.calls).toEqual([[true]]);
  const tabs = render(<Owner />);
  scene.unmount();
  expect(setter.mock.calls).toEqual([[true]]);
  tabs.unmount();
  expect(setter.mock.calls).toEqual([[true], [false]]);
});

test('an embedded scene waits for a capable navigation object and releases when detached', () => {
  const scene = render(<Scene detached />);
  scene.rerender(<Scene capable={false} />);
  expect(setter).not.toHaveBeenCalled();
  scene.rerender(<Scene />);
  scene.rerender(<Scene />);
  expect(setter.mock.calls).toEqual([[true]]);
  scene.rerender(<Scene detached />);
  expect(setter.mock.calls).toEqual([[true], [false]]);
});
