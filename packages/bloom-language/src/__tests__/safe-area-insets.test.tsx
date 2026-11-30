import { createElement } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import TestRenderer, { act } from 'react-test-renderer';

import { type SafeAreaEdgeInsets, useSafeAreaEdgeInsets } from '../safe-area-insets';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Reader(props: { out: SafeAreaEdgeInsets[] }) {
  props.out.push(useSafeAreaEdgeInsets());
  return null;
}

it('reads the device insets as EdgeInsets, the same object while they hold', () => {
  const out: SafeAreaEdgeInsets[] = [];
  const insets = { top: 47, left: 0, bottom: 34, right: 12 };
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      createElement(
        SafeAreaInsetsContext.Provider,
        { value: insets },
        createElement(Reader, { out }),
      ),
    );
  });
  expect(out[0]).toEqual({ top: 47, leading: 0, bottom: 34, trailing: 12 });
  act(() => {
    r.update(
      createElement(
        SafeAreaInsetsContext.Provider,
        { value: { ...insets } },
        createElement(Reader, { out }),
      ),
    );
  });
  expect(out[1]).toBe(out[0]);
});

it('is zero outside a SafeAreaProvider', () => {
  const out: SafeAreaEdgeInsets[] = [];
  act(() => {
    TestRenderer.create(createElement(Reader, { out }));
  });
  expect(out[0]).toEqual({ top: 0, leading: 0, bottom: 0, trailing: 0 });
});
