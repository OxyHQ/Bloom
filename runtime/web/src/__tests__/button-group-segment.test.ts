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
});
