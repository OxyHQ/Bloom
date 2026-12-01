/**
 * `@Environment(\.contentInsets)` compiled from `.bloom`: outside a Bloom `Screen`, the safe
 * area alone (`leading`/`trailing` for left/right), read by the view. The screen's chrome is
 * the runtime's own test (`bloom-language/src/__tests__/content-insets.test.tsx`).
 */
import { toElement } from '@oxy.so/bloom-language';
import { createElement } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import TestRenderer, { act } from 'react-test-renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Required, not imported: see bloom.cost.test.tsx.
const { CaptionClearance } = require('./packages/format-app/Sources/App/ContentInsets.bloom') as {
  CaptionClearance: () => Parameters<typeof toElement>[0];
};

it('is the safe area outside a screen', () => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      createElement(
        SafeAreaInsetsContext.Provider,
        { value: { top: 47, left: 6, bottom: 34, right: 12 } },
        toElement(CaptionClearance()),
      ),
    );
  });
  const text = r.root
    .findAll((node) => typeof node.type === 'string' && typeof node.props.children === 'string')
    .map((node) => node.props.children)
    .join('');
  expect(text).toBe('bottom 42 leading 6');
});
