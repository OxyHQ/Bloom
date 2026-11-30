/**
 * `@Environment(\.safeAreaInsets)` compiled from `.bloom`: the provider's insets, as
 * `EdgeInsets` (`leading`/`trailing` for left/right), read by the view.
 */
import { toElement } from '@oxy.so/bloom-language';
import { createElement } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import TestRenderer, { act } from 'react-test-renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Required, not imported: see bloom.cost.test.tsx.
const { InsetBadge } = require('./packages/format-app/Sources/App/SafeAreaInsets.bloom') as {
  InsetBadge: () => Parameters<typeof toElement>[0];
};

it("reads the device's insets", () => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      createElement(
        SafeAreaInsetsContext.Provider,
        { value: { top: 47, left: 0, bottom: 34, right: 12 } },
        toElement(InsetBadge()),
      ),
    );
  });
  const text = r.root
    .findAll((node) => typeof node.type === 'string' && typeof node.props.children === 'string')
    .map((node) => node.props.children)
    .join('');
  expect(text).toBe('top 55 trailing 12');
});
