/** @jest-environment jsdom */
// A column's child is never wider than the column, as Compose's constraints never let one past its parent. Under a start, centre or end
// alignment a child is as wide as its content, and a line that does not wrap (`.lines(1)`, a row holding one) made it as wide as that
// line: Watch's and Clips' suggestion rows ran past the context panel beside the video. jsdom lays nothing out, so the rule is read from
// the stylesheet the runtime injects.

import { STYLESHEET } from '../styles.generated';

describe("a column's children", () => {
  test('are held to the column, with no specificity of their own, an action bar bleeding past it on purpose', () => {
    const rule =
      /:where\(\.bl-v,\s*\.bl-z,\s*\.bl-card\)\s*>\s*:where\(:not\(\.bl-actionbar\)\)\s*\{\s*max-width:\s*100%;?\s*\}/;
    expect(STYLESHEET).toMatch(rule);
  });

  test("a component's own max-width still wins over it", () => {
    // `:where` weighs nothing: a class rule of a component (`.bl-video-preview`'s 200) is not overridden.
    expect(STYLESHEET).toMatch(/\.bl-video-preview\{[^}]*max-width:200px/);
  });
});
