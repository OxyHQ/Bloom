// `.animation(motion)` on the DOM plays a view's corners with its box (`nodes.css`' `.bl-animated`): a card that rounds as it shrinks
// (a carousel's drum) transitions its `border-radius` over the motion, as SwiftUI animates its clip shape and Android its layer's.

import { STYLESHEET } from '../styles.generated';

test('an animated view transitions its corners with its box', () => {
  const rules =
    STYLESHEET.match(/\.bl-animated(?:\.bl-animates-colors)?\{[^}]*transition-property:[^;}]*/g) ??
    [];
  expect(rules.length).toBe(2);
  for (const rule of rules) {
    expect(rule).toContain('border-radius');
    expect(rule).toContain('scale');
    expect(rule).toContain('transform');
  }
});
