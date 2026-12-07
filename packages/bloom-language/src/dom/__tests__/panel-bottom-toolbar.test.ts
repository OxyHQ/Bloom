/** @jest-environment jsdom */
// The shell's footer (the sign-in banner at the foot of the main panel) is ONE mechanism for Mention and Gemies: the panel's bottom toolbar (`.bottomToolbar(…, { placement: "overlay", scope: "panel", … })`),
// the original's panel `bottomBar` (the route Screen's bottom bar). jsdom cannot measure layout, so these assert the structure the page is built with and the rules of the stylesheet that decide
// where it is held, number by number against the original (`src/screen/ScreenBase.tsx`): what is asserted here is checked in a browser by `packages/bloom-ui/checks/shell-deck.mjs`.
import { PROGRESSIVE_BOTTOM_EDGE_LENGTH } from '../../../../../src/design-tokens/progressive-edge';
import { ScrollView, Text, VStack, m$bottomToolbar } from '../index';

const read = (...parts: string[]) =>
  require('node:fs').readFileSync(require('node:path').join(__dirname, ...parts), 'utf8') as string;
const sheet = read('..', 'nodes.css');
// The document's selector, as the shell writes it: a bounded shell (`app-shell-bounded`) or a root that fills the height is not the document.
const DOC = 'html:not(:has(#root > .bl-fill-h, [data-bl-id="app-shell-bounded"]))';
const rule = (selector: string) => {
  // a rule that starts a line (not the end of a longer selector)
  const at = sheet.indexOf('\n' + selector + ' {') + 1;
  expect(at).toBeGreaterThan(0);
  return sheet.slice(at, sheet.indexOf('}', at));
};

