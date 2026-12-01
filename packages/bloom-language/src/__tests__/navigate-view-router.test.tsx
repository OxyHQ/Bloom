// A view's router (§9): a compiled React view reads `useNavigator()` once and passes it to each
// `navigate(…)`, which goes through it before the app's `setNavigator` and expo-router's own. A
// press with no navigator above it (a tree a TSX app draws with `toElement`) calls the place itself.
import { createElement } from 'react';
import { act } from 'react-test-renderer';

import { setNavigator } from '../dom/navigation';
import { EnvContext, type Navigate, navigatorEnv } from '../env';
import { Button, Text } from '../primitives';
import { toElement } from '../render';
import { useNavigator } from '../router/navigator-env';
import { navigate } from '../router/nodes';
import { mount, only } from './support/mount';
import { router } from './support/bloom-router';

afterEach(() => {
  setNavigator(undefined);
  router.push.mockClear();
});

test("a place built with the view's router goes through it, before the app's", () => {
  const view = jest.fn();
  const app = jest.fn();
  setNavigator(app);
  navigate('/p/[id]', { id: 7 }, undefined, view)();
  expect(view).toHaveBeenCalledWith('/p/[id]', { id: 7 }, undefined);
  expect(app).not.toHaveBeenCalled();
});

function routerOf(): { current?: Navigate } {
  const seen: { current?: Navigate } = {};
  function Probe() {
    seen.current = useNavigator();
    return null;
  }
  return Object.assign(seen, { Probe });
}

test('useNavigator is the navigator of the layout or screen the view is drawn in', () => {
  const navigate = jest.fn();
  const seen = routerOf() as { current?: Navigate; Probe: () => null };
  mount(
    createElement(
      EnvContext.Provider,
      { value: navigatorEnv(navigate) },
      createElement(seen.Probe),
    ),
  );
  seen.current?.('/x', undefined);
  expect(navigate).toHaveBeenCalledWith('/x', undefined);
});

test("with none, useNavigator is Bloom's panel-aware router", () => {
  const seen = routerOf() as { current?: Navigate; Probe: () => null };
  mount(createElement(seen.Probe));
  seen.current?.('/p/[id]', { id: 1 });
  expect(router.push).toHaveBeenCalledWith({ pathname: '/p/[id]', params: { id: 1 } });
});

test('a press with no navigator above it calls the place', () => {
  const view = jest.fn();
  const renderer = mount(
    toElement(Button(Text('Go')).onPress(navigate('/go', undefined, undefined, view))),
  );
  act(() => (only(renderer, 'BloomButton').props.onPress as () => void)());
  expect(view).toHaveBeenCalledWith('/go', undefined, undefined);
});
