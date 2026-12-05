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

test('the main panel scrolls with the document: screens are columns of the page, chrome sticks to the window', () => {
  const sheet = css();
  expect(sheet).toMatch(/\.bl-navigation-tabs > \.bl-navigation-screens \{\s*display: flex;\s*flex-direction: column;\s*flex: 1 0 auto;/);
  expect(sheet).toMatch(/\.bl-navigation-screens \.bl-top-toolbar-screen > \.bl-top-toolbar \{\s*position: sticky;\s*inset-block-start: 0;/);
  expect(sheet).toMatch(/\.bl-navigation-screens \.bl-bottom-toolbar-screen > \.bl-screen-bottom-toolbar \{\s*position: sticky;\s*inset-block-end: 0;/);
  expect(sheet).toMatch(/\.bl-chat-nav \{[^}]*position: sticky;/);
  // no fixed height from the window on the page: it is as high as its content
  expect(sheet).not.toMatch(/body:has\(> #root > \.bl-chat-shell\) \{\s*height: 100vh/);
  expect(sheet).not.toMatch(/\.bl-navigation-tabs > \.bl-navigation-screens \{[^}]*overflow: auto/);
  // the deck's timeline and snap points are the root's
  expect(sheet).toMatch(/animation-timeline: scroll\(root block\)/);
  expect(sheet).not.toMatch(/--bloom-deck/);
});
