/** @jest-environment jsdom */
// Bloom's interaction states (`docs/interaction-states.mdx`): every pressable surface takes one layer of the text colour in scope, the wash
// under a mouse and a stronger one while pressed, in its own shape and never as a shadow; a control inside it shows its own state and the
// surface stays as it is; `.interactionStates(false)` takes the layer away and keeps the keyboard's ring. Pure CSS (`nodes.css`), from the
// spec's numbers.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Card,
  GroupedSectionItem,
  ListItem,
  TabItem,
  Text,
  VStack,
  m$hoverHighlight,
  m$interactionStates,
  m$link,
  m$onPress,
  m$pressFade,
  mount,
} from '../index';
import { STYLESHEET } from '../styles.generated';

const src = join(__dirname, '..');
const css = (file: string) =>
  readFileSync(join(src, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\( /g, '(')
    .replace(/ \)/g, ')');
const spec = JSON.parse(
  readFileSync(join(src, '..', '..', '..', 'compiler', 'spec', 'language.json'), 'utf8'),
);
const nodes = css('nodes.css');

/** The pressable surfaces, as the shared rule names them: the list inside its first `:is(…)`. */
const surfaceList = (() => {
  const rule =
    /:is\(([^{]*?)\):not\(\.bl-no-states\) \{ background-image: linear-gradient\(var\(--bl-state\), var\(--bl-state\)\); \}/.exec(
      nodes,
    );
  if (!rule) throw new Error('nodes.css has no shared state layer');
  return rule[1]!;
})();
/** Each surface's selector on its own (jsdom matches no combinator inside `:is`). */
const surfaces = surfaceList.split(/,(?![^(]*\))/).map((s) => s.trim());
const isSurface = (e: Element) =>
  !e.classList.contains('bl-no-states') && surfaces.some((s) => e.matches(s));

let dispose: (() => void) | undefined;
let host: HTMLElement | undefined;
function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.firstElementChild as HTMLElement;
}
afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

test('the layers are the theme’s text colour at the spec’s numbers, eased on its motions', () => {
  const sheet = STYLESHEET.replace(/\s+/g, ' ');
  expect(sheet).toContain(
    `--wash:color-mix(in srgb, var(--foreground) ${spec.glass.wash * 100}%, transparent)`,
  );
  expect(sheet).toContain(
    `--wash-pressed:color-mix(in srgb, var(--foreground) ${spec.glass.washPressed * 100}%, transparent)`,
  );
  expect(spec.glass.washPressed).toBeGreaterThan(spec.glass.wash);
  for (const name of ['fade', 'press']) {
    const { duration, easing } = spec.motion[name];
    expect(sheet).toContain(
      `--motion-${name}:${duration}ms cubic-bezier(${spec.easing[easing].join(',')})`,
    );
  }
  // A registered colour that no element inherits: a row's state never paints the controls inside it.
  expect(nodes).toMatch(
    /@property --bl-state \{ syntax: "<color>"; inherits: false; initial-value: transparent; \}/,
  );
});

test('one list of surfaces for every rule: the layer, its material form, its easing, the hover and the press', () => {
  const lists = [
    ...nodes.matchAll(
      /:(?:is|where)\((\.bl-pressable:not\(\.bl-text\),[^{]*?\.bl-nav-link > :not\(\.bl-text\))\)/g,
    ),
  ].map((m) => m[1]);
  expect(lists.length).toBe(7);
  for (const list of lists) expect(list).toBe(surfaceList);
});

test('a hover is a pointer’s, a press is stronger, and a control inside keeps them both its own', () => {
  const hover =
    /@media \(hover: hover\) \{ :is\([^{]*\):hover:not\(\[aria-disabled="true"\], :has\(:is\([^{]*\):hover\)\) \{ --bl-state: var\(--wash\); \} \}/;
  expect(nodes).toMatch(hover);
  const press =
    /:is\([^{]*\):not\(\.bl-fade\):active:not\(\[aria-disabled="true"\], :has\(:is\([^{]*\):active\)\) \{ --bl-state: var\(--wash-pressed\); \}/;
  expect(nodes).toMatch(press);
  // The controls a press resolves to (`inner-press.ts`) are the ones the states step aside for.
  for (const control of [
    'button',
    'a[href]',
    '[role="button"]',
    '[role="link"]',
    '[role="tab"]',
    '[role="switch"]',
  ])
    expect(nodes).toContain(`${control},`);
  expect(nodes).toMatch(
    /\.bl-hover-wash-driven\[data-bl-washed\] \{ --bl-state: var\(--wash\); \}/,
  );
});

test('the layer is a fill, never a shadow, and the old per-node hovers are gone', () => {
  const start = nodes.indexOf('@property --bl-state');
  const end = nodes.indexOf(':is(.bl-tabitem, .bl-composer-suggestion):focus-visible');
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  expect(nodes.slice(start, end)).not.toContain('box-shadow');
  expect(nodes).not.toContain('inset 0 0 0 100vmax var(--wash)');
  expect(nodes).not.toMatch(/\.bl-li-pressable:active/);
  expect(css('table.css')).not.toMatch(/\.bl-pressable:is\(:hover/);
  expect(nodes).not.toMatch(/\.bl-nav-link:active/);
});

test('every pressable node is a surface; a text, a Button and an opted-out view are not', () => {
  const press = () => undefined;
  const pressables: [string, () => unknown][] = [
    ['a stack with .onPress', () => m$onPress(VStack(Text('Who to follow')), press)],
    ['a Card with .onPress', () => m$onPress(Card(Text('Card')), press)],
    ['a ListItem with .onPress', () => m$onPress(ListItem('Nate'), press)],
    ['a GroupedSectionItem with .onPress', () => m$onPress(GroupedSectionItem('Privacy'), press)],
    ['a tab', () => TabItem('all', 'All')],
    ['a .hoverHighlight() stack', () => m$hoverHighlight(VStack())],
    ['a .pressFade() row', () => m$pressFade(m$onPress(VStack(Text('Trend')), press))],
  ];
  for (const [name, build] of pressables) {
    const e = draw(build);
    expect([name, isSurface(e)]).toEqual([name, true]);
    dispose?.();
    host?.remove();
  }
  // A view inside a link: the view is the surface (the anchor takes no room).
  const link = draw(() => m$link(m$onPress(VStack(Text('Home')), press), '/home'));
  expect(link.tagName).toBe('A');
  expect(isSurface(link.firstElementChild!)).toBe(true);
  dispose?.();
  host?.remove();
  // A word with a press is a word, not a surface; a view that opts out keeps the ring and loses the layer.
  expect(isSurface(draw(() => m$onPress(Text('Show more'), press)))).toBe(false);
  dispose?.();
  host?.remove();
  const tile = draw(() => m$interactionStates(m$onPress(VStack(), press), false));
  expect(tile.classList.contains('bl-pressable')).toBe(true);
  expect(isSurface(tile)).toBe(false);
  expect(nodes).toMatch(
    /\.bl-pressable:focus-visible, \.bl-switch:focus-visible, \.bl-button:focus-visible \{ outline: 2px solid var\(--ring\);/,
  );
});

/** Pressable markers that are a picture, not a surface: the picture covers any layer (a hover card's avatar, its name's press again). */
const PICTURES = new Set(['bl-user-card-pressable']);

test('every class the runtime marks a press with is a surface', () => {
  // A new pressable marker (`bl-…-pressable`) added anywhere in the runtime must join the shared states, or be named a picture here.
  const markers = new Set<string>();
  for (const file of readdirSync(src).filter(
    (f) => f.endsWith('.ts') && !f.includes('.generated.'),
  ))
    for (const m of readFileSync(join(src, file), 'utf8').matchAll(/'(bl-[a-z-]*pressable)'/g))
      markers.add(m[1]!);
  expect(markers.size).toBeGreaterThan(1);
  for (const marker of markers)
    if (!PICTURES.has(marker))
      expect([marker, surfaceList.includes(`.${marker}`)]).toEqual([marker, true]);
});
