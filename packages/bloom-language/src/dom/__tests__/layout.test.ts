/** @jest-environment jsdom */
import { TypingBubble } from '../index';

const css = () =>
  require('node:fs').readFileSync(require('node:path').join(__dirname, '../nodes.css'), 'utf8') as string;

test('a code block or a table scrolls in its own box and takes no part in its container\'s width', () => {
  const rule = css().match(/\.bl-md-codescroll,\s*\.bl-md-tablescroll \{([^}]*)\}/)?.[1] ?? '';
  expect(rule).toContain('overflow-x: auto');
  expect(rule).toContain('contain: inline-size');
  // Alone in a shrink-wrapped box it keeps a width worth reading, and never passes the column.
  const block = css().match(/\.bl-md-codeblock \{\s*min-width: 16rem;\s*max-width: 100%;/);
  expect(block).not.toBeNull();
  expect(css()).toMatch(/\.bl-md img \{\s*max-width: 100%;/);
});

test('the typing bubble is a pill inside its node, so the node\'s padding is room around it', () => {
  const node = TypingBubble('Typing');
  expect(node.firstElementChild?.className).toBe('bl-typing-pill');
  expect(node.querySelectorAll('.bl-typing-pill > .bl-typing-dot')).toHaveLength(3);
  expect(css()).toMatch(/\.bl-typing-pill \{[^}]*padding: 14px;[^}]*background: var\(--muted\)/);
});

test('a settings section fills its column whatever the column aligns to', () => {
  expect(css()).toMatch(/\.bl-settings-section \{[^}]*align-self: stretch/);
});

test('a ZStack that holds screens, and a page with an underlay, fill their cell like a screen does', () => {
  expect(css()).toMatch(/\.bl-z > \.bl-z:has\(> :is\(\.bl-bottom-toolbar-screen, \.bl-top-toolbar-screen\)\)/);
});