test('the panel toolbar is one host: the screens in a viewport, the toolbar after it, its options as data the rules read', () => {
  const screens = VStack(ScrollView(Text('Posts')));
  const host = m$bottomToolbar(screens, Text('Banner'), { placement: 'overlay', scrollEdge: 'none', foot: 'bleed', scope: 'panel' });
  expect([...host.children].map((c) => c.className)).toEqual(['bl-bottom-toolbar-viewport', 'bl-screen-bottom-toolbar']);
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

test('bounded (a Deck panel, a compact pane) the toolbar is the panel\'s last grid row over the screen, and reserves nothing', () => {
  // the host is a two-row grid, the viewport takes BOTH rows (the screen is the whole panel), the toolbar is the second, above it
  expect(rule('.bl-bottom-toolbar-screen')).toMatch(/display: grid;\s*grid-template: minmax\(0, 1fr\) auto \/ minmax\(0, 1fr\);\s*height: 100%;/);
  expect(rule('.bl-bottom-toolbar-screen[data-bottom-toolbar-placement="overlay"] > .bl-bottom-toolbar-viewport')).toContain('grid-row: 1 / -1;');
  expect(rule('.bl-screen-bottom-toolbar')).toContain('grid-area: 2 / 1;');
  expect(sheet).toMatch(/\.bl-bottom-toolbar-screen\[data-bottom-toolbar-placement="overlay"\] > \.bl-screen-bottom-toolbar \{\s*z-index: 1;/);
  expect(sheet).toMatch(/\.bl-bottom-toolbar-screen\[data-bottom-toolbar-placement="overlay"\] > \.bl-screen-bottom-toolbar \{\s*position: relative;\s*isolation: isolate;/);
  // a banner that pads its own foot (the original's `paddingBottom: max(20, inset)`): the host adds none
  expect(rule('.bl-bottom-toolbar-screen[data-bottom-toolbar-foot="bleed"] > .bl-screen-bottom-toolbar')).toContain('padding-bottom: 0;');
});

test('the scroller\'s end clears the toolbar by its measured height and the length of the bar\'s fade, in one token', () => {
  // The room past the bar is the bar's own fade (generated from `PROGRESSIVE_BOTTOM_EDGE_LENGTH`, with the fade's rules): the last content ends ABOVE the fade. The original's 16 left the
  // last post under a gradient 72 high, which on the Pixel hid it at the end of the page. `nodes.css` does not state a second number.
  expect(sheet).not.toMatch(/--bl-bottom-clearance:\s*\d+px/);
  expect(read('..', 'styles.generated.ts')).toContain(`.bl-bottom-toolbar-screen[data-bottom-toolbar-scope=panel]{--bl-bottom-clearance:${PROGRESSIVE_BOTTOM_EDGE_LENGTH}px}`);
  const end = 'calc(var(--bl-reading-bottom, 0px) + var(--bl-bottom-clearance))';
  expect(rule('.bl-bottom-toolbar-screen[data-bottom-toolbar-placement="overlay"][data-bottom-toolbar-scope="panel"] :is(.bl-top-toolbar-viewport, .bl-underlaid) > .bl-scroll')).toContain(`padding-block-end: ${end};`);
  expect(rule('.bl-bottom-toolbar-screen[data-bottom-toolbar-placement="overlay"][data-bottom-toolbar-scope="panel"] .bl-vlist-body')).toContain(`padding-block-end: ${end};`);
  // no other number for it: the 8 a screen's own overlay toolbar keeps is not the panel's
  expect(sheet).not.toMatch(/bl-bottom-toolbar-scope="panel"\][^{]*\{[^}]*\+ 8px/);
});

test('in the document the toolbar is the same bar, sticky at the window\'s foot, and the scroller keeps only the clearance past it', () => {
  // sticky, in the flow of the panel (the room it reserves there is the room the page's end has, as the original's negative margin gives it), over the page at the window's foot
  const bar = rule(`${DOC} .bl-navigation-screens .bl-bottom-toolbar-screen > .bl-screen-bottom-toolbar,\n${DOC} .bl-bottom-toolbar-screen[data-bottom-toolbar-scope="panel"] > .bl-screen-bottom-toolbar`);
  // Under the card's veil (z-index 2), which cuts the card's rounded corners at the window's foot: the banner is the panel's, so the panel's corners cut it (a bar above the veil showed its square corners over them).
  expect(bar).toMatch(/position: sticky;\s*inset-block-end: var\(--bl-frame-bottom, 0px\);\s*flex: none;[^}]*z-index: 1;/);
  expect(bar).not.toMatch(/z-index: 3/);
  const same = 'var(--bl-bottom-clearance)';
  const body = rule(`${DOC} .bl-bottom-toolbar-screen[data-bottom-toolbar-scope="panel"] .bl-vlist-body,\n${DOC} .bl-bottom-toolbar-screen[data-bottom-toolbar-scope="panel"] :is(.bl-top-toolbar-viewport, .bl-underlaid) > .bl-scroll`);
  expect(body).toContain(`padding-block-end: ${same};`);
  expect(body).toContain(`scroll-padding-block-end: ${same};`);
  expect(rule(`${DOC} .bl-bottom-toolbar-screen[data-bottom-toolbar-scope="panel"]`)).toContain('height: auto;');
});

test('the document selectors of the toolbar use the shell\'s form, so a bounded shell is never the document', () => {
  // every rule written for the document, for this toolbar, names `app-shell-bounded` (the rewrite of the dom-gaps branch is of this form)
  const lines = sheet.split('\n').filter((l) => l.includes('data-bottom-toolbar-scope="panel"') && /^(:where\()?html:not/.test(l));
  expect(lines.length).toBeGreaterThan(0);
  for (const l of lines) expect(l).toContain('[data-bl-id="app-shell-bounded"]');
  expect(sheet).not.toContain('html:not(:has(#root > .bl-fill-h))');
});

test('the shell draws the footer through ONE view with no bounded fork, and the same options Android draws a screen\'s footer with', () => {
  const shell = read('..', '..', '..', '..', 'bloom-ui', 'Sources', 'AppShell', 'AppShell.bloom');
  const main = shell.slice(shell.indexOf('struct ShellMain'), shell.indexOf('public struct AppShell'));
  // the view has no layout parameter: where the toolbar is held is the page's rule, not an `if bounded`
  expect(main).not.toMatch(/\bbounded\b/);
  expect(main).not.toMatch(/\.sticky\(/);
  expect(main.match(/\.bottomToolbar\(/g)).toHaveLength(1);
  expect(main).toContain('{ placement: "overlay", foot: "bleed", scope: "panel" }');
  // the footer opts out of no edge: the content under the banner gets the bottom edge's mask like under any overlay bottom toolbar
  expect(main).not.toContain('scrollEdge');
  // every place the shell draws the main panel goes through it: no `footer` is placed by hand
  expect(shell).not.toMatch(/footer\s*\.\s*frame\(/);
  expect(shell).not.toMatch(/ShellMain\([^)]*bounded:/);
  expect(shell.match(/ShellMain\(main: screen, footer: footer\)/g)!.length).toBeGreaterThanOrEqual(6);
  // the main screen fills what holds it, so the toolbar is at the panel's foot whatever the screen has yet
  expect(shell).toMatch(/@State private var kept: View = VStack\(spacing: \.none\) \{ main \}\.grow\(\)\./);
});
