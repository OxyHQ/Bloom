// `Slider` on the DOM (Bloom's `slider/Slider.tsx`): a value chosen along a track, by a finger or a pointer anywhere on it, by the arrow
// keys on its thumb, or by a screen reader's increment and decrement.
//
//   label    body-medium, 8 over the track (hidden from assistive technology: the thumb carries the name)
//   track    32 tall (and 32 more over it for the value bubble), the hit area of a press
//   rail     6 tall (`.thickness`), a capsule in the surface colour (hovered: the popover's), an inset shade
//   fill     from the start to the thumb, the accent's gradient (500 to 600, its top highlight), or `.fillTint` / `.tint`'s colour
//   thumb    20 (`.thumbSize`), the card's fill in a hairline (hovered: the border's; dragged: the accent's), its soft shadow, an 8
//            dot in the fill's paint; a key's focus rings it in the accent, 2 off it
//   bubble   the value (`.valueFormat`) 8 over the thumb in a 28 tall chip with its arrow, lifted 2 while dragged or focused
//            (`.showsValue(false)` draws none)
//   disabled half opacity, no press, no keys
//
// Pure flow: the track is one grid cell holding the rail's lane and the thumb's column (bubble over thumb), each laid in the cell; the
// fill is the rail's child as wide as the value's share, and the thumb's column sits at that share of the cell (`inset-inline-start`,
// centred by its own half), so nothing is measured before the first frame. A drag ticks no haptics on the web.

import { bind, el } from './core';
import { color } from './modifiers';
import { type BloomElement, own } from './nodes';
import { callback, type Value } from './reactive';

/** `.size`'s rail and thumb (`geometry` in the kit's Slider). */
const GEOMETRY: Record<string, readonly [number, number]> = {
  xs: [4, 14],
  sm: [4, 16],
  md: [6, 20],
  lg: [8, 24],
  xl: [8, 24],
};

/** The tones a `.tint` names, as the theme's colour of each (the accent is the fill's own gradient). */
const TONE_COLORS: Record<string, string> = {
  neutral: 'var(--foreground)',
  primary: 'var(--primary)',
  support: 'var(--secondary)',
  action: 'var(--tertiary)',
  success: 'var(--success)',
  warning: 'var(--warning)',
  danger: 'var(--error)',
  info: 'var(--info)',
  vivid: 'var(--vivid)',
};

/** `raw` on the slider's steps from `min` (none when `step` is 0), within its ends, with no floating-point drift. */
export function sliderQuantize(raw: number, min: number, max: number, step: number): number {
  const within = (v: number) => Math.min(max, Math.max(min, v));
  if (!(step > 0)) return within(raw);
  const snapped = min + Math.round((raw - min) / step) * step;
  const decimals = (String(step).split('.')[1] ?? '').length;
  return within(decimals > 0 ? Number(snapped.toFixed(decimals)) : snapped);
}

/**
 * `Slider(value, title)`: the binding's number chosen between `.bounds(min, max)` (0 and 100 by default) on `.step`'s steps (1), with
 * the value over its thumb. A drag writes the binding as it moves and `.onCommit` gets the value where it came to rest; a key moves it
 * `.keyboardStep` (a step) and commits at once, Home and End to its ends.
 */
