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

test('the card bleeds to the window: the scroller reaches the edge, what is drawn over it stays in the card', () => {
  const sheet = css();
  expect(sheet).toMatch(/--bl-pane-bleed: var\(--bl-chat-pane-gap\);\s*overflow: visible;/);
  expect(sheet).toMatch(/\.bl-chat-pane > \.bl-navigation-tabs \{\s*margin-inline-end: calc\(-1 \* var\(--bl-pane-bleed\)\);/);
  expect(sheet).toMatch(/\.bl-top-toolbar,\s*\.bl-chat-pane \.bl-navigation-screens \.bl-screen-bottom-toolbar \{\s*margin-inline-end: var\(--bl-pane-bleed, 0px\);/);
});
