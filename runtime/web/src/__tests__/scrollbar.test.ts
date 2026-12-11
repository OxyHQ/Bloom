/** @jest-environment jsdom */
// The DOM's scrollbar is the platform's own, themed by CSS alone (page.css): every scroller gets a thin bar in the theme's faint
// text colour, the `.scrollbar` modifier is one attribute the stylesheet reads, and no script measures or draws a bar.

import { ScrollArea, VirtualList, m$scrollbar, mount } from '../index';
import { STYLESHEET } from '../styles.generated';

/** The scrollbar rules of the shipped stylesheet: from the first `@supports` on `scrollbar-color` to the end of its fallback. */
function scrollbarCss(): string {
  const start = STYLESHEET.indexOf('@supports (scrollbar-color: auto)');
  const fallback = STYLESHEET.indexOf('@supports not (scrollbar-color: auto)');
  expect(start).toBeGreaterThan(-1);
  expect(fallback).toBeGreaterThan(start);
  // The fallback block ends where the bottom toolbar's rules begin.
  const end = STYLESHEET.indexOf('.bl-bottom-toolbar,', fallback);
  expect(end).toBeGreaterThan(fallback);
  // Read as one run: the generator ends each top-level rule on its own line (`minify`).
  return STYLESHEET.slice(start, end).trim().replace(/\}\n/g, '}');
}

describe('the scrollbar stylesheet', () => {
  it('is the shipped CSS, as a golden', () => {
    expect(scrollbarCss().replace(/\}(?=[^}])/g, '}\n')).toMatchSnapshot();
  });

  it('puts the standard properties on every element at zero specificity, so a component rule can still change one', () => {
    const css = scrollbarCss();
    const standard = css.slice(0, css.indexOf('@supports not'));
    expect(standard).toContain(':where(*){scrollbar-width:thin;scrollbar-color:');
    // Zero specificity: nothing but `:where(*)` selects the universal rule.
    expect(standard).not.toMatch(/(^|\})\*\{/);
  });

  it('takes its colour from the theme, in light and dark and in a re-themed scope, and paints no colour of its own', () => {
    const css = scrollbarCss();
    // `--faint-foreground` is `textTertiary`, the colour the React kit's overlay bar drew in; it is a `light-dark()` variable, and
    // the rule is on every element, so a scope that redefines the variable re-reads it.
    expect(css).toContain('color-mix(in srgb,var(--faint-foreground) 50%,transparent)');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(/i);
  });

  it('draws nothing on a touch screen unless the scroller asks for `always`', () => {
    const css = scrollbarCss();
    expect(css).toContain(
      '@media(hover:none)and (pointer:coarse){:where(*){scrollbar-width:none}[data-scrollbar=always]{scrollbar-width:thin}}',
    );
  });

  it('gives a browser without `scrollbar-color` the same bar from `::-webkit-scrollbar`, and only that browser', () => {
    const css = scrollbarCss();
    const fallback = css.slice(css.indexOf('@supports not'));
    const standard = css.slice(0, css.indexOf('@supports not'));
    expect(standard).not.toContain('::-webkit-scrollbar');
    expect(fallback).toContain(':where(*)::-webkit-scrollbar-thumb');
    // Chromium and Firefox ignore the pseudo-elements once `scrollbar-width` is not `auto`, so the standard block must not be
    // read by a browser that lacks `scrollbar-color` (it would turn the pseudo-elements off): it is behind the same `@supports`.
    expect(fallback).not.toContain('scrollbar-width');
  });

  it('keeps no scrollbar rule of its own in a node rule that the page rule decides', () => {
    // The old `bl-scroll-area-bare` class is the attribute now: one place decides when a bar is hidden.
    expect(STYLESHEET).not.toContain('bl-scroll-area-bare');
  });
});

describe('the scrollbar modifier', () => {
  const host = () => {
    const e = document.createElement('div');
    document.body.appendChild(e);
    return e;
  };

  it.each(['never', 'hidden', 'hover', 'always', 'scroll'])(
    'lets a ScrollArea say `%s` as an attribute',
    (mode) => {
      const h = host();
      mount((() => m$scrollbar(ScrollArea(), mode)) as never, h);
      expect(h.querySelector('.bl-scroll-area')?.getAttribute('data-scrollbar')).toBe(mode);
    },
  );

  it('lets a VirtualList say it too, and leaves a list that does not alone', () => {
    const h = host();
    mount(
      (() =>
        m$scrollbar(
          VirtualList([], () => ScrollArea()),
          'hover',
        )) as never,
      h,
    );
    expect(h.querySelector('.bl-vlist')?.getAttribute('data-scrollbar')).toBe('hover');
    const plain = host();
    mount((() => VirtualList([], () => ScrollArea())) as never, plain);
    expect(plain.querySelector('.bl-vlist')?.hasAttribute('data-scrollbar')).toBe(false);
  });

  it('measures and draws nothing: no overlay track, no thumb, no scroll listener work', () => {
    const h = host();
    mount((() => ScrollArea()) as never, h);
    expect(
      h.querySelector('[data-bloom-scrollbar], [data-bloom-scrollbar-thumb], [role="scrollbar"]'),
    ).toBeNull();
  });
});
