/** @jest-environment jsdom */
// A media card's hover (`.mediaCardHover()`, `docs/interaction-states.mdx`, YouTube's on the desktop): under a mouse a soft fill in
// the theme's `muted` behind the whole card, bleeding the space scale's `sm` past its box on every side as the card's own outline, so
// nothing in the card moves; its corner is the card's plus the bleed (concentric), the corner scale's `xs` when it has none. Pure CSS
// (`nodes.css`): jsdom lays nothing out, so the guard reads the rules: the hover changes colours only, never a box.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Image, Text, VStack, m$corner, m$mediaCardHover, m$onPress, mount } from '../index';
import { STYLESHEET } from '../styles.generated';

const src = join(__dirname, '..');
const spec = JSON.parse(
  readFileSync(join(src, '..', '..', '..', 'compiler', 'spec', 'language.json'), 'utf8'),
);
const nodes = readFileSync(join(src, 'nodes.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ');

/** Every rule whose selector names the media card, as `[selector, body]`. */
const rules = [...nodes.matchAll(/([^{}]*\.bl-media-card[^{}]*)\{([^}]*)\}/g)].map(
  (m) => [m[1]!.trim(), m[2]!.trim()] as const,
);
const rule = (selector: string) => rules.find(([s]) => s === selector)?.[1] ?? '';
const declarations = (body: string) =>
  Object.fromEntries(
    body
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
  );

/** The properties that move or size a box: none of them may change on hover. */
const GEOMETRY =
  /^(width|height|min-|max-|margin|padding|inset|top|right|bottom|left|border-width|border$|border-(top|right|bottom|left)(-width)?$|outline-width|outline-offset|transform|translate|scale|zoom|flex|gap|position|display|font-size|line-height|border-radius)/;

let dispose: (() => void) | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  dispose?.();
  host?.remove();
});

test('the bleed is the card’s own outline, the spec’s `sm` wide, at rest transparent; the corner the spec’s `xs`', () => {
  const rest = declarations(rule('.bl-media-card'));
  expect(rest['--bl-media-bleed']).toBe(`${spec.scales.space.sm}px`);
  expect(rest.outline).toBe('var(--bl-media-bleed) solid transparent');
  expect(rest['outline-offset']).toBe('0px');
  // Concentric: an outline follows the border box's corner outward, so the bleed's radius is the card's plus the bleed; a card with no
  // corner of its own takes `xs` (12 outside), a `.corner(…)` (an inline radius) wins over this `:where` rule.
  expect(declarations(rule(':where(.bl-media-card)'))['border-radius']).toBe(
    `${spec.scales.corner.xs}px`,
  );
  expect(spec.scales.corner.xs + spec.scales.space.sm).toBe(12);
  // It fades on the `fade` motion, and at once with reduced motion.
  expect(rest.transition).toContain('outline-color var(--motion-fade)');
  expect(rest.transition).toContain('background-color var(--motion-fade)');
  expect(nodes).toMatch(
    /@media \(prefers-reduced-motion: reduce\) \{ \.bl-media-card \{ transition: none; \} \}/,
  );
});

test('the hover is a pointer’s and changes colours only: no box moves, nothing is a shadow', () => {
  expect(nodes).toMatch(
    /@media \(hover: hover\) \{ [^@]*:root \.bl-media-card:hover:not\(:focus-visible\) \{/,
  );
  const hover = declarations(rule(':root .bl-media-card:hover:not(:focus-visible)'));
  expect(hover['background-color']).toBe('var(--muted)');
  expect(hover['--bl-fill']).toBe('var(--muted)');
  // The same width as at rest: only the colour changes (the shorthand restates the style after a click's `outline: none`).
  expect(hover.outline).toBe('var(--bl-media-bleed) solid var(--muted)');
  for (const [, body] of rules)
    for (const property of Object.keys(declarations(body))) {
      if (property === 'outline') continue;
      if (rules.find(([s]) => s === '.bl-media-card')?.[1] === body) continue;
      if (property === 'border-radius' && body === rule(':where(.bl-media-card)')) continue;
      expect([property, GEOMETRY.test(property)]).toEqual([property, false]);
    }
  for (const [, body] of rules) expect(body).not.toMatch(/box-shadow|z-index/);
});

test('`.mediaCardHover()` marks the card, `(false)` takes it away; the stylesheet ships the rule', () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(
    (() =>
      m$mediaCardHover(
        m$onPress(
          m$corner(VStack(Image('/poster.jpg', 'A video'), Text('A video')), 'xs'),
          () => undefined,
        ),
      )) as never,
    host,
  );
  const card = host.firstElementChild as HTMLElement;
  expect(card.classList.contains('bl-media-card')).toBe(true);
  // Not a surface of the shared layer: the media card's hover is its own, never a layer over the picture.
  expect(card.classList.contains('bl-states')).toBe(false);
  dispose();
  dispose = mount((() => m$mediaCardHover(VStack(), false)) as never, host);
  expect((host.lastElementChild as HTMLElement).classList.contains('bl-media-card')).toBe(false);
  expect(STYLESHEET.replace(/\s+/g, ' ')).toContain('.bl-media-card');
});
