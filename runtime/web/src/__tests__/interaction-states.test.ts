/** @jest-environment jsdom */
// Bloom's interaction states (`docs/interaction-states.mdx`): a surface takes the hover and press layer by its ROLE, as the original
// kit drew one only on some surfaces (a list row, a sidebar or settings row, a plain button, an engagement action, a composer's
// suggestion, a `.hoverHighlight()` stack, a view that asks with `.interactionStates(true)`); a view with only `.onPress` (a picture,
// an avatar, a story's ring, a logo, a count, a highlight, a media tile, a card), a link's view and a tab take none. The layer is one
// of the text colour in scope, the wash under a mouse and a stronger one while pressed, in the surface's own shape and never a shadow;
// a control inside it shows its own state and the surface stays as it is; the keyboard's ring is every pressable's. Pure CSS
// (`nodes.css`), from the spec's numbers.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Avatar,
  Button,
  Card,
  GroupedSectionItem,
  HStack,
  Image,
  ListItem,
  TabItem,
  TableCell,
  TableRow,
  Text,
  VStack,
  m$hoverHighlight,
  m$interactionStates,
  m$link,
  m$onPress,
  m$pressFade,
  m$role,
  m$style,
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

/** The surfaces, as the shared rule names them: the list inside its first `:is(…)`. */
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
      /:(?:is|where)\((\.bl-states,[^{]*?\.bl-button-plain:not\(:has\([^)]*\)\))\)/g,
    ),
  ].map((m) => m[1]);
  expect(lists.length).toBe(7);
  for (const list of lists) expect(list).toBe(surfaceList);
});

test('reduced motion also applies during a press and sidebar measurement never fades a second fill', () => {
  expect(nodes).toMatch(
    /@media \(prefers-reduced-motion: no-preference\) \{ :where\(\.bl-states,[^{]+\):active \{ transition: --bl-state var\(--motion-press\); \} \}/,
  );
  const sidebar = nodes.match(/\[data-bl-id="sidebar-item"\] \{ transition: ([^}]+) \}/);
  expect(sidebar?.[1]).toContain('--bl-state var(--motion-fade)');
  expect(sidebar?.[1]).not.toContain('background-color');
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
  // A `NavigationLink` is a link, no row: its press is its own small scale and fade (the look it had before the shared layer).
  expect(nodes).toMatch(/\.bl-nav-link:active \{ scale: 0\.98; opacity: 0\.85; \}/);
});

/**
 * The role → hover table (`docs/interaction-states.mdx`, measured against the original React Mention): what a pressable is decides
 * whether it takes the layer. A new pressable takes none until its role, or the view itself (`.interactionStates(true)`), says so.
 */
const press = () => undefined;
const ROLES: [role: string, build: () => unknown, hover: 'layer' | 'none'][] = [
  // A row: the original's list rows, "Who to follow", settings, a table's, lit in their tone.
  ['a ListItem with a press', () => m$onPress(ListItem('Nate'), press), 'layer'],
  ['a TableRow with a press', () => m$onPress(TableRow(TableCell('Row')), press), 'layer'],
  [
    'a custom row that asks (.interactionStates(true))',
    () => m$interactionStates(m$onPress(HStack(Text('Who to follow')), press), true),
    'layer',
  ],
  ['a .hoverHighlight() stack (a post)', () => m$hoverHighlight(VStack()), 'layer'],
  ['a plain Button', () => m$onPress(m$style(Button(Text('Show more')), 'plain'), press), 'layer'],
  [
    'a plain Button with a glyph and a label',
    () => m$onPress(m$style(Button(HStack(Text('★'), Text('Save'))), 'plain'), press),
    'layer',
  ],
  [
    'a plain Button that asks, around a picture (a notification row)',
    () =>
      m$interactionStates(
        m$onPress(m$style(Button(HStack(Avatar('/a.png'), Text('Nate liked'))), 'plain'), press),
        true,
      ),
    'layer',
  ],
  // No layer: React Native's `Pressable` drew nothing of its own.
  [
    'a stack with only .onPress (a logo, a count, a highlight, a card)',
    () => m$onPress(VStack(Text('1.2K Followers')), press),
    'none',
  ],
  [
    'a stack with .role(.link) (a profile count)',
    () => m$role(m$onPress(HStack(Text('Following')), press), 'link'),
    'none',
  ],
  [
    'a stack with .role(.button) (a story ring)',
    () => m$role(m$onPress(VStack(), press), 'button'),
    'none',
  ],
  [
    'a stack with .role(.image) (a media tile)',
    () => m$role(m$onPress(VStack(), press), 'image'),
    'none',
  ],
  ['an Image with .onPress', () => m$onPress(Image('/a.png', 'A'), press), 'none'],
  ['an Avatar with .onPress', () => m$onPress(Avatar('/a.png'), press), 'none'],
  // A plain Button that holds a picture is the picture's surface (a story's room tile, a media grid's cell): the app's port of a `Pressable`.
  [
    'a plain Button around an Image (a media cell)',
    () => m$onPress(m$style(Button(VStack(Image('/a.png', 'A'))), 'plain'), press),
    'none',
  ],
  [
    'a plain Button around an Avatar (a story room)',
    () => m$onPress(m$style(Button(VStack(Avatar('/a.png'), Text('Room'))), 'plain'), press),
    'none',
  ],
  [
    'a Card with .onPress (a feed, list or starter pack card)',
    () => m$onPress(Card(Text('Card')), press),
    'none',
  ],
  // The original kit's settings list rows (`GroupedSection`) had no hover, a press dim alone.
  [
    'a GroupedSectionItem with a press',
    () => m$onPress(GroupedSectionItem('Privacy'), press),
    'none',
  ],
  ['a Text with .onPress (a word)', () => m$onPress(Text('Show more'), press), 'none'],
  ['a tab (TabItem)', () => TabItem('all', 'All'), 'none'],
  [
    'a stack with .role(.tab)',
    () => m$role(m$onPress(VStack(Text('Following')), press), 'tab'),
    'none',
  ],
  [
    'a .pressFade() row (a trend)',
    () => m$pressFade(m$onPress(VStack(Text('Trend')), press)),
    'none',
  ],
  [
    'a ListItem that opts out',
    () => m$interactionStates(m$onPress(ListItem('Clip'), press), false),
    'none',
  ],
];

