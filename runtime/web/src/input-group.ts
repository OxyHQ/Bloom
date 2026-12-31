// `InputGroup { … }` and `InputGroupAddon { … }` on the DOM (ADR 0004): Bloom's input group (`input-group/InputGroup.tsx`) without
// React. The group IS a text field's shell with its adornment slots opened up: one fill on the material, the resting outline and the
// inset ring (the border colour under a pointer, the primary while anything in it holds focus, none once invalid or disabled), each
// the field's own paint (`--bl-tf-*`, `nodes.css`), at the field's height for its size (`sm` 32, `md` 36, `lg` 44; `xs` 24) and the
// field's side padding. A text field or a search inside it draws BARE: the group paints the one shell, the field none, and the field
// stretches to fill the middle.
//
//   leading addon    an addon before the group's first other child: 2 before the control
//   trailing addon   one after it: 8 after the control
//   `.divider()`     a hairline on the addon's inner edge, 6 in from the shell's top and bottom, 8 from the addon's content
//   `.flush()`       the addon reaches 4 from the shell's edge (a button that brings its own room)
//
// An addon's words are a quiet label (the field's hint colour, `body` regular, one line). The group's `.invalid()` paints the error
// shell and marks the inputs in it; `.disabled()` reaches them through the environment, as it reaches every control under it.

import { bind, type Child, el, insert, variant } from './core';
import { applyAdaptiveControls } from './environment';
import { glass } from './glass';
import { type BloomElement, own } from './nodes';
import { $v, effect, type Value } from './reactive';

/** The group's sizes: a text field's (`--bl-tf-*`, `.bl-tf-<size>`). */
const SIZES = new Set(['xs', 'sm', 'md', 'lg']);

/** Marks each addon leading (before the group's first other child) or trailing: the side its room and its divider take. */
function placeAddons(group: HTMLElement): void {
  let seenControl = false;
  for (const child of Array.from(group.children)) {
    if (child.classList.contains('bl-input-group-addon')) {
      child.setAttribute('data-edge', seenControl ? 'trailing' : 'leading');
    } else if (!child.classList.contains('bl-input-group-layer')) {
      seenControl = true;
    }
  }
}

/** `InputGroup { InputGroupAddon("https://"); TextField($domain, "Domain"); InputGroupAddon(".so") }`: one field's shell around them. */
export function InputGroup(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-tf bl-input-group');
  applyAdaptiveControls(e);
  e.setAttribute('role', 'group');
  // The field's chrome, behind everything it holds: its fill on the material, the resting outline, the ring.
  const paint = el('div', 'bl-tf-paint bl-input-group-layer');
  glass(paint);
  const rest = el('div', 'bl-tf-rest bl-input-group-layer');
  const ring = el('div', 'bl-tf-ring bl-input-group-layer');
  e.append(paint, rest, ring);
  insert(e, children);
  placeAddons(e);
  // A child drawn later (a branch, a row of a list) takes its side too.
  if (typeof MutationObserver === 'function')
    new MutationObserver(() => placeAddons(e)).observe(e, { childList: true });
  // The ring follows the focus of whatever in the group holds it (the input, an addon's button).
  e.addEventListener('focusin', () => e.classList.add('bl-tf-focused'));
  e.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof Node && e.contains(event.relatedTarget)) return;
    e.classList.remove('bl-tf-focused');
  });
  const setSize = variant(e, 'bl-tf-', 'md');
  let invalid = false;
  const markInputs = () => {
    for (const input of Array.from(e.querySelectorAll('input, textarea')))
      if (invalid) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
  };
  e.$painted = true;
  return own(e, {
    size: (v: Value<string | null | undefined>) =>
      bind(v, (size) => setSize(size && SIZES.has(size) ? size : 'md')),
    invalid: (v: Value<boolean> = true) =>
      effect(() => {
        invalid = !!$v(v);
        e.classList.toggle('bl-tf-invalid', invalid);
        if (invalid) e.setAttribute('aria-invalid', 'true');
        else e.removeAttribute('aria-invalid');
        markInputs();
      }),
    disabled: (v: Value<boolean> = true) =>
      bind(v, (off) => {
        e.classList.toggle('bl-tf-disabled', !!off);
        if (off) e.setAttribute('aria-disabled', 'true');
        else e.removeAttribute('aria-disabled');
      }),
  });
}

/** `InputGroupAddon { … }`: what sits beside the group's control (a glyph, words, a Button, a `Kbd`); words are a quiet label. */
export function InputGroupAddon(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-input-group-addon');
  for (const child of children) {
    if (typeof child === 'string' || typeof child === 'number') {
      const words = el('span', 'bl-input-group-words');
      words.textContent = String(child);
      e.appendChild(words);
    } else if (typeof child === 'function') {
      // A string that reads state (`InputGroupAddon(domainSuffix)`): the label's words follow it.
      const words = el('span', 'bl-input-group-words');
      e.appendChild(words);
      bind(child as Value<unknown>, (value) => {
        if (value instanceof Node) words.replaceChildren(value);
        else words.textContent = value == null || value === false ? '' : String(value);
      });
    } else insert(e, child);
  }
  return own(e, {
    divider: (v: Value<boolean> = true) =>
      bind(v, (on) => e.classList.toggle('bl-input-group-divider', !!on)),
    flush: (v: Value<boolean> = true) =>
      bind(v, (on) => e.classList.toggle('bl-input-group-flush', !!on)),
  });
}
