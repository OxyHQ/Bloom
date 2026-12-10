/** @jest-environment jsdom */
// The shell's footer (the sign-in banner at the foot of the main panel) is ONE mechanism for Mention and Gemies: the panel's bottom toolbar (`.bottomToolbar(…, { placement: "overlay", scope: "panel", … })`),
// the original's panel `bottomBar` (the route Screen's bottom bar). jsdom cannot measure layout, so these assert the structure the page is built with and the rules of the stylesheet that decide
// where it is held, number by number against the original (`src/screen/ScreenBase.tsx`): what is asserted here is checked in a browser by `ui/checks/shell-deck.mjs`.
import { ScrollView, Text, VStack, m$bottomToolbar } from '../index';

const read = (...parts: string[]) =>
  require('node:fs').readFileSync(require('node:path').join(__dirname, ...parts), 'utf8') as string;
const sheet = read('..', 'nodes.css');
const rule = (selector: string) => {
  // a rule that starts a line (not the end of a longer selector)
  const at = sheet.indexOf('\n' + selector + ' {') + 1;
  expect(at).toBeGreaterThan(0);
  return sheet.slice(at, sheet.indexOf('}', at));
};

test('the panel toolbar is one host: the screens in a viewport, the toolbar after it, its options as data the rules read', () => {
  const screens = VStack(ScrollView(Text('Posts')));
  const host = m$bottomToolbar(screens, Text('Banner'), {
    placement: 'overlay',
    scrollEdge: 'none',
    foot: 'bleed',
    scope: 'panel',
  });
  expect([...host.children].map((c) => c.className)).toEqual([
    'bl-bottom-toolbar-viewport',
    'bl-screen-bottom-toolbar',
  ]);
  expect(host.querySelector('.bl-bottom-toolbar-viewport')?.contains(screens)).toBe(true);
  expect(host.dataset.bottomToolbarPlacement).toBe('overlay');
  expect(host.dataset.bottomToolbarScrollEdge).toBe('none');
  expect(host.dataset.bottomToolbarFoot).toBe('bleed');
  expect(host.dataset.bottomToolbarScope).toBe('panel');
  // the language's own parameter is `foot`, as Android's host reads it: no second spelling of the same thing
  expect(host.dataset.bottomToolbarPadding).toBeUndefined();
  expect(sheet).not.toContain('data-bottom-toolbar-padding');
});

test('a toolbar of a screen is the same host without the panel options', () => {
  const host = m$bottomToolbar(VStack(Text('Thread')), Text('Reply'), { placement: 'overlay' });
  expect(host.dataset.bottomToolbarFoot).toBeUndefined();
  expect(host.dataset.bottomToolbarScope).toBeUndefined();
  expect(host.dataset.bottomToolbarScrollEdge).toBe('auto');
});