test('a surface takes the layer by its role: the role → hover table', () => {
  for (const [role, build, hover] of ROLES) {
    const e = draw(build);
    expect([role, isSurface(e) ? 'layer' : 'none']).toEqual([role, hover]);
    dispose?.();
    host?.remove();
  }
});

test('a view in a link takes no layer (a text link is underlined); the keyboard’s ring is every pressable’s', () => {
  // The sidebar's mark with an address: a view inside a link, its press the link's.
  const link = draw(() => m$link(m$onPress(VStack(Text('Home')), press), '/home'));
  expect(link.tagName).toBe('A');
  expect(isSurface(link.firstElementChild!)).toBe(false);
  dispose?.();
  host?.remove();
  // A row inside a link that asks for the layer keeps it (a sidebar row with an address).
  const row = draw(() =>
    m$link(m$interactionStates(m$onPress(HStack(Text('Home')), press), true), '/home'),
  );
  expect(isSurface(row.firstElementChild!)).toBe(true);
  dispose?.();
  host?.remove();
  expect(nodes).toMatch(
    /\.bl-pressable:focus-visible, \.bl-switch:focus-visible, \.bl-button:focus-visible \{ outline: 2px solid var\(--ring\);/,
  );
  expect(nodes).toMatch(
    /:is\(\.bl-tabitem, \.bl-composer-suggestion\):focus-visible \{ outline: 2px solid var\(--ring\);/,
  );
  // A plain `.onPress` view is still a pressable: the pointer and the ring.
  const plain = draw(() => m$onPress(VStack(), press));
  expect(plain.classList.contains('bl-pressable')).toBe(true);
  expect(plain.tabIndex).toBe(0);
});

test('the surfaces are a closed list, and only a role gives the opt-in class', () => {
  // A selector added to the shared rule is a new role: name it in the table above and here.
  expect(surfaces).toEqual([
    '.bl-states',
    '.bl-li-pressable',
    '.bl-hover-wash',
    '.bl-hover-wash-driven',
    '.bl-composer-suggestion',
    '.bl-button-plain:not(:has(.bl-image, .bl-avatar, .bl-video))',
  ]);
  // `.bl-states` is set by `.interactionStates(true)` and by a table's row with a press alone: a new node or modifier
  // that sets it is a new role, named here.
  const setters = readdirSync(src)
    .filter((f) => f.endsWith('.ts') && !f.includes('.generated.'))
    .filter((f) => /classList\.(add|toggle)\('bl-states'/.test(readFileSync(join(src, f), 'utf8')))
    .sort();
  expect(setters).toEqual(['modifiers.ts', 'table.ts']);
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
      /bl-states|bl-pressable|bl-li-pressable|bl-hover-wash|bl-link|bl-nav-link|bl-button-plain/.test(
        m[1]!,
      )
    )
      expect([m[1]!.trim().slice(0, 80), /border-radius|corner-shape/.test(m[2]!)]).toEqual([
        m[1]!.trim().slice(0, 80),
        false,
      ]);
});

test('a picture and a tab carry no layer; a surface’s tone is its kind’s, as the original kit drew it', () => {
  // A picture, a tab and a plain pressable are no surface (the table above): the list names no such class.
  for (const name of [
    '.bl-pressable',
    '.bl-avatar',
    '.bl-image',
    '.bl-tabitem',
    '.bl-link',
    '.bl-nav-link',
  ])
    expect([
      name,
      surfaces.some((s) => s === name || s.startsWith(`${name}:`) || s.startsWith(`${name}[`)),
    ]).toEqual([name, false]);
  // A list row's hover is its selected fill (`list-style.ts`), a sidebar row's the popover, a plain button its ink at 13%, an
  // engagement action its tone's colour at 13%.
  expect(nodes).toMatch(/\.bl-li-pressable \{ --bl-hover: var\(--bl-li-selected\);/);
  expect(nodes).toMatch(/\[data-bl-id="sidebar-item"\] \{ --bl-hover: var\(--popover\);/);
  expect(nodes).toMatch(
    /\[data-bl-id="sidebar-item"\]\[aria-selected="true"\], \[data-bl-id="sidebar-item"\]\[aria-current="page"\] \{ --bl-hover: transparent; \}/,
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
