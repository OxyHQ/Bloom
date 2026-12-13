// `AgentAvatarSelection` on the DOM: the character that is also a checkbox, as a sidebar row draws it
// (Bloom's `ListItemBase` over `AgentAvatarSelection`): the character, alive, until the row is being
// selected or, with a pointer, hovered; then its silhouette, grey, and in `primary` with a tick once it is
// on. The swap is instant, as Codex's is (`list-style.ts`: opacity 1 and 0, no transition).

import { bind, doc, el } from './core';
import { AVATAR_SIZES, Face } from './agent-avatar';
import { GlyphMetaCheckpano } from './glyphs';
import type { BloomElement } from './nodes';
import { callback, type Value } from './reactive';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VIEWBOX = '52 70 216 216';
/** The wire character's silhouette is the circle of the avatar's window. */
const WIRE = 'M160 70a108 108 0 1 0 0 216a108 108 0 1 0 0-216Z';

/**
 * `AgentAvatarSelection({ preset: "purple_heart", color: "pink" }, $selected, "Select Mira")`: `label` names
 * the checkbox. `.selecting()` shows every avatar's mark (the list is in selection mode),
 * `.revealOnHover()` shows it under a pointer, `.onToggle { next in … }` runs after a press sets the binding.
 * A press is the checkbox's only while its mark is shown: otherwise it goes to what is behind (the row).
 */
export function AgentAvatarSelection(
  character?: Value<unknown>,
  binding?: readonly [Value<boolean>, (on: boolean) => unknown],
  label?: Value<string | null | undefined>,
): BloomElement {
  const e: BloomElement = el('span', 'bl-aas');
  e.setAttribute('role', 'checkbox');
  e.tabIndex = 0;
  const portrait = el('span', 'bl-aas-portrait');
  const face = new Face('span');
  portrait.appendChild(face.el);
  const mark = el('span', 'bl-aas-mark');
  mark.setAttribute('aria-hidden', 'true');
  const svg = doc().createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', VIEWBOX);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  const silhouette = doc().createElementNS(SVG_NS, 'path');
  silhouette.setAttribute('class', 'bl-aas-sil');
  silhouette.setAttribute('fill-rule', 'nonzero');
  svg.appendChild(silhouette);
  const tick = el('span', 'bl-aas-tick');
  const tickSvg = doc().createElementNS(SVG_NS, 'svg');
  tickSvg.setAttribute('viewBox', '0 0 24 24');
  tickSvg.setAttribute('width', '100%');
  tickSvg.setAttribute('height', '100%');
  const tickPath = doc().createElementNS(SVG_NS, 'path');
  tickPath.setAttribute('d', GlyphMetaCheckpano);
  tickPath.setAttribute('fill', 'currentColor');
  tickSvg.appendChild(tickPath);
  tick.appendChild(tickSvg);
  mark.append(svg, tick);
  e.append(portrait, mark);

  let on = false;
  let selecting = false;
  let reveal = false;
  let hovered = false;
  let toggle: ((selected: boolean) => void) | undefined;
  /** Whether the mark is shown now (what the stylesheet shows too). */
  const markShown = () => on || selecting || (reveal && hovered);
  const draw = () => {
    e.dataset.on = String(on);
    e.dataset.selecting = String(selecting);
    e.dataset.reveal = String(reveal);
    e.setAttribute('aria-checked', String(on));
    // A character under its mark is not seen: it holds still.
    face.setPaused(markShown());
  };
  const shape = () => {
    silhouette.setAttribute('d', face.isWire ? WIRE : face.restSilhouette());
  };
  face.onStill = shape;
  bind(character as Value<unknown>, (given) => {
    face.setCharacter(given);
    shape();
  });
  if (binding) bind(binding[0], (v) => ((on = !!v), draw()));
  if (label !== undefined)
    bind(label, (text) =>
      text ? e.setAttribute('aria-label', text) : e.removeAttribute('aria-label'),
    );
  draw();

  const flip = () => {
    const next = !on;
    void binding?.[1](next);
    toggle?.(next);
  };
  e.addEventListener('pointerenter', () => {
    if (!reveal || !globalThis.matchMedia?.('(any-hover: hover)').matches) return;
    hovered = true;
    draw();
  });
  e.addEventListener('pointerleave', () => {
    if (!hovered) return;
    hovered = false;
    draw();
  });
  e.addEventListener('click', (event) => {
    // The mark is the checkbox; with it hidden the press belongs to what is behind (the row).
    if (!markShown()) return;
    event.stopPropagation();
    flip();
  });
  e.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    flip();
  });

  e.$own = {
    size: (v: Value<string | number>) =>
      bind(v, (s) => {
        const px = typeof s === 'number' ? s : (AVATAR_SIZES[s] ?? (Number(s) || 36));
        e.style.setProperty('--bl-aas', `${px}px`);
        face.setSize(px);
      }),
    selecting: (v: Value<boolean> = true) => bind(v, (x) => ((selecting = !!x), draw())),
    revealOnHover: (v: Value<boolean> = true) =>
      bind(v, (x) => {
        reveal = !!x;
        if (!reveal) hovered = false;
        draw();
      }),
    onToggle: (fn: ((selected: boolean) => void) | undefined) => {
      toggle = callback(fn);
    },
  };
  face.setSize(36);
  return e;
}
