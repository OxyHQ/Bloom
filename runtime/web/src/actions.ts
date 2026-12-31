// A post's action bar on the DOM (Mention's G15): `ActionBar { Action(.like, "Like").count(3).active(true) … }.trailing(…).countFormat(f)`.
// Each action is Bloom's Button (ADR 0015): `Button(glyph, count).style(.plain).size(.compact)`, its ink the neutral tint at rest and its tone's
// when it is on (`.selected`), the count tabular and semibold when on; the bar only lays the actions out (bled so the first glyph lines up
// with the content) and sets their glyph's size (`ActionBar.size`, the original `EngagementBar`'s rungs, 20 at `md`). An action that asks
// for them (`EngagementAction`'s `popOnActivate`, `rollCount`) pops its glyph when a press turns it on and rolls its count to the value the
// press brought; nothing animates a change no press made. The bar's layout and the two animations are `nodes.css`'s (`/*needs:bl-actionbar*/`).

import { bind, type Child, el, insert } from './core';
import { applyAdaptiveControls } from './environment';
import { Button, Icon, own, type BloomElement } from './nodes';
import { spinnerGlyph } from './spinner';
import { $r, $signal, $v, effect, type Value, callback, untrack } from './reactive';
import { motion } from './tokens.generated';

/** A tone's colour role (`spec.toneRole`); a tone that is a role already (`error`, `success`) is its own. */
const TONE_ROLE: Record<string, string> = {
  accent: 'primary',
  vivid: 'primary',
  support: 'secondary',
  action: 'tertiary',
  danger: 'error',
  neutral: 'foreground',
};

type CountFormat = (count: number) => string;

interface Bar extends BloomElement {
  $format?: CountFormat;
}

/** The size rungs of the bar (`ActionBar.size`): the glyph's and the count's, in px. */
const SIZES: Readonly<Record<string, readonly [number, number]>> = {
  xs: [12, 12],
  sm: [18, 12],
  md: [20, 13],
  lg: [28, 13],
  xl: [28, 13],
};

/**
 * `ActionBar { … }`: the actions of a post, in a row bled 6 on both sides; `.trailing { … }` goes to the far edge, `.countFormat(f)` writes every
 * action's count (`25360` as `25.4K`), `.axis(.vertical)` stacks them (a video's column), `.tint(.onImage)` draws them white over a picture, and
 * `.showZeroCounts()` shows a count of 0.
 */
export function ActionBar(...children: Child[]): BloomElement {
  const e: Bar = el('div', 'bl-actionbar');
  applyAdaptiveControls(e);
  const row = el('div', 'bl-actionbar-row');
  const tail = el('div', 'bl-actionbar-trailing');
  tail.hidden = true;
  tail.classList.add('bl-hidden');
  insert(row, children);
  e.append(row, tail);
  // Each action draws its count again, untracked: the bar's `.countFormat` and `.showZeroCounts` are applied where the bar is built, often
  // inside a region of the view around it (a post row's `$r(() => blocks(…))`), and a count read there subscribed that region to every
  // action's count. A like changed the count, the row was built again, and its heart was a new one born liked: no pop, no roll
  // (mention.org's post rows, 2026-12-14). Each action's own effect follows its count.
  const redraw = () =>
    untrack(() => {
      for (const a of e.querySelectorAll<BloomElement>('.bl-action')) a.$own?.redraw?.();
    });
  return own(e, {
    // `.trailing { Save; if canTranslate { Translate } }`: every view the builder gives, not only its first (a post's translate and insights
    // went missing after Save).
    trailing: (...views: Child[]) => {
      tail.replaceChildren();
      insert(tail, views);
      tail.hidden = false;
      tail.classList.remove('bl-hidden');
    },
    countFormat: (format: Value<CountFormat>) =>
      bind(format, (f) => {
        e.$format = f;
        redraw();
      }),
    size: (v: Value<string>) =>
      bind(v, (size) => {
        const [glyph, count] = SIZES[size] ?? SIZES.md!;
        e.style.setProperty('--bl-act-icon', `${glyph}px`);
        e.style.setProperty('--bl-act-count', `${count}px`);
      }),
    axis: (v: Value<string>) =>
      bind(v, (axis) => e.classList.toggle('bl-actionbar-vertical', axis === 'vertical')),
    tint: (v: Value<string>) =>
      bind(v, (tint) => e.classList.toggle('bl-actionbar-onimage', tint === 'onImage')),
    showZeroCounts: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        e.dataset.zeros = on ? 'true' : 'false';
        redraw();
      }),
  });
}

/** How long a count's roll runs (`spec.motion.roll`, the CSS's `--motion-roll`): its outgoing text leaves the action when it ends. */
const ROLL_MS = motion.roll!.duration;

function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/**
 * `Action(.like, "Like").count(3).active(true).tint(.error).onPress { … }`: a glyph, its count (a count of 0 shows when the bar says
 * `.showZeroCounts()`), its active state (the glyph's filled form and the tone's text colour, the count semibold) and its tone. The label
 * names it for a screen reader.
 *
 * `.popOnActivate()` pops the glyph (it dips, swells past full size and settles while a ring of its colour bursts outward) when a press
 * turns the action on; `.rollCount()` rolls the count from the value it had at the press to the one the press brought (a rising count
 * enters from below, a falling one from above). Neither plays for a change no press made (a refetch, a recycled row), nor under reduced
 * motion. `EngagementAction`'s `popOnActivate` and `rollCount`.
 *
 * `.loading(busy)` draws Bloom's spinner (16, in the resting colour) in the glyph's place and takes no press while it is busy
 * (`EngagementAction`'s `busy`: a translation being asked for).
 */
