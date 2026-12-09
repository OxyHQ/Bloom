/** @jest-environment jsdom */
// A labelled segment of a `ButtonGroup` is its content and 12 on each side (the original group's segment, the Kotlin runtime's `ChromeButton`).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Button, ButtonGroup, Text } from '../index';

const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');

describe('a ButtonGroup segment', () => {
  it('with a label is 12 on each side and has no label inset; a circle or a glyph alone keeps its own', () => {
    expect(css).toContain(
      '.bl-button-group > .bl-button:has(> .bl-button-label > .bl-text):not(.bl-shape-circle, .bl-button-icon-only) { padding-inline: 12px; --bl-btn-label-pad: 0px; }',
    );
  });

  it('a text label is drawn where the rule finds it', () => {
    const group = ButtonGroup(Button(Text('Ask Alia')));
    expect(group.querySelector(':scope > .bl-button > .bl-button-label > .bl-text')).not.toBeNull();
  });

  it("draws in the group's ink and body whatever the button's own style and tone", () => {
    // The palette's rule is `.bl-button.bl-button-<style>.bl-tone-<tone>` (`paint.ts`, three classes): a segment's rule outranks it,
    // so a Button with no style of its own (solid, white ink) is not white on the group's glass.
    for (const selector of [
      ':root .bl-button-group > .bl-button.bl-button {',
      ':root .bl-button-group > .bl-menu-trigger > .bl-button.bl-button {',
    ]) {
      const at = css.indexOf(selector);
      expect(at).toBeGreaterThan(-1);
      const rule = css.slice(at, css.indexOf('}', at));
      for (const declaration of [
        '--bl-btn-fg: var(--foreground);',
        '--bl-btn-bg: transparent;',
        '--bl-btn-bd: transparent;',
        '--bl-btn-sh: none;',
      ])
        expect(rule).toContain(declaration);
    }
  });
});
