// The surface guard (ADR 0015): nothing in the runtime's CSS paints its own blur, and what paints a literal colour or shadow outside the three
// materials (solid `.bl-material` with `--surface-hairline` and `--surface-elevation-*`, glass `.bl-glass`, the scrim `.bl-backdrop`) is on a
// list that only shrinks: a new literal fails, and an entry no longer found fails too, so the list is cut as the rules move to tokens.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(__dirname, '..');

/** Every declaration of the runtime's stylesheets: its file, its rule's selector, its property and its value (comments dropped). */
function declarations(): { file: string; selector: string; property: string; value: string }[] {
  const out: { file: string; selector: string; property: string; value: string }[] = [];
  for (const file of readdirSync(SRC)
    .filter((f) => f.endsWith('.css'))
    .sort()) {
    const css = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const stack: string[] = [];
    let buf = '';
    const flush = () => {
      const at = buf.indexOf(':');
      if (at > 0 && stack.length)
        out.push({
          file,
          selector: stack[stack.length - 1] as string,
          property: buf.slice(0, at).trim(),
          value: buf.slice(at + 1).trim(),
        });
    };
    for (const ch of css) {
      if (ch === '{') {
        stack.push(buf.trim().replace(/\s+/g, ' '));
        buf = '';
      } else if (ch === '}') {
        flush();
        stack.pop();
        buf = '';
      } else if (ch === ';') {
        flush();
        buf = '';
      } else buf += ch;
    }
  }
  return out;
}

test('only the glass and the scrim read the backdrop, from their tokens', () => {
  const found = declarations()
    .filter((d) => /^(-webkit-)?backdrop-filter$/.test(d.property))
    .filter((d) => !/^(none|var\(--(glass-body|glass-rim|scrim-filter)\))$/.test(d.value))
    .map((d) => `${d.file}: ${d.selector}: ${d.value}`);
  expect(found).toEqual([]);
});

const PAINT =
  /^(background|background-color|background-image|box-shadow|border|border-color|border-(top|right|bottom|left|block|inline)(-start|-end)?(-color)?|outline|outline-color|fill|stroke)$/;
const LITERAL = /rgba?\(\s*\d|#[0-9a-fA-F]{3,8}\b|\b(black|white)\b/;

/**
 * What still paints a literal colour or shadow, `file :: selector :: property`. Only shrinks.
 * - Phase 2 (one Button, fork B): the controls drawn on their own (video, gallery, segmented, switch, tabs, sliders, radio, the post's
 *   actions, a field's chrome, the date picker's chips) become Button configurations on the materials.
 * - Content, not surfaces: the camera's and the ambient field's own colours, a badge, a count and a remove disc over media.
 */
const LEFT = new Set([
  'nodes.css :: .bl-actionbar-onimage .bl-action:active :: background',
  'nodes.css :: .bl-bottom-bar:not([data-appearance="bare"]) .bl-bottom-tab[aria-selected="true"] :: background',
  'nodes.css :: .bl-composer-tile-remove :: background',
  'nodes.css :: .bl-date-picker-chip :: box-shadow',
  'nodes.css :: .bl-gallery-dot :: background',
  'nodes.css :: .bl-gallery-dot.bl-gallery-mark-on :: background',
  'nodes.css :: .bl-gallery-tile :: border',
  'nodes.css :: .bl-gallery-tile.bl-gallery-mark-on :: border-color',
  'nodes.css :: .bl-media-more :: background',
  'nodes.css :: .bl-segmented-thumb :: box-shadow',
  'nodes.css :: .bl-switch-thumb :: box-shadow',
  'nodes.css :: .bl-tabs-filled > .bl-tabs-scroll > .bl-tabs-row > .bl-tabitem[aria-selected="true"] :: box-shadow',
  'nodes.css :: .bl-tf-input :: border',
  'nodes.css :: .bl-time-field :: box-shadow',
  'radio-indicator.css :: .bl-radio-marked :: box-shadow',
  'slider.css :: .bl-slider-dot :: box-shadow',
  'slider.css :: .bl-slider-rail :: box-shadow',
  'slider.css :: .bl-slider-thumb :: box-shadow',
  'slider.css :: .bl-slider-thumb:focus-visible:not([data-pointer]) :: box-shadow',
  'slider.css :: .bl-slider[data-dragging] .bl-slider-bubble, .bl-slider:has(.bl-slider-thumb:focus-visible) .bl-slider-bubble :: box-shadow',
  'video.css :: .bl-video-chrome :: background',
  'video.css :: .bl-video-error :: background',
  'video.css :: .bl-video-preview :: background',
  'video.css :: .bl-video-pulse :: background',
  'video.css :: .bl-video-thumb :: box-shadow',
  'video.css :: .bl-video-upnext :: background',
  'video.css :: .bl-video:fullscreen :: background',
  'video.css :: .bl-video[data-controls] :: background',
  'nodes.css :: .bl-ambient-blob:nth-child(1) :: background',
  'nodes.css :: .bl-ambient-blob:nth-child(2) :: background',
  'nodes.css :: .bl-ambient-blob:nth-child(3) :: background',
  'nodes.css :: .bl-ambient::before :: background',
  'nodes.css :: .bl-badge-onMedia :: background',
  'nodes.css :: .bl-camera :: background',
]);

test('no surface paints a literal colour or shadow outside the materials (the list of what is left only shrinks)', () => {
  const found = new Set(
    declarations()
      .filter((d) => PAINT.test(d.property))
      // A colour inside a var()'s fallback is a token with a default.
      .filter((d) =>
        LITERAL.test(d.value.replace(/var\(--[\w-]+,\s*[^()]*(\([^()]*\))?[^()]*\)/g, 'var()')),
      )
      .map((d) => `${d.file} :: ${d.selector} :: ${d.property}`),
  );
  expect([...found].filter((k) => !LEFT.has(k))).toEqual([]);
  expect([...LEFT].filter((k) => !found.has(k))).toEqual([]);
});
