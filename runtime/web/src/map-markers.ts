// Bloom's map markers (`MapPriceMarker`, `MapClusterMarker`): what a `MapView` draws for a marker and for a cluster of them, and
// what an app draws on its own map. Each positions nothing (the map centres it on its point) and paints no
// shadow: a full pill with a hairline, its figures tabular, never truncated (the app gives a short label: "€240K", "€950/mo").
//
//   price marker   default 28 tall, 10 at its sides, 14/20 semibold; compact 22 tall, 8 at its sides, 12/16 semibold
//   cluster        36 round (wider for "99+"), 8 at its sides, 14/20 semibold
//   at rest        the popover's surface and hairline; under the pointer the hairline darkens
//   active         inverted: the text's colour as its fill, the page's as its label, no hairline
//   visited        (a price marker) the muted fill and the muted label
//
// Its state is `aria-pressed`: a screen reader hears the active marker as pressed. Its `.onPress` makes it a button (its role,
// the keyboard's focus and Enter), as any pressable view.

import { bind, el, insert, variant } from './core';
import { type BloomElement, own } from './nodes';
import type { Value } from './reactive';

function marker(cls: string, label: Value<unknown>): BloomElement {
  const e: BloomElement = el('span', `bl-map-marker ${cls}`);
  const text = el('span', 'bl-map-marker-label');
  insert(text, label as Value<string>);
  e.append(text);
  return e;
}

function state(e: BloomElement): (v: Value<string | null | undefined>) => void {
  const set = variant(e, 'bl-map-marker-', 'default');
  e.setAttribute('aria-pressed', 'false');
  return (value) => {
    set(value);
    bind(value, (v) => e.setAttribute('aria-pressed', String(v === 'active')));
  };
}

/** `MapPriceMarker(price)`: a price pill. `.style(.default | .active | .visited)`, `.size(.default | .compact)`. */
export function MapPriceMarker(price: Value<string>): BloomElement {
  const e = marker('bl-map-price', price);
  return own(e, { style: state(e), size: variant(e, 'bl-map-price-', 'default') });
}

/** `MapClusterMarker(count)`: a round bubble with how many markers it stands for. `.style(.default | .active)`. */
export function MapClusterMarker(count: Value<number | string>): BloomElement {
  const e = marker('bl-map-cluster', count);
  return own(e, { style: state(e) });
}
