// `Fill { … }` on the DOM (ADR 0004): Bloom's `Fill`, its children covering the whole of the view it is in. It is a one-cell grid that
// stretches across its parent both ways (a `ZStack`'s cell, a stack's room along its axis and across it), every child in that one cell
// (`paint.ts`'s `bl-fill` rules): a fill, a picture, a scrim drawn over or under the rest of a `ZStack` without offsets.

import { type Child, el, insert } from './core';
import type { BloomElement } from './nodes';

/** `Fill(children…)`: its children over one another, as large as the view it is in. */
export function Fill(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-fill');
  insert(e, children);
  return e;
}
