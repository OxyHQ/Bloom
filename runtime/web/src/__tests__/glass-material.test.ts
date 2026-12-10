// Glass is one material on the web, the bottom bar's: every glass surface (a glass button, a ButtonGroup's island, `.glass()`, `.blur()`, a
// menu) frosts what is behind it through the theme's material rule, as the bottom bar's capsule does. Only a flat material (a solid button,
// a card) is baked in the flow; a glass button was baked too (an opaque colour where the bar is frosted).

import { STYLESHEET } from '../styles.generated';

const css = STYLESHEET.replace(/\s+/g, ' ');

describe('the glass material', () => {
  it('is never baked: the baked body is a flat material’s alone', () => {
    const baked = [...css.matchAll(/([^{}]*)\{[^{}]*background-color:var\(--bl-backdrop\)/g)].map(
      (m) => m[1]!,
    );
    expect(baked.length).toBeGreaterThan(0);
    for (const selector of baked) {
      for (const one of selector.split(/,(?![^(]*\))/)) expect(one).toContain(':not(.bl-surface');
    }
    // The surfaces' own baked backdrop is gone with the second presentation.
    expect(css).not.toContain('--bl-own-backdrop');
  });

  it('frosts through the one material rule the bottom bar uses', () => {
    expect(css).toContain('.bl-material::before{');
    expect(css).toMatch(/\.bl-material::before\{[^}]*backdrop-filter:var\(--bloom-surface-filter/);
  });

  it('draws one backdrop for a group: its Buttons draw no layers of their own', () => {
    expect(css).toMatch(/\.bl-button-group>\.bl-button::before,[^{]*\{display:none\}/);
  });
});