test('one screen, one chrome: of two toolbars one is the screen and the other draws nothing', () => {
  const sheet = css();
  // a toolbar with its own content in an inner screen replaces the outer; one that only has Back gives way to any inner and to a contentful outer
  expect(sheet).toMatch(
    /\.bl-top-toolbar-screen:has\(\.bl-top-toolbar-viewport \.bl-top-toolbar-screen\[data-toolbar="content"\]\) > \.bl-top-toolbar,[^{]*\{\s*display: none;/,
  );
  expect(sheet).toMatch(
    /\.bl-top-toolbar-screen\[data-toolbar="content"\] \.bl-top-toolbar-screen\[data-toolbar="back"\] > \.bl-top-toolbar \{\s*display: none;/,
  );
  expect(sheet).toMatch(/\.bl-top-toolbar-screen\[data-toolbar="none"\],[^{]*\{\s*display: contents;/);
  expect(sheet).toMatch(/\[data-no-back\] \.bl-top-toolbar-back \{\s*display: none;/);
});

test('a panel is a bounded viewport: its screen is its height and what it holds scrolls inside it', () => {
  const sheet = css();
  // the window's height is the root's, not the document's: the panel does not move
  expect(sheet).toMatch(/#root:has\(> \.bl-chat-shell\) \{\s*block-size: 100vh;/);
  expect(sheet).toMatch(/\.bl-navigation-tabs > \.bl-navigation-screens \{[^}]*overflow: clip/);
  expect(sheet).not.toMatch(/position: sticky;\s*inset-block-start: 0;\s*grid-row/);
  // a stack that holds a scroll region gives way, and the region is bounded by what holds it
  expect(sheet).toMatch(/:is\(\.bl-v, \.bl-h\):has\(\.bl-vlist, \.bl-scroll\) \{\s*flex-shrink: 1;\s*min-height: 0;/);
});

test('a root that fills the height is the window: its panels are bounded viewports, split in rows and columns of grow cells', () => {
  const sheet = css();
  expect(sheet).toMatch(/#root:has\(> \.bl-fill-h\) \{\s*block-size: 100vh;/);
  expect(sheet).toMatch(/#root > \.bl-fill-h \{\s*flex: 1 1 0;\s*min-height: 0;/);
});

test('document flow is the default: the frame is one pinned panel behind the content, the chrome is sticky, the edge is the bar\'s own layer', () => {
  const sheet = css();
  const d = 'html:not\\(:has\\(#root > \\.bl-fill-h, \\[data-bl-id="app-shell-bounded"\\]\\)\\)';
  // the frame (the card) is ONE piece for every shell (`card-frame.ts`): a sticky layer behind the content (`::before`) and a veil with a hole of the same
  // shape over it (the panel's first child), never a pair of fixed pseudo-elements of the shell
  expect(sheet).toMatch(/\.bl-card-pinned::before \{[^}]*position: sticky;/);
  expect(sheet).toMatch(/\.bl-card-veil \{[^}]*box-shadow: 0 0 0 100vmax var\(--background\);/);
  expect(sheet).not.toMatch(/\.bl-chat-shell::before/);
  expect(sheet).not.toMatch(/\.bl-chat-shell::after/);
  // the toolbar and the composer are sticky IN the flow of the screen (they reserve their own room), inside the frame
  expect(sheet).toMatch(new RegExp(d + ' \\.bl-navigation-screens \\.bl-top-toolbar-screen:not\\(\\[data-top-toolbar-placement="overlay"\\]\\) > \\.bl-top-toolbar \\{\\s*position: sticky;'));
  // A screen's bottom toolbar and the toolbar of a panel (`scope: "panel"`, the shell's footer) are sticky by the same rule.
  expect(sheet).toMatch(new RegExp(d + ' \\.bl-navigation-screens \\.bl-bottom-toolbar-screen > \\.bl-screen-bottom-toolbar,\\s*' + d + ' \\.bl-bottom-toolbar-screen\\[data-bottom-toolbar-scope="panel"\\] > \\.bl-screen-bottom-toolbar \\{\\s*position: sticky;'));
  expect(sheet).toMatch(/:where\(html:not\(:has\(#root > \.bl-fill-h, \[data-bl-id="app-shell-bounded"\]\)\)\) :where\(\.bl-navigation-screens\) \.bl-top-toolbar-screen:where\(:not\(\[data-top-toolbar-placement="overlay"\]\)\),[^{]*\{\s*display: flex;/);
  // the chrome's room is a token the content can pin to, and a scroll margin
  expect(sheet).toMatch(/--bl-chrome-top: calc\(var\(--bl-frame-top, 0px\) \+ var\(--bl-reading-top/);
  expect(sheet).toMatch(/scroll-margin-block: var\(--bl-chrome-top, 0px\) var\(--bl-chrome-bottom, 0px\);/);
  // a row the list pins (`.stickyIndices`, a profile's tab strip) holds right under the toolbar: where the chrome ends, the frame's gap where there is no bar, above the rows
  // that scroll under it
  // (and a view `.sticky(.top)` pins: ONE rule for both, the attribute says it and the stylesheet holds it)
  expect(sheet).toMatch(/\[data-sticky="top"\] \{\s*position: sticky;\s*top: var\(--bl-pin-top, var\(--bl-chrome-top, var\(--bl-frame-top, 0px\)\)\);\s*z-index: 1;/);
  // a strip is as wide as its container in every parent, as the kit's `w-full` strip is: the baseline runs the whole width
  expect(sheet).toMatch(/\.bl-tabs \{[^}]*min-width: 0;\s*width: 100%;\s*max-width: 100%;/);
  // the soft edge is not a mask on the content: the bars draw it
  expect(sheet).toMatch(/\.bl-top-toolbar-viewport,\s*html:not\(:has\(#root > \.bl-fill-h, \[data-bl-id="app-shell-bounded"\]\)\) \.bl-navigation-screens \.bl-bottom-toolbar-viewport \{\s*-webkit-mask-image: none;/);
  // the deck's timeline is the root's
  expect(sheet).toMatch(/scroll-timeline: --bloom-deck block;\s*scroll-snap-type: y mandatory;/);
});

test('the document does not stretch at the end of its scroll, a panel inside it may', () => {
  const file = (name: string) =>
    require('node:fs').readFileSync(require('node:path').join(__dirname, '..', name), 'utf8') as string;
  // html and body: no rubber band, no glow, no pull-to-refresh
  expect(file('page.css')).toMatch(/html,\s*body \{[^}]*overscroll-behavior: none;/);
  const sheet = css();
  // a scroller of a panel bounces natively and the sidebar keeps its scroll to itself
  expect(sheet).toMatch(/\.bl-scroll \{[^}]*overscroll-behavior: auto;/);
  expect(sheet).toMatch(/\.bl-vlist \{[^}]*overscroll-behavior: auto;/);
  expect(sheet).toMatch(/\.bl-chat-nav \{[^}]*overscroll-behavior: contain;/);
  // the lists in floating boxes and the dialog's body keep theirs to themselves
  expect(file('menu.css')).toMatch(/\.bl-menu-list \{[^}]*overscroll-behavior: contain;/);
  expect(file('listbox.css')).toMatch(/\.bl-listbox-list \{[^}]*overscroll-behavior: contain;/);
  expect(file('dialog.css')).toMatch(/\.bl-dialog-body \{[^}]*overscroll-behavior: contain;/);
});

test('more tabs than the room: the strip scrolls along itself, with no bar, and keeps the line under it inside its box', () => {
  const sheet = css();
  expect(sheet).toMatch(/\.bl-tabs \{[^}]*max-width: 100%;[^}]*overflow-x: auto;[^}]*scrollbar-width: none;/);
  expect(sheet).toMatch(/\.bl-tabs::-webkit-scrollbar \{\s*display: none;/);
  expect(sheet).toMatch(/\.bl-tabs-underline \{[^}]*box-shadow: inset 0 -1px 0 var\(--border\);/);
});