test("in every host the toolbar is the column's last row, sticky at the foot of what scrolls the screen, and the content ends where it starts", () => {
  // the host is a column: the viewport (the screens) and the toolbar after it, each as tall as it is
  expect(rule('.bl-bottom-toolbar-screen')).toMatch(
    /position: relative;\s*display: flex;\s*flex-direction: column;/,
  );
  expect(rule('.bl-bottom-toolbar-viewport')).toMatch(/flex: 1 0 auto;/);
  // the bar: sticky at the foot (the frame's gap in the document, 0 in a bounded pane), with no z-index (it is after the content, which is its own stacking context)
  const bar = rule('.bl-screen-bottom-toolbar');
  expect(bar).toMatch(
    /position: sticky;\s*inset-block-end: var\(--bl-frame-bottom, 0px\);\s*flex: none;/,
  );
  expect(bar).not.toContain('z-index');
  // a banner that pads its own foot (the original's `paddingBottom: max(20, inset)`): the host adds none
  expect(
    rule('.bl-bottom-toolbar-screen[data-bottom-toolbar-foot="bleed"] > .bl-screen-bottom-toolbar'),
  ).toContain('padding-bottom: 0;');
  // nothing keeps room for the bar: no clearance, no padding by its measured height, in any host
  expect(sheet).not.toContain('--bl-bottom-clearance');
  expect(read('..', 'styles.generated.ts')).not.toContain('--bl-bottom-clearance');
  expect(sheet).not.toMatch(/padding-block-end: calc\(var\(--bl-reading-bottom/);
  // its fade goes out as the end of the scroll comes, on whatever scrolls the screen
  expect(read('..', 'styles.generated.ts')).toMatch(
    /animation-timeline:scroll\(nearest block\);animation-range:calc\(100% - 72px\) 100%/,
  );
});

test("the shell draws the footer through ONE view with no bounded fork, and the same options Android draws a screen's footer with", () => {
  const shell = read('..', '..', '..', '..', 'ui', 'Sources', 'AppShell', 'AppShell.bloom');
  const main = shell.slice(
    shell.indexOf('struct ShellMain'),
    shell.indexOf('public struct AppShell'),
  );
  // the view has no layout parameter: where the toolbar is held is the page's rule, not an `if bounded`
  expect(main).not.toMatch(/\bbounded\b/);
  expect(main).not.toMatch(/\.sticky\(/);
  // one toolbar per shape: the footer with the screen's action, the footer alone, the action alone
  expect(main.match(/\.bottomToolbar\(/g)).toHaveLength(3);
  // the footer is the panel's bottom bar (the original's `bottomBar` slot) unless the app says it is a strip
  expect(
    main.match(
      /\{ placement: "overlay", foot: "bleed", scope: "panel", role: footerBar \? "bar" : "toolbar" \}/g,
    ),
  ).toHaveLength(2);
  // the footer opts out of no edge: what runs under the banner is faded by its layer like under any overlay bottom toolbar; only the action alone draws none
  expect(main.match(/scrollEdge: "none"/g)).toHaveLength(1);
  // every place the shell draws the main panel goes through it: no `footer` is placed by hand
  expect(shell).not.toMatch(/footer\s*\.\s*frame\(/);
  expect(shell).not.toMatch(/ShellMain\([^)]*bounded:/);
  expect(
    shell.match(/ShellMain\(main: screen, footer: footer, footerBar: footerBar, /g)!.length,
  ).toBeGreaterThanOrEqual(6);
  // the main screen fills what holds it, so the toolbar is at the panel's foot whatever the screen has yet
  expect(shell).toMatch(
    /@State private var kept: View = VStack\(spacing: \.none\) \{ main \}\.grow\(\)\./,
  );
});

test("the screen's bottom bar (`role: \"bar\"`) reserves what the original's slot does: the band, the 96 of fade above it and the page's 16 of clearance", () => {
  const host = m$bottomToolbar(VStack(Text('Posts')), Text('Banner'), {
    placement: 'overlay',
    foot: 'bleed',
    scope: 'panel',
    role: 'bar',
  });
  expect(host.dataset.bottomToolbarRole).toBe('bar');
  expect(
    m$bottomToolbar(VStack(Text('Posts')), Text('Strip'), { placement: 'overlay', role: 'toolbar' })
      .dataset.bottomToolbarRole,
  ).toBeUndefined();
  // the reservation is the toolbar's own box, so its measured height (`--bl-reading-bottom`) is the content's inset; an empty bar (a session resolving) reserves nothing
  const bar = rule(
    '.bl-bottom-toolbar-screen[data-bottom-toolbar-role="bar"] > .bl-screen-bottom-toolbar:not(:empty)',
  );
  expect(bar).toContain('--bl-bar-reserve: 112px;');
  expect(bar).toContain('padding-top: var(--bl-bar-reserve);');
  // the room takes no presses (what scrolls under it does); the band does
  expect(bar).toContain('pointer-events: none;');
  expect(sheet).toMatch(
    /\.bl-screen-bottom-toolbar:not\(:empty\)\s*> \* \{\s*pointer-events: auto;/,
  );
  // the edge is the owner's 72, directly above the band, inside the reserved room
  expect(sheet).toContain('inset: calc(var(--bl-bar-reserve) - var(--bl-reading-transition)) 0 0;');
});
