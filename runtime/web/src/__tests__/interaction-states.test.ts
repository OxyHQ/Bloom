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
  m$role,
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
      /:(?:is|where)\((\.bl-pressable:not\([^{]*?\.bl-nav-link > :not\([^)]*\))\)/g,
    ),
  ].map((m) => m[1]);
  expect(lists.length).toBe(7);
  for (const list of lists) expect(list).toBe(surfaceList);
});

test('a hover is a pointer’s, a press is stronger, and a control inside keeps them both its own', () => {
  const hover =
    /@media \(hover: hover\) \{ :is\([^{]*\):hover:not\(\[aria-disabled="true"\], :has\(:is\([^{]*\):hover\)\) \{ --bl-state: var\(--bl-hover, var\(--wash\)\); \} \}/;
  expect(nodes).toMatch(hover);
  const press =
    /:is\([^{]*\):not\(\.bl-fade\):active:not\(\[aria-disabled="true"\], :has\(:is\([^{]*\):active\)\) \{ --bl-state: var\(--bl-pressed, var\(--wash-pressed\)\); \}/;
  expect(nodes).toMatch(press);
  // The controls a press resolves to (`inner-press.ts`) are the ones the states step aside for.
  for (const control of [
    'button',
    'a[href]',
    '[role="button"]',
    '[role="link"]',
    '[role="tab"]',
    '[role="switch"]',
    // A pressable with a role of its own (an avatar is an image) is a control too.
    '.bl-pressable',
  ])
    expect(nodes).toContain(`${control},`);
  expect(nodes).toMatch(
    /\.bl-hover-wash-driven\[data-bl-washed\] \{ --bl-state: var\(--bl-hover, var\(--wash\)\); \}/,
  );
});

test('the layer is a fill, never a shadow, and the old per-node hovers are gone', () => {
  const start = nodes.indexOf('@property --bl-state');
  const end = nodes.indexOf('.bl-button-plain { --bl-hover');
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
    ['a .hoverHighlight() stack', () => m$hoverHighlight(VStack())],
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
  // A tab takes no layer (the owner's rule): its selection is its state; the keyboard's ring stays.
  expect(isSurface(draw(() => TabItem('all', 'All')))).toBe(false);
  dispose?.();
  host?.remove();
  expect(isSurface(draw(() => m$role(m$onPress(VStack(Text('Following')), press), 'tab')))).toBe(
    false,
  );
  dispose?.();
  host?.remove();
  expect(nodes).toMatch(
    /:is\(\.bl-tabitem, \.bl-composer-suggestion\):focus-visible \{ outline: 2px solid var\(--ring\);/,
  );
  // `.pressFade()` is `TouchableOpacity`: the fade is its whole feedback (the original's trend rows).
  expect(isSurface(draw(() => m$pressFade(m$onPress(VStack(Text('Trend')), press))))).toBe(false);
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

test('the layer has its surface’s own shape: it is the surface’s background, or its fill’s `::before` that inherits its corner', () => {
  // A layer whose radius could differ from its element's fails: the shared rule paints only the surface's own background image (its corner
  // and bounds by construction), never a box, an inset, a size, a position or a radius of its own.
  const layer = /:is\([^{]*\):not\(\.bl-no-states\) \{ ([^}]*) \}/.exec(nodes)![1]!;
  expect(layer).toBe('background-image: linear-gradient(var(--bl-state), var(--bl-state));');
  const before =
    /:is\(\.bl-material, \.bl-glass\):is\([^{]*\):not\(\.bl-no-states\)::before \{ ([^}]*) \}/.exec(
      nodes,
    )![1]!;
  expect(before).not.toMatch(/radius|inset|width|height|background-(size|position|clip)/);
  for (const fill of ['.bl-material::before', '.bl-glass::before, .bl-glass::after']) {
    const at = nodes.indexOf(`${fill} {`);
    expect(at).toBeGreaterThan(0);
    expect(nodes.slice(at, nodes.indexOf('}', at))).toContain('border-radius: inherit;');
  }
  // No surface rule moves its own corner on a hover or a press: the layer and the surface keep one shape in every state.
  for (const m of nodes.matchAll(/([^{}]*:(?:hover|active)[^{}]*)\{([^}]*)\}/g))
    if (
      /bl-pressable|bl-li-pressable|bl-hover-wash|bl-link|bl-nav-link|bl-button-plain/.test(m[1]!)
    )
      expect([m[1]!.trim().slice(0, 80), /border-radius|corner-shape/.test(m[2]!)]).toEqual([
        m[1]!.trim().slice(0, 80),
        false,
      ]);
});

test('a picture and a tab carry no layer; a surface’s tone is its kind’s, as the original kit drew it', () => {
  // An avatar's box is square around its disc: a layer there would show square corners, and the picture covers it anyway.
  expect(surfaceList).toMatch(/\.bl-pressable:not\([^)]*\.bl-avatar/);
  expect(surfaceList).not.toContain('.bl-tabitem');
  expect(surfaceList).toMatch(/\.bl-pressable:not\([^)]*\[role="tab"\]/);
  // A list row's hover is its selected fill (`list-style.ts`), a sidebar row's the popover, a plain button its ink at 13%, an
  // engagement action its tone's colour at 13%.
  expect(nodes).toMatch(/\.bl-li-pressable \{ --bl-hover: var\(--bl-li-selected\);/);
  expect(nodes).toMatch(/\[data-bl-id="sidebar-item"\] \{ --bl-hover: var\(--popover\);/);
  expect(nodes).toMatch(
    /\[data-bl-id="sidebar-item"\]\[aria-selected="true"\] \{ --bl-hover: transparent; \}/,
  );
  expect(nodes).toMatch(
    /\.bl-button-plain \{ --bl-hover: color-mix\(in srgb, currentColor 13%, transparent\);/,
  );
  expect(nodes).toMatch(
    /\.bl-action \{ --bl-hover: color-mix\(in srgb, var\(--bl-action-tone, currentColor\) 13%, transparent\);/,
  );
  // Not inherited: a row's tone never reaches a control inside it.
  for (const name of ['--bl-hover', '--bl-pressed'])
    expect(nodes).toMatch(new RegExp(`@property ${name} \\{ syntax: "\\*"; inherits: false; \\}`));
});