export function Action(
  glyph: Value<string>,
  label: Value<string>,
  count?: Value<number | null>,
): BloomElement {
  const icon = el('span', 'bl-action-glyph');
  const countText = el('span', 'bl-action-count');
  const e: BloomElement = Button(icon, countText);
  e.classList.add('bl-action');
  const [filled, setFilled] = $signal<string | null>(null);
  const [active, setActive] = $signal(false);
  const [tone, setTone] = $signal('accent');
  const [amount, setAmount] = $signal<number | null>(
    count === undefined ? null : ($v(count) ?? null),
  );
  let pops = false;
  let rolls = false;
  /** The press waiting for what it brings: whether it found the action off, and the count it found. */
  let press: { off: boolean; count: number | null; label: string | null } | null = null;
  /** The count's text as drawn (`null` while no count shows). */
  let drawn: string | null = null;
  const glyphIcon = Icon($r(() => (active() && filled() ? filled()! : $v(glyph))));
  icon.appendChild(glyphIcon);
  // The Button's configuration: plain, compact, the neutral ink at rest and the tone's when on, announced as pressed when on.
  const button = e.$own!;
  button.style!('plain' as never);
  button.size!('compact' as never);
  button.tint!($r(() => (active() ? tone() : 'neutral')) as never);
  button.selected!(active as never);
  // Its hover is its tone's colour at the plain button's 13%, at rest too (the original's like turns red under the pointer): `nodes.css`.
  bind(tone, (t) => e.style.setProperty('--bl-action-tone', `var(--${TONE_ROLE[t] ?? t})`));
  let busy = false;
  bind(label, (l) => e.setAttribute('aria-label', l));
  if (count !== undefined) bind(count, (c) => setAmount(c ?? null));
  const roll = (from: string, to: string, up: boolean) => {
    const outgoing = el('span', 'bl-action-roll-out');
    outgoing.setAttribute('aria-hidden', 'true');
    outgoing.textContent = from;
    const incoming = el('span', 'bl-action-roll-in');
    incoming.textContent = to;
    countText.classList.toggle('bl-action-roll-down', !up);
    countText.replaceChildren(incoming, outgoing);
    countText.classList.add('bl-action-rolling');
    // The roll lands: the outgoing text leaves, unless a newer count was drawn over it meanwhile.
    setTimeout(() => {
      if (!outgoing.isConnected) return;
      countText.replaceChildren(to);
      countText.classList.remove('bl-action-rolling', 'bl-action-roll-down');
    }, ROLL_MS);
  };
  const draw = () => {
    const n = amount();
    const bar = e.closest<Bar>('.bl-actionbar');
    const zeros = bar?.dataset.zeros === 'true';
    const shown = n !== null && (n !== 0 || zeros);
    const text = shown ? (bar?.$format ?? String)(n!) : null;
    countText.hidden = !shown;
    const pressed = press;
    if (
      pressed !== null &&
      rolls &&
      text !== null &&
      pressed.label !== null &&
      pressed.label !== text &&
      !reducedMotion()
    ) {
      press = null;
      roll(pressed.label, text, (n ?? 0) > (pressed.count ?? 0));
    } else if (text !== drawn) {
      countText.classList.remove('bl-action-rolling', 'bl-action-roll-down');
      countText.textContent = text ?? '';
    }
    drawn = text;
  };
  effect(draw);
  let handler: (() => unknown) | null | undefined;
  // The action is the innermost pressable: a pressable around it (a post row's `.onPress`, which opens the post) leaves the click
  // to the button, as a nested press does on Android (`inner-press.ts`).
  e.addEventListener('click', () => {
    if (busy) return;
    press = pops || rolls ? { off: !active(), count: amount(), label: drawn } : null;
    if (handler) void handler();
  });
  return own(e, {
    redraw: draw,
    count: (v: Value<number | null>) => bind(v, (c) => setAmount(c ?? null)),
    active: (v: Value<boolean>) =>
      bind(v, (on) => {
        const was = active();
        setActive(!!on);
        e.classList.toggle('bl-action-on', !!on);
        // The pop plays when a press turns the action on, not when its props arrive on (a liked post's first render, a refetch). Turned
        // off (an unlike, or a like the server refused and the write rolled back), it stops where it is and the glyph is at rest.
        if (pops && on && !was && press?.off && !reducedMotion()) {
          e.classList.remove('bl-action-pop');
          void e.offsetWidth;
          e.classList.add('bl-action-pop');
        } else if (!on) {
          e.classList.remove('bl-action-pop');
        }
        if (!rolls) press = null;
      }),
    activeIcon: (v: Value<string>) => bind(v, (p) => setFilled(p)),
    loading: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        busy = !!on;
        // The glyph gives way to Bloom's spinner; the count stays, and a press does nothing while it is busy.
        e.toggleAttribute('aria-busy', busy);
        icon.replaceChildren(busy ? spinnerGlyph(16) : glyphIcon);
      }),
    popOnActivate: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        pops = !!on;
      }),
    rollCount: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        rolls = !!on;
      }),
    tint: (v: Value<string>) => bind(v, (t) => setTone(t)),
    onPress: (action: (() => unknown) | null | undefined) => {
      handler = callback(action);
    },
  });
}
