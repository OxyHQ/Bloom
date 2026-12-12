// A framed shell's context column has the protected zone a pinned card has: the gutter it keeps from the window is its `--bl-frame-top` and
// `--bl-frame-bottom`, the edges every `[data-sticky]` view holds at, and the gutter above is veiled. Mention's rail search, sticky in that column,
// rose to the window's top (0) over the gutter, 8 above the main panel's toolbar, because the column published no zone and the sticky rule fell
// back to 0. The geometry itself (the head held at the gutter while the lifted column scrolls) is `ui/checks/shell-doc.mjs`'s, in a browser.

import { STYLESHEET } from '../styles.generated';

/** The declarations of the first rule whose selector is exactly `selector`, as a property -> value map. */
function rule(selector: string): Record<string, string> {
  const at = STYLESHEET.indexOf(`${selector}{`);
  expect(at).toBeGreaterThanOrEqual(0);
  const body = STYLESHEET.slice(at + selector.length + 1, STYLESHEET.indexOf('}', at));
  return Object.fromEntries(
    body
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
  );
}

it("publishes the context column's gutter as its frame's edges, which a sticky view holds at", () => {
  const zone = rule('[data-bl-id=app-shell-context-frame]');
  expect(zone['--bl-frame-top']).toBe('var(--bl-panel-gap)');
  expect(zone['--bl-frame-bottom']).toBe('var(--bl-panel-gap)');
  expect(rule('[data-sticky=top]').top).toBe('var(--bl-chrome-top, var(--bl-frame-top, 0px))');
  expect(rule('[data-sticky=bottom]').bottom).toBe(
    'var(--bl-chrome-bottom, var(--bl-frame-bottom, 0px))',
  );
});

it('veils the gutter above the zone with the page, taking no room', () => {
  const veil = rule('[data-bl-id=app-shell-context-frame]::before');
  expect(veil.position).toBe('sticky');
  expect(veil['inset-block-start']).toBe('0');
  expect(veil.height).toBe('var(--bl-frame-top)');
  expect(veil['margin-block-start']).toBe('calc(-1 * var(--bl-frame-top))');
  expect(veil.background).toBe('var(--background)');
});

it('keeps the zone only for a page whose shell draws the framed column', () => {
  expect(STYLESHEET).toMatch(
    /\/\*needs:app-shell-context-frame\*\/\[data-bl-id=app-shell-context-frame\]\{/,
  );
});
