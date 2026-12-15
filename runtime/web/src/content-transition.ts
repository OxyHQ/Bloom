// `Text(…).contentTransition(.numeric, value)` on the web, as SwiftUI's `.contentTransition(.numericText(value:))` and Android's
// `RollingText` play it: when the text changes, each character that changed rolls out and its successor rolls in (`numeric`,
// number places aligned from the end, prefixes from the start), or the whole text does (`roll`); the characters that did not
// change stay put. Up when `value` rose (the new characters from below), down when it fell. The roll plays over the view's
// `.animation` timing, else the motion token `roll`; the first text, and every text under `prefers-reduced-motion`, is set as
// it is. Each character is a slot of its own in the line (an inline grid whose old and new characters share its one cell,
// clipped above and below), so nothing is placed out of the flow; assistive tech reads the whole text once, never the slots.

import { bind, el } from './core';
import type { BloomElement } from './nodes';
import type { Value } from './reactive';
import * as tokens from './tokens.generated';

function prefixLength(glyphs: string[]) {
  const digit = glyphs.findIndex((c) => /\p{Nd}/u.test(c));
  return digit < 0 ? glyphs.length : digit;
}

// A prefix such as "$" keeps its own slots. When a number grows, a new place rolls in
// without first rolling the currency symbol out of that place.
function numericSlots(before: string, after: string) {
  const a = [...before];
  const b = [...after];
  const oldPrefix = prefixLength(a);
  const newPrefix = prefixLength(b);
  return b.map((c, i) => {
    const prefix = i < newPrefix;
    const j = prefix ? i : i + a.length - b.length;
    const index = prefix === j < oldPrefix ? j : -1;
    return { c, index, keep: c === a[index] };
  });
}

/** The slots a change of `before` to `after` keeps (`true`) and rolls (`false`); `roll` rolls them all. */
export function rollPlan(before: string, after: string, mode: string): boolean[] {
  if (mode !== 'numeric') return [...after].map(() => false);
  return numericSlots(before, after).map(({ keep }) => keep);
}

/** The way a change rolls: up when `value` rose from `before`, down when it fell, up when either is not a number. */
export function rollsUp(before: unknown, value: unknown): boolean {
  return !(typeof before === 'number' && typeof value === 'number' && value < before);
}

/** The timing a roll plays over: the view's `.animation` (`timing.ts`'s custom properties on it), else `roll`. */
function timing(e: HTMLElement): { duration: number; easing: string } {
  const duration = Number.parseFloat(e.style.getPropertyValue('--bl-motion-duration'));
  const easing = e.style.getPropertyValue('--bl-motion-easing').trim();
  if (Number.isFinite(duration) && duration > 0 && easing) return { duration, easing };
  return tokens.motion.roll!;
}

/**
 * Takes over the text of `e` (a `Text` of plain runs; one with nested styled runs keeps its runs and does not roll): the runs
 * stay its source, and each change of them is drawn in slots. `kind` is the transition (`numeric` or `roll`), `value` what
 * says which way it went.
 */
export function contentTransition(
  e: BloomElement,
  kind: Value<string>,
  value?: Value<unknown>,
): void {
  const sources = [...e.childNodes];
  if (!sources.every((n) => n.nodeType === 3)) return;
  let mode = 'numeric';
  let latest: unknown;
  let scheduled = false;
  const text = () => sources.map((n) => n.textContent ?? '').join('');
  bind(kind, (k) => {
    mode = k === 'roll' ? 'roll' : 'numeric';
  });
  if (value !== undefined) {
    bind(value, (v) => {
      latest = v;
    });
  }
  const draw = rollingText(e);
  draw(text(), latest, mode);
  // A run's change (`nodes.ts`'s `runs`) is drawn once the turn's other changes (the value) are in.
  e.$text = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      draw(text(), latest, mode);
    });
  };
}

/** The same roll for Text and controls that own their formatted string. A compound control
 * can supply its own accessible name for the whole value, including a unit or period. */
export function rollingText(e: HTMLElement, spokenByParent = false) {
  let drawnValue: unknown;
  let current = '';
  let slots: HTMLElement[] = [];
  const shown = el('span', 'bl-roll-text');
  shown.setAttribute('aria-hidden', 'true');
  const spoken = spokenByParent ? null : el('span', 'bl-sr-only');
  e.replaceChildren(shown);
  if (spoken) e.appendChild(spoken);
  const slot = (c: string) => {
    const s = el('span', 'bl-roll-slot');
    const glyph = el('span', 'bl-roll-glyph');
    glyph.textContent = c;
    s.appendChild(glyph);
    return s;
  };
  return (next: string, latest: unknown, mode = 'numeric') => {
    if (next === current) return;
    if (spoken) spoken.textContent = next;
    const animate =
      current !== '' &&
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches !== true &&
      typeof e.animate === 'function';
    const up = rollsUp(drawnValue, latest);
    drawnValue = latest;
    if (!animate) {
      slots = mode === 'numeric' ? [...next].map(slot) : [slot(next)];
      shown.replaceChildren(...slots);
      current = next;
      return;
    }
    const play = timing(e);
    const options = { duration: play.duration, easing: play.easing, fill: 'backwards' as const };
    const away = up ? '-100%' : '100%';
    const from = up ? '100%' : '-100%';
    const plan =
      mode === 'numeric' ? numericSlots(current, next) : [{ c: next, index: 0, keep: false }];
    const kept = plan.map(({ c, index, keep }) => {
      const old = slots[index];
      if (keep && old) return old;
      const s = old ?? slot(c);
      if (old) {
        // The old character rolls out of the slot as the new one rolls in, in the same cell.
        for (const glyph of [...old.children] as HTMLElement[]) {
          glyph.setAttribute('data-leaving', '');
          const out = glyph.animate?.(
            [
              { translate: '0 0', opacity: 1 },
              { translate: `0 ${away}`, opacity: 0 },
            ],
            { ...options, fill: 'forwards' },
          );
          if (out) out.onfinish = () => glyph.remove();
          else glyph.remove();
        }
        const glyph = el('span', 'bl-roll-glyph');
        glyph.textContent = c;
        old.appendChild(glyph);
      }
      const incoming = s.lastElementChild as HTMLElement;
      incoming.animate?.(
        [
          { translate: `0 ${from}`, opacity: 0 },
          { translate: '0 0', opacity: 1 },
        ],
        options,
      );
      return s;
    });
    slots = kept;
    shown.replaceChildren(...slots);
    current = next;
  };
}
