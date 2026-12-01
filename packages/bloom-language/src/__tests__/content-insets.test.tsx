import { createElement } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import TestRenderer, { act } from 'react-test-renderer';

import { useContentEdgeInsets } from '../content-insets';
import type { SafeAreaEdgeInsets } from '../safe-area-insets';

// Bloom `Screen`'s insets, as `@oxy.so/bloom/screen`'s `useScreenInsets` reads them (its own
// test is Bloom's): `null` outside a screen.
let screen: { top: number; bottom: number } | null = null;
jest.mock('@oxy.so/bloom/screen', () => ({ useScreenInsets: () => screen }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Reader(props: { out: SafeAreaEdgeInsets[] }) {
  props.out.push(useContentEdgeInsets());
  return null;
}

const device = { top: 47, left: 0, bottom: 34, right: 12 };
const drawn = (out: SafeAreaEdgeInsets[]) =>
  createElement(SafeAreaInsetsContext.Provider, { value: device }, createElement(Reader, { out }));

it("is the screen's chrome over its content, the safe area's sides beside it", () => {
  screen = { top: 112, bottom: 96 };
  const out: SafeAreaEdgeInsets[] = [];
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(drawn(out));
  });
  expect(out[0]).toEqual({ top: 112, leading: 0, bottom: 96, trailing: 12 });
  screen = { top: 112, bottom: 96 };
  act(() => {
    r.update(drawn(out));
  });
  expect(out[1]).toBe(out[0]);
});

it('never reads less than the safe area (a screen with no header)', () => {
  screen = { top: 0, bottom: 96 };
  const out: SafeAreaEdgeInsets[] = [];
  act(() => {
    TestRenderer.create(drawn(out));
  });
  expect(out[0]).toEqual({ top: 47, leading: 0, bottom: 96, trailing: 12 });
});

it('is the safe area outside a screen, as \\.safeAreaInsets', () => {
  screen = null;
  const out: SafeAreaEdgeInsets[] = [];
  act(() => {
    TestRenderer.create(drawn(out));
  });
  expect(out[0]).toEqual({ top: 47, leading: 0, bottom: 34, trailing: 12 });
});
