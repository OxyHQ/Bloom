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
