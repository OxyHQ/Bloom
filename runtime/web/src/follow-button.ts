// `FollowButton($following, { label:, followingLabel:, accessibilityLabel:, accessibilityHint:, disabled: })` (the old kit's
// `media-header` FollowButton, Android's `FollowButton` in `Views.kt`): a toggle on a button of the app's own `Button`, so it
// presses, focuses, disables and paints as every button does.
//
//   labels    both laid out in one cell, so the button is the longer one's width and never jumps as it toggles; the one shown
//             slides in 8 and fades over 180 ms (`ease-out`), the other slides out; no motion under reduced motion. They are the
//             button's own label: its type, its padding and its ink at each size, nothing of their own (ADR 0015's one Button),
//             semibold by default through the Button's `.weight`.
//   paint     the one glass base of every Button (ADR 0015): Follow is the style and tint it is given (`solid` and `action`
//             at `sm` by default: the glass in the theme's tertiary, its label the tertiary's own ink, as Follow always was in
//             Oxy's apps), Following the neutral glass (`glass`, `neutral`), as Edit Profile is. `.size` and `.shape` are the Button's own.
//   press     writes the binding's opposite; a disabled or loading one takes none. The press is the button's own: a pressable
//             around it (a row's `.onPress`) leaves a click on a control to the control (`inner-press.ts`).
//   a11y      a switch, checked while following, named by `accessibilityLabel` (else the label shown) and described by its hint.
//
// The record may itself be a getter: the compiler hands `$r(() => ({ label: …, accessibilityLabel: `${name}` }))` when a field reads
// state or the locale, and each field is then read through it, so a label in the app's language is the one drawn, not `Follow`.

import { bind, el } from './core';
import { m$weight } from './modifiers';
import { Button, own, type BloomElement } from './nodes';
import { $r, $v, isGetter, type Value } from './reactive';

/** What the record of `FollowButton` may hold, each a value or a getter. */
export interface FollowButtonOptions {
  label?: Value<string>;
  followingLabel?: Value<string>;
  accessibilityLabel?: Value<string | null | undefined>;
  accessibilityHint?: Value<string | null | undefined>;
  disabled?: Value<boolean>;
}

/** The record's fields, each a value or a getter: a record handed as a getter has each field read through it. */
function optionsOf(record: Value<FollowButtonOptions | null | undefined>): FollowButtonOptions {
  if (!isGetter(record)) return record ?? {};
  const field = <K extends keyof FollowButtonOptions>(key: K) =>
    $r(() => $v($v(record)?.[key] as Value<unknown>)) as FollowButtonOptions[K];
  return {
    label: field('label'),
    followingLabel: field('followingLabel'),
    accessibilityLabel: field('accessibilityLabel'),
    accessibilityHint: field('accessibilityHint'),
    disabled: field('disabled'),
  };
}

/** A follow button's sizes as the Button's three. */
const FOLLOW_SIZES: Readonly<Record<string, string>> = {
  sm: 'compact',
  md: 'regular',
  lg: 'large',
};

/** The label's slide (`translateY`) and the fade, as Android's. */
const SLIDE_PX = 8;
const DURATION_MS = 180;

function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function FollowButton(
  binding: readonly [Value<boolean>, (on: boolean) => unknown],
  record: Value<FollowButtonOptions | null | undefined> = {},
): BloomElement {
  const options = optionsOf(record);
  // One grid cell holding both labels: the cell is the wider one's, the stack is the old kit's.
  const stack = el('span', 'bl-follow-labels');
  stack.style.display = 'inline-grid';
  stack.style.overflow = 'hidden';
  // Plain spans, not Bloom texts (`bl-text`, the language's 13 by default): they take the Button's label type (its size's).
  const idle = el('span', 'bl-follow-label');
  const active = el('span', 'bl-follow-label');
  for (const label of [idle, active]) {
    label.style.gridArea = '1 / 1';
    label.style.whiteSpace = 'nowrap';
    label.style.textAlign = 'center';
    label.setAttribute('aria-hidden', 'true');
  }
  stack.append(idle, active);
  // The Button itself: its label slot holds the two words, and every size, shape, padding, type and paint is the Button's.
  const e = Button(stack);
  e.classList.add('bl-follow-button');
  e.setAttribute('role', 'switch');
  const base = { ...e.$own };
  // The Button's three sizes (ADR 0015), so a Follow stands as high as the Buttons beside it: sm compact, md regular, lg large.
  const sizeOf = (size: string) => FOLLOW_SIZES[size] ?? size;
  base.size?.(sizeOf('sm') as never);
  // Follow's look, the app's to choose; Following is always the neutral glass.
  let style = 'solid';
  let tint = 'action';
  // Semibold by default, as the old kit's `FollowLabel`: the Button's own `.weight` (the universal text trait), which an app's
  // `.weight(…)` on the toggle replaces.
  m$weight(e, 'semibold');

  let on = false;
  let idleText = 'Follow';
  let activeText = 'Following';
  let name: string | null | undefined;
  let hint: string | null | undefined;
  let disabled = false;
  let loading = false;

  const draw = () => {
    const motion = reducedMotion()
      ? 'none'
      : `transform ${DURATION_MS}ms ease-out, opacity ${DURATION_MS}ms ease-out`;
    idle.textContent = idleText;
    active.textContent = activeText;
    idle.style.transition = active.style.transition = motion;
    idle.style.opacity = on ? '0' : '1';
    idle.style.transform = on ? `translateY(-${SLIDE_PX}px)` : 'translateY(0)';
    active.style.opacity = on ? '1' : '0';
    active.style.transform = on ? 'translateY(0)' : `translateY(${SLIDE_PX}px)`;
    e.setAttribute('aria-checked', on ? 'true' : 'false');
    base.style?.((on ? 'glass' : style) as never);
    base.tint?.((on ? 'neutral' : tint) as never);
    e.setAttribute('aria-label', name ?? (on ? activeText : idleText));
    if (hint) e.setAttribute('aria-description', hint);
    else e.removeAttribute('aria-description');
    (e as HTMLButtonElement).disabled = disabled || loading;
  };

  bind(binding[0], (value) => {
    on = !!value;
    draw();
  });
  const option = <T>(value: Value<T> | undefined, apply: (v: T) => void) => {
    if (value === undefined) return;
    bind(value, (v) => {
      apply(v);
      draw();
    });
  };
  option(options.label, (v) => {
    idleText = String(v ?? '');
  });
  option(options.followingLabel, (v) => {
    activeText = String(v ?? '');
  });
  option(options.accessibilityLabel, (v) => {
    name = v;
  });
  option(options.accessibilityHint, (v) => {
    hint = v;
  });
  option(options.disabled, (v) => {
    disabled = !!v;
  });
  e.addEventListener('click', () => {
    if (disabled || loading) return;
    void binding[1](!on);
  });
  draw();
  return own(e, {
    size: (v: Value<string>) => bind(v, (value) => base.size?.(sizeOf(value) as never)),
    style: (v: Value<string>) =>
      bind(v, (value) => {
        style = value;
        draw();
      }),
    tint: (v: Value<string>) =>
      bind(v, (value) => {
        tint = value;
        draw();
      }),
    loading: (v: Value<boolean>) =>
      bind(v, (busy) => {
        loading = !!busy;
        base.loading?.(busy as never);
        draw();
      }),
  });
}
