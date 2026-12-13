// `Rating(4.9)` on the DOM (kit `src/rating/Rating.tsx`): a rating on a 5 scale, a star, the value and an optional review count.
//
// ```swift
// Rating(4.92).count(128)                                   // ★ 4.92 (128)
// Rating("4.9").style(.stars).fillValue(4.9).size(.sm)      // ★★★★★ 4.9, the fifth star filled to 90%
// Rating(none)                                              // ★ New
// ```
//
//             star   value              count
//   sm        14     body-2-semibold    body-2-regular
//   md        16     body-semibold      body-regular      (the default)
//
// - **One element**: a single accessible name ("Rated 4.9 out of 5, 128 reviews") on an `img` row, so a screen reader never reads
//   "star, 4.9, open paren, 128".
// - **`.style(.stars)`** draws five stars, 2 apart, each filled to its share of the value (`.fillValue`, else the value read as a number,
//   a localised string included): a star is one box masked to the star's outline and painted by a gradient that stops at its share, so a
//   share needs no second star laid over the first. The fill runs from the line's start: from the right in a right-to-left page.
// - **The paints**: the value and the stars `.tint` (the foreground by default), the filled stars `.starTint`, the count `.countTint`
//   (the muted foreground), the unfilled part of a star `.emptyTint` (the border).
// - **`.countStyle(.reviews)`** draws `· 128 reviews` for `(128)`; `.showsValue(false)` hides the number, which the name keeps.

import { bind, el, variant } from './core';
import { GlyphMetaStarpano } from './glyphs';
import { color, space } from './modifiers';
import { type BloomElement, Icon, own } from './nodes';
import { $v, type Value } from './reactive';

/** The words a rating says, in English until the per-language catalog exists (as the runtime's other words). */
interface RatingWords {
  /** Drawn for a value that is none. */
  readonly newRating: string;
  /** The count and its word: `128 reviews`. */
  readonly reviews: (count: string) => string;
  /** The row's name: `Rated 4.9 out of 5`. */
  readonly rated: (value: string) => string;
}

const WORDS: RatingWords = {
  newRating: 'New',
  reviews: (count) => (count === '1' ? `${count} review` : `${count} reviews`),
  rated: (value) => `Rated ${value} out of 5`,
};

/** The stars of `.style(.stars)`. */
const STAR_COUNT = 5;

/** The star's edge for each size, in px. */
const STAR_EDGE: Readonly<Record<string, number>> = { sm: 14, md: 16 };

/** 5 → "5.0", 4.9 → "4.9", 4.923 → "4.92"; a string as given. */
export function formatRatingValue(value: number | string): string {
  if (typeof value === 'string') return value;
  if (Number.isInteger(value)) return value.toFixed(1);
  return String(Math.round(value * 100) / 100);
}

/** Bidi isolates and marks a localised string is wrapped in: none is part of the number. */
const FORMAT_CHARACTERS = /[⁦-⁩‎‏؜]/g;

/**
 * The number a drawn value stands for, for the stars' fill: a number is itself; a string is read without its bidi marks, with a comma or
 * the Arabic decimal separator as the point and Arabic-Indic digits as digits (`"4,5"` is 4.5). Anything unreadable is `NaN`: no fill.
 */