export function Slider(
  binding: readonly [Value<number>, (value: number) => unknown],
  title?: Value<string | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-slider');
  const label = el('div', 'bl-slider-label');
  label.setAttribute('aria-hidden', 'true');
  const track = el('div', 'bl-slider-track');
  const lane = el('div', 'bl-slider-lane');
  const rail = el('div', 'bl-slider-rail');
  const fill = el('div', 'bl-slider-fill');
  rail.appendChild(fill);
  lane.appendChild(rail);
  const column = el('div', 'bl-slider-column');
  const bubble = el('div', 'bl-slider-bubble');
  const bubbleText = el('span', 'bl-slider-bubble-text');
  // The arrow first, so the value's text paints over it where they meet.
  bubble.append(el('span', 'bl-slider-arrow'), bubbleText);
  const thumb = el('div', 'bl-slider-thumb');
  thumb.appendChild(el('span', 'bl-slider-dot'));
  thumb.setAttribute('role', 'slider');
  thumb.tabIndex = 0;
  column.append(bubble, thumb);
  track.append(lane, column);
  e.append(label, track);

  let value = 0;
  let min = 0;
  let max = 100;
  let step = 1;
  let keyStep: number | undefined;
  let disabled = false;
  let name: string | null | undefined;
  let explicitName: string | null | undefined;
  let format: ((value: number) => string) | undefined;
  let commit: ((value: number) => unknown) | undefined;
  let dragging = false;

  const share = (v: number) => (max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0);
  const written = (v: number) => (format ? format(v) : String(v));
  const draw = () => {
    e.style.setProperty('--bl-slider-at', String(share(value)));
    const text = written(value);
    bubbleText.textContent = text;
    thumb.setAttribute('aria-valuemin', String(min));
    thumb.setAttribute('aria-valuemax', String(max));
    thumb.setAttribute('aria-valuenow', String(value));
    if (format) thumb.setAttribute('aria-valuetext', text);
    else thumb.removeAttribute('aria-valuetext');
  };
  const nameIt = () => {
    const spoken = explicitName ?? name;
    if (spoken) thumb.setAttribute('aria-label', spoken);
    else thumb.removeAttribute('aria-label');
  };

  bind(binding[0], (v) => {
    value = typeof v === 'number' && Number.isFinite(v) ? v : min;
    draw();
  });
  if (title !== undefined)
    bind(title, (t) => {
      name = t;
      label.textContent = t ?? '';
      label.hidden = t == null || t === '';
      nameIt();
    });
  else label.hidden = true;

  /** Writes `next` to the binding when it moved; true when it did. */
  const write = (next: number): boolean => {
    if (next === value) return false;
    value = next;
    draw();
    void binding[1](next);
    return true;
  };
  const at = (x: number) => {
    const r = track.getBoundingClientRect();
    const f = r.width > 0 ? Math.min(1, Math.max(0, (x - r.left) / r.width)) : 0;
    const along = getComputedStyle(e).direction === 'rtl' ? 1 - f : f;
    return sliderQuantize(min + along * (max - min), min, max, step);
  };
  const end = () => {
    if (!dragging) return;
    dragging = false;
    e.removeAttribute('data-dragging');
    void commit?.(value);
  };
  track.addEventListener('pointerdown', (event) => {
    if (disabled || event.button > 0) return;
    event.preventDefault();
    track.setPointerCapture?.(event.pointerId);
    dragging = true;
    e.setAttribute('data-dragging', '');
    // The thumb takes the focus a press gives (its ring stays for a key's focus), deferred past the pointer's own focus move.
    thumb.setAttribute('data-pointer', '');
    setTimeout(() => thumb.focus({ preventScroll: true }), 0);
    write(at(event.clientX));
  });
  track.addEventListener('pointermove', (event) => {
    if (dragging) write(at(event.clientX));
  });
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  track.addEventListener('lostpointercapture', end);
  thumb.addEventListener('blur', () => thumb.removeAttribute('data-pointer'));
  thumb.addEventListener('keydown', (event) => {
    if (disabled) return;
    thumb.removeAttribute('data-pointer');
    const by = keyStep ?? step;
    const rtl = getComputedStyle(e).direction === 'rtl';
    let next: number | undefined;
    switch (event.key) {
      case 'ArrowUp':
        next = sliderQuantize(value + by, min, max, step);
        break;
      case 'ArrowDown':
        next = sliderQuantize(value - by, min, max, step);
        break;
      case 'ArrowRight':
        next = sliderQuantize(value + (rtl ? -by : by), min, max, step);
        break;
      case 'ArrowLeft':
        next = sliderQuantize(value - (rtl ? -by : by), min, max, step);
        break;
      case 'PageUp':
        next = sliderQuantize(value + by * 10, min, max, step);
        break;
      case 'PageDown':
        next = sliderQuantize(value - by * 10, min, max, step);
        break;
      case 'Home':
        next = min;
        break;
      case 'End':
        next = max;
        break;
      default:
        return;
    }
    event.preventDefault();
    if (write(next)) void commit?.(next);
  });
  draw();

  const geometry = (rung: string) => {
    const [rail, knob] = GEOMETRY[rung] ?? GEOMETRY.md!;
    e.style.setProperty('--bl-slider-rail-h', `${rail}px`);
    e.style.setProperty('--bl-slider-thumb', `${knob}px`);
  };
  geometry('md');
  const length = (v: string | number) => {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? `${n}px` : String(v);
  };
  const paint = (property: string) => (v: Value<string | null | undefined>) =>
    bind(v, (c) => {
      const css = c ? (color(c) ?? c) : '';
      if (css) e.style.setProperty(property, css);
      else e.style.removeProperty(property);
    });

  return own(
    e,
    {
      bounds: (lower: Value<number>, upper?: Value<number>) => {
        bind(lower, (v) => {
          min = Number(v);
          draw();
        });
        if (upper !== undefined)
          bind(upper, (v) => {
            max = Number(v);
            draw();
          });
      },
      step: (v: Value<number>) =>
        bind(v, (s) => {
          step = Number(s);
        }),
      keyboardStep: (v: Value<number>) =>
        bind(v, (s) => {
          keyStep = Number(s);
        }),
      size: (v: Value<string>) => bind(v, (rung) => geometry(rung ?? 'md')),
      thickness: (v: Value<string | number>) =>
        bind(v, (t) => e.style.setProperty('--bl-slider-rail-h', length(t))),
      thumbSize: (v: Value<string | number>) =>
        bind(v, (t) => e.style.setProperty('--bl-slider-thumb', length(t))),
      tint: (v: Value<string | null | undefined>) =>
        bind(v, (tone) => {
          const css = tone ? TONE_COLORS[tone] : undefined;
          if (css) e.style.setProperty('--bl-slider-tone', css);
          else e.style.removeProperty('--bl-slider-tone');
        }),
      fillTint: paint('--bl-slider-fill-tint'),
      trackTint: paint('--bl-slider-track-tint'),
      thumbTint: paint('--bl-slider-thumb-tint'),
      showsValue: (v: Value<boolean> = true) =>
        bind(v, (shown) => e.toggleAttribute('data-no-value', !shown)),
      onCommit: (action: ((value: number) => unknown) | null | undefined) => {
        commit = callback(action);
      },
      valueFormat: (formatter: ((value: number) => string) | null | undefined) => {
        format = callback(formatter);
        draw();
      },
      label: (v: Value<string | null | undefined>) =>
        bind(v, (l) => {
          explicitName = l;
          nameIt();
        }),
      disabled: (v: Value<boolean> = true) =>
        bind(v, (d) => {
          disabled = !!d;
          e.setAttribute('aria-disabled', disabled ? 'true' : 'false');
          thumb.setAttribute('aria-disabled', disabled ? 'true' : 'false');
          thumb.tabIndex = disabled ? -1 : 0;
          if (disabled) end();
        }),
    },
    'slider',
  );
}