export function parseRatingValue(value: number | string): number {
  if (typeof value === 'number') return value;
  const text = value
    .replace(FORMAT_CHARACTERS, '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[,٫]/, '.');
  return text === '' ? Number.NaN : Number(text);
}

/** How much of star `index` (0-based) a rating fills, `0…1`. */
export function starFill(rating: number, index: number): number {
  if (!Number.isFinite(rating)) return 0;
  return Math.min(1, Math.max(0, Math.min(STAR_COUNT, rating) - index));
}

/** `Rating(value)`: the row; `none` (or an empty string) draws `New`. */
export function Rating(value: Value<number | string | null | undefined>): BloomElement {
  const e: BloomElement = el('span', 'bl-rating');
  e.setAttribute('role', 'img');
  const stars = el('span', 'bl-rating-stars');
  const star = Icon(GlyphMetaStarpano);
  star.classList.add('bl-rating-star-one');
  const shown = el('span', 'bl-rating-value');
  const counted = el('span', 'bl-rating-count');
  e.append(star, stars, shown, counted);
  const setSize = variant(e, 'bl-rating-', 'md');

  let size = 'md';
  let starStyle = 'compact';
  let count: string | null = null;
  let countStyle = 'parenthesis';
  let showsValue = true;
  let fillValue: number | null = null;
  let edge: string | null = null;

  const draw = () => {
    const given = $v(value);
    const rated = given != null && given !== '';
    const text = rated ? formatRatingValue(given) : WORDS.newRating;
    const hasCount = rated && count != null && count !== '';
    const reviews = hasCount ? WORDS.reviews(count as string) : '';
    e.style.setProperty('--bl-rating-star', edge ?? `${STAR_EDGE[size] ?? STAR_EDGE.md}px`);
    // The five stars when rated; one star (compact) otherwise, and no star for an unrated `stars` row.
    const five = starStyle === 'stars';
    star.hidden = five;
    stars.hidden = !(five && rated);
    if (five && rated) {
      const rating = fillValue ?? parseRatingValue(given);
      stars.replaceChildren(
        ...Array.from({ length: STAR_COUNT }, (_, index) => {
          const one = el('span', 'bl-rating-star');
          one.style.setProperty('--bl-rating-fill', `${starFill(rating, index) * 100}%`);
          return one;
        }),
      );
    } else {
      stars.replaceChildren();
    }
    shown.textContent = text;
    shown.hidden = !(showsValue || !rated);
    counted.textContent = hasCount
      ? countStyle === 'reviews'
        ? `· ${reviews}`
        : `(${count})`
      : '';
    counted.hidden = !hasCount;
    e.setAttribute(
      'aria-label',
      rated ? (hasCount ? `${WORDS.rated(text)}, ${reviews}` : WORDS.rated(text)) : text,
    );
  };
  bind(value as Value<unknown>, draw);

  /** A colour modifier: the role's (or the written colour's) paint in `variable`. */
  const paint = (variable: string) => (v: Value<string>) =>
    bind(v, (t) => {
      const c = color(t);
      if (c === undefined) e.style.removeProperty(variable);
      else e.style.setProperty(variable, c);
    });

  return own(e, {
    size: (v: Value<string>) =>
      bind(v, (s) => {
        size = s in STAR_EDGE ? s : 'md';
        setSize(size);
        draw();
      }),
    style: (v: Value<string>) =>
      bind(v, (s) => {
        starStyle = s === 'stars' ? 'stars' : 'compact';
        draw();
      }),
    count: (v: Value<number | string | null | undefined>) =>
      bind(v as Value<unknown>, (c) => {
        count = c == null || c === '' ? null : String(c);
        draw();
      }),
    countStyle: (v: Value<string>) =>
      bind(v, (s) => {
        countStyle = s === 'reviews' ? 'reviews' : 'parenthesis';
        draw();
      }),
    showsValue: (v: Value<boolean> = true) =>
      bind(v, (s) => {
        showsValue = s !== false;
        draw();
      }),
    fillValue: (v: Value<number | null | undefined>) =>
      bind(v as Value<unknown>, (f) => {
        fillValue = typeof f === 'number' && Number.isFinite(f) ? f : null;
        draw();
      }),
    starSize: (v: Value<string | number>) =>
      bind(v, (s) => {
        edge = space(s) ?? null;
        draw();
      }),
    tint: paint('--bl-rating-tint'),
    starTint: paint('--bl-rating-star-tint'),
    countTint: paint('--bl-rating-count-tint'),
    emptyTint: paint('--bl-rating-empty-tint'),
    // The words come from the runtime's catalog until a `RatingLabels` exists for an app to give.
    labels: () => {},
  });
}
