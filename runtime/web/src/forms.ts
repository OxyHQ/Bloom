// A form's nodes on the DOM (ADR 0004): `Field`, `Label`, `Picker` and `RadioGroup`, the kit's `field/Field.tsx`, `label/Label.tsx`,
// `select/Select.web.tsx` and `radio/Radio.tsx` (with `RadioCard`, `RadioChip` and `RadioSwatch`), without React. Android draws `Field` and
// `Label` the same way (`Inputs.kt`). Their rules are `forms.css` (`paint.ts`, only on a page that draws one).
//
// - **Field**: the label above its control (`body-medium`, a `*` in the error colour when required, 4 under it), then the error (an alert,
//   said when it appears) or the description (`caption-1-medium`, 4 + 1 above it). The control inside takes the label as its name, the
//   hint as its description and the error as its invalid state; with `.multiple()` the label names the group instead.
// - **Picker**: a select's trigger (the pill on the material, `SettingsSelect`'s) with the chosen option's label, else the placeholder in
//   the muted ink, and its list (`listbox.ts`). Its height per size: xs 28, sm 32, md 36, lg 44.
// - **RadioGroup**: one of its options, a radio row each (`RadioIndicator` beside the label and its description), a card, a chip or a
//   colour swatch by `.style`. The group is one tab stop: the arrows and Home and End move the choice, as the kit's roving group does.

import { choice } from './choice';
import { bind, bindClass, type Child, el, insert } from './core';
import { ownCall } from './environment';
import { type Listbox, openListbox } from './listbox';
import { color } from './modifiers';
import { type BloomElement, own, RadioIndicator } from './nodes';
import { $derive, $r, $v, onCleanup, untrack, type Value } from './reactive';
import { type OptionBody, optionsOf } from './segmented';
import { colors } from './tokens.generated';

let ids = 0;
const nextId = (prefix: string) => {
  ids += 1;
  return `bl-${prefix}-${ids.toString(36)}`;
};

/** The rungs a choice control draws (`CHOICE_CONTROL_SIZES`, `SELECT_TRIGGER_SIZE_STYLE`): `xl` is drawn as `lg`. */
const rung = (size: string | null | undefined): string =>
  size === 'xs' || size === 'sm' || size === 'lg' ? size : size === 'xl' ? 'lg' : 'md';

// ---- Label and Field ----------------------------------------------------------------------------

/** The label's text and its required mark, in `e`: the mark shown by what this returns. */
function labelText(
  e: HTMLElement,
  text: Value<string | null | undefined>,
): (required: boolean) => void {
  const words = el('span', 'bl-label-text');
  const star = el('span', 'bl-label-required');
  star.textContent = '*';
  star.setAttribute('aria-hidden', 'true');
  star.hidden = true;
  e.append(words, star);
  bind(text, (t) => {
    words.textContent = t ?? '';
  });
  return (required) => {
    star.hidden = !required;
  };
}

/**
 * `Label(text)`: Bloom's form label (`label/Label.tsx`): `body-medium` in the field's text colour (its placeholder ink when disabled), a `*`
 * in the error colour when required, 4 above what it names. `.size(.xs)` is `body-2-medium`, `.md` and `.lg` `headline-medium`.
 */
export function Label(text: Value<string | null | undefined>): BloomElement {
  const e: BloomElement = el('div', 'bl-label bl-label-sm bl-forms');
  const showRequired = labelText(e, text);
  return own(
    e,
    {
      size: (v: Value<string>) =>
        bind(v, (s) => {
          const r = rung(s);
          for (const n of ['xs', 'sm', 'md'])
            e.classList.toggle(`bl-label-${n}`, n === (r === 'lg' ? 'md' : r));
        }),
      required: (v: Value<boolean> = true) => bind(v, (r) => showRequired(!!r)),
      disabled: (v: Value<boolean> = true) =>
        bind(v, (d) => e.toggleAttribute('data-disabled', !!d)),
    },
    'label',
  );
}

/** The control a field names: its first input, select, choice group or checkbox. */
const CONTROL =
  'input, textarea, select, .bl-select, [role="radiogroup"], [role="checkbox"], [role="switch"], [role="slider"], [role="combobox"]';

/** The nearest element at or above `e`, inside the field, with its own handler for `name` (a text field's `invalid`, a picker's `disabled`). */
function ownerOf(e: Element | null, name: string): BloomElement | null {
  for (let at: Element | null = e; at; at = at.parentElement) {
    if ((at as BloomElement).$own?.[name]) return at as BloomElement;
    if (at.classList.contains('bl-field')) break;
  }
  return null;
}

const set = (target: Element, name: string, value: string | null) => {
  if (value == null) target.removeAttribute(name);
  else target.setAttribute(name, value);
};

/**
 * `Field(label) { control }`: Bloom's `Field` (`field/Field.tsx`): the label above its control, then the error or the description. The
 * control is found once it is built: an input takes the label as its `<label for>`, any other control `aria-labelledby`; the hint is its
 * `aria-describedby`, the error its `aria-invalid` (and a text field's invalid paint), `.required()` its `aria-required`, and the field's
 * `.disabled()` reaches it. `.multiple()`: a field of several controls, its label naming the group (`role="group"`). Each modifier is
 * drawn where it is applied, so the field is right in its first frame.
 */
export function Field(label: Value<string | null | undefined>, ...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-field bl-forms');
  const base = nextId('field');
  let error: string | null | undefined;
  let description: string | null | undefined;
  let required = false;
  let disabled = false;
  let multiple = false;
  let named = false;

  const caption = el('label', 'bl-field-label bl-label bl-label-sm') as HTMLLabelElement;
  caption.id = `${base}-label`;
  const showRequired = labelText(caption, label);
  e.appendChild(caption);
  insert(e, children);
  const hint = el('div', 'bl-field-hint');
  e.appendChild(hint);
  // The control, once what the field holds is built.
  const control = e.querySelector<HTMLElement>(CONTROL);
  const input = control?.matches('input, textarea, select') ?? false;
  const invalidOwner = control ? ownerOf(control, 'invalid') : null;
  const disabledOwner = control ? ownerOf(control, 'disabled') : null;
  let shownInvalid: boolean | null = null;
  let shownDisabled: boolean | null = null;
  // A press on the label focuses a control that is not an input (an input's `<label for>` does it).
  caption.addEventListener('click', () => {
    if (control && !input) control.focus();
  });

  let hintKey = '';
  const draw = () => {
    const failing = typeof error === 'string' && error.length > 0;
    const quiet = !failing && description != null && description !== '';
    // The hint: the error (an alert, a node of its own so a description replaced by an error is announced) or the description.
    const key = failing ? `e:${error}` : quiet ? `d:${description}:${disabled}` : '';
    if (key !== hintKey) {
      hintKey = key;
      hint.replaceChildren();
      if (failing) {
        const alert = el('div', 'bl-field-error');
        alert.id = `${base}-error`;
        alert.setAttribute('role', 'alert');
        alert.textContent = error ?? '';
        hint.appendChild(alert);
      } else if (quiet) {
        const words = el('div', 'bl-field-description');
        words.id = `${base}-description`;
        words.textContent = description ?? '';
        words.toggleAttribute('data-disabled', disabled);
        hint.appendChild(words);
      }
    }
    const by = failing ? `${base}-error` : quiet ? `${base}-description` : null;
    showRequired(required);
    caption.hidden = !named;
    caption.toggleAttribute('data-disabled', disabled);
    set(e, 'role', multiple ? 'group' : null);
    set(e, 'aria-labelledby', multiple && named ? caption.id : null);
    set(e, 'aria-describedby', multiple ? by : null);
    if (!control) return;
    if (input && !multiple) {
      if (!control.id) control.id = base;
      caption.htmlFor = control.id;
    } else caption.removeAttribute('for');
    set(control, 'aria-labelledby', !multiple && named && !input ? caption.id : null);
    set(control, 'aria-describedby', multiple ? null : by);
    set(control, 'aria-invalid', failing ? 'true' : null);
    set(control, 'aria-required', required ? 'true' : null);
    if (invalidOwner && shownInvalid !== failing) {
      shownInvalid = failing;
      ownCall(invalidOwner, 'invalid', [failing]);
    }
  };
  bind(label, (l) => {
    named = l != null;
    draw();
  });
  return own(
    e,
    {
      description: (v: Value<string | null | undefined>) =>
        bind(v, (d) => {
          description = d;
          draw();
        }),
      error: (v: Value<string | null | undefined>) =>
        bind(v, (m) => {
          error = m;
          draw();
        }),
      required: (v: Value<boolean> = true) =>
        bind(v, (r) => {
          required = !!r;
          draw();
        }),
      multiple: (v: Value<boolean> = true) =>
        bind(v, (m) => {
          multiple = !!m;
          draw();
        }),
      disabled: (v: Value<boolean> = true) =>
        bind(v, (d) => {
          disabled = !!d;
          draw();
          // The field's own `.disabled()` reaches a control that does not take it from the environment (a picker, a radio group).
          if (disabledOwner && shownDisabled !== disabled) {
            shownDisabled = disabled;
            ownCall(disabledOwner, 'disabled', [disabled]);
          }
        }),
    },
    'field',
  );
}

// ---- Picker -------------------------------------------------------------------------------------

const CHEVRON = 'M4 7L7.29289 10.2929C7.68342 10.6834 8.31658 10.6834 8.70711 10.2929L12 7';
const SVG_NS = 'http://www.w3.org/2000/svg';

function chevron(): SVGSVGElement {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 16 16');
  s.setAttribute('fill', 'none');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'bl-picker-chevron');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', CHEVRON);
  p.setAttribute('stroke', 'var(--bl-select-chevron)');
  p.setAttribute('stroke-width', '2');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  s.appendChild(p);
  return s;
}

/** A static copy of an option's leading view, for its list row and the trigger (a glyph, a flag). */
function copyOf(views: readonly Child[] | undefined): Element | null {
  if (!views) return null;
  const holder = el('span', 'bl-picker-leading');
  holder.setAttribute('aria-hidden', 'true');
  for (const view of views.flat(4)) {
    const node = typeof view === 'function' ? untrack(view as () => unknown) : view;
    if (node instanceof globalThis.Node) holder.appendChild(node.cloneNode(true));
  }
  return holder.childNodes.length > 0 ? holder : null;
}

/**
 * `Picker($selection, Option(value, label)…)`: Bloom's `Select` (`select/Select.web.tsx`): the trigger shows the chosen option's label (and
 * its leading view), the placeholder while none is, and toggles its list. Enter, Space and the arrows open it from the keyboard.
 * `.presented($open)` is whether the list is open, both ways.
 */
export function Picker<V>(
  selection: readonly [Value<V | null | undefined>, (value: V) => unknown],
  ...children: Child[]
): BloomElement {
  const e: BloomElement = el('button', 'bl-select bl-picker bl-select-md bl-forms');
  const button = e as HTMLButtonElement;
  button.type = 'button';
  e.setAttribute('aria-haspopup', 'listbox');
  e.setAttribute('aria-expanded', 'false');
  const field = el('span', 'bl-select-field bl-material');
  const leading = el('span', 'bl-picker-chosen');
  const value = el('span', 'bl-select-value');
  field.append(leading, value, chevron());
  e.append(field);
  // The options, followed when they are written in a `for` over the screen's data.
  const items = $derive((): OptionBody[] => optionsOf(children));
  let placeholder: string | null | undefined;
  let at = -1;
  let labels: (string | null | undefined)[] = [];
  const chosenIndex = () => {
    const current = $v(selection[0]);
    return current == null
      ? -1
      : items().findIndex((option) => Object.is($v(option.value), current));
  };
  const draw = () => {
    const chosen = at >= 0;
    value.textContent = chosen ? (labels[at] ?? '') : (placeholder ?? '');
    value.classList.toggle('bl-picker-placeholder', !chosen);
    const mark = chosen ? copyOf(untrack(items)[at]?.leading) : null;
    leading.replaceChildren(...(mark ? [mark] : []));
    leading.hidden = mark === null;
  };
  bind(
    $r(() => [chosenIndex(), items().map((option) => $v(option.label))] as const),
    ([index, words]) => {
      at = index;
      labels = words;
      draw();
    },
  );
  let open: Listbox | null = null;
  let keyboard = false;
  let presented: ((open: boolean) => unknown) | null = null;
  const close = () => {
    if (!open) return;
    open.close();
    open = null;
    e.setAttribute('aria-expanded', 'false');
    presented?.(false);
  };
  const openList = (fromKeyboard: boolean) => {
    if (open || button.disabled) return;
    const at = untrack(chosenIndex);
    open = openListbox({
      anchor: e,
      label: e.getAttribute('aria-label') ?? placeholder ?? '',
      options: untrack(items).map((option, i) => ({
        value: String(i),
        label: untrack(() => $v(option.label)) ?? '',
        leading: option.leading ? () => copyOf(option.leading) ?? el('span') : undefined,
        disabled: untrack(() => !!$v(option.disabled ?? false)),
      })),
      selected: String(at),
      keyboard: fromKeyboard,
      choose: (v) => {
        const option = untrack(items)[Number(v)];
        if (option) void selection[1](untrack(() => $v(option.value)) as V);
      },
      dismiss: close,
    });
    e.setAttribute('aria-expanded', 'true');
    presented?.(true);
  };
  e.addEventListener('click', () => {
    const fromKeyboard = keyboard;
    keyboard = false;
    if (open) close();
    else openList(fromKeyboard);
  });
  e.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Enter' || event.key === ' ') {
      if (!open) keyboard = true;
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (open) open.focus();
    else openList(true);
  });
  onCleanup(close);
  return own(
    e,
    {
      placeholder: (v: Value<string | null | undefined>) =>
        bind(v, (p) => {
          placeholder = p;
          draw();
        }),
      size: (v: Value<string>) =>
        bind(v, (s) => {
          for (const n of ['xs', 'sm', 'md', 'lg'])
            e.classList.toggle(`bl-select-${n}`, n === rung(s));
        }),
      disabled: (v: Value<boolean> = true) =>
        bind(v, (d) => {
          button.disabled = !!d;
          e.classList.toggle('bl-disabled', !!d);
          if (d) close();
        }),
      presented: (binding: readonly [Value<boolean>, (open: boolean) => unknown]) => {
        presented = binding[1];
        bind(binding[0], (want) => {
          if (want && !open) openList(false);
          else if (!want && open) close();
        });
      },
    },
    'picker',
  );
}

// ---- RadioGroup ---------------------------------------------------------------------------------

/** A swatch's disc and its centre dot, by size (`RadioSwatch`). */
const SWATCH_DOT: Record<string, number> = { xs: 6, sm: 6, md: 8, lg: 10 };

/** A colour token (`blue`, `primary`) as its CSS value, a literal passed as written. */
const paint = (name: string | null | undefined): string =>
  name == null ? 'var(--primary)' : (colors[name] ?? name);

/**
 * `RadioGroup($selection, Option(value, label)…)`: Bloom's `RadioGroup` (`radio/Radio.tsx`): its options in a column 8 apart (a wrapping row
 * for chips and swatches), the chosen one checked. `.style(.card)` draws each as a card with its dot at the end, `.chip` as a pill,
 * `.swatch` as a disc of the option's `.tint` (its label the name, nothing drawn beside it). The group is one tab stop on the chosen
 * option (else the first enabled one); the arrows move the choice and wrap, Home and End jump.
 */
export function RadioGroup<V>(
  selection: readonly [Value<V | null | undefined>, (value: V) => unknown],
  ...children: Child[]
): BloomElement {
  const e: BloomElement = el(
    'div',
    'bl-radio-group bl-radio-group-default bl-radio-group-md bl-forms',
  );
  e.setAttribute('role', 'radiogroup');
  const items = optionsOf(children);
  const pick = choice<V | null | undefined>(
    selection as readonly [Value<V | null | undefined>, (next: V | null | undefined) => unknown],
  );
  let groupOff = false;
  let chosen = -1;
  const optionOff: boolean[] = items.map(() => false);
  const marks: BloomElement[] = [];
  const dots: HTMLElement[] = [];
  const off = (i: number) => groupOff || optionOff[i] === true;
  const enabled = () => items.map((_, i) => (off(i) ? -1 : i)).filter((i) => i >= 0);
  // The rows' state: checked, disabled, and the one tab stop (the chosen option, else the first enabled one).
  const paintRows = () => {
    const open = enabled();
    const stop = open.includes(chosen) ? chosen : (open[0] ?? -1);
    rows.forEach((row, i) => {
      row.setAttribute('aria-checked', i === chosen ? 'true' : 'false');
      row.setAttribute('aria-disabled', off(i) ? 'true' : 'false');
      row.tabIndex = i === stop ? 0 : -1;
      const mark = marks[i];
      if (mark) ownCall(mark, 'disabled', [off(i)]);
    });
    e.setAttribute('aria-disabled', groupOff ? 'true' : 'false');
  };
  const rows: HTMLDivElement[] = items.map((option, i) => {
    const row = el('div', 'bl-radio-option');
    row.setAttribute('role', 'radio');
    const mark = RadioIndicator($r(() => Object.is($v(option.value), pick.shown())));
    marks.push(mark);
    // The mark sits in a box of the label's line height, centred on its first line.
    const markBox = el('span', 'bl-radio-option-mark');
    markBox.appendChild(mark);
    const disc = el('span', 'bl-radio-swatch');
    disc.setAttribute('aria-hidden', 'true');
    const dot = el('span', 'bl-radio-swatch-dot');
    dots.push(dot);
    disc.appendChild(dot);
    const text = el('span', 'bl-radio-option-text');
    const title = el('span', 'bl-radio-option-label');
    const detail = el('span', 'bl-radio-option-description');
    text.append(title, detail);
    row.append(markBox, disc, text);
    bind(option.label, (l) => {
      title.textContent = l ?? '';
      row.setAttribute('aria-label', l ?? '');
    });
    bind(option.description ?? null, (d) => {
      detail.textContent = d ?? '';
      detail.hidden = d == null || d === '';
    });
    bind(option.tint ?? null, (t) => disc.style.setProperty('--bl-swatch', paint(t)));
    if (option.foreground !== undefined) {
      bind(option.foreground, (ink) => {
        title.style.color = color(ink) ?? '';
      });
    }
    row.addEventListener('click', () => {
      if (off(i)) return;
      pick.choose(untrack(() => $v(option.value)) as V);
    });
    return row;
  });
  e.append(...rows);
  items.forEach((option, i) => {
    bind(option.disabled ?? false, (d) => {
      optionOff[i] = !!d;
      paintRows();
    });
  });
  bind(
    $r(() => items.findIndex((option) => Object.is($v(option.value), pick.shown()))),
    (index) => {
      chosen = index;
      paintRows();
    },
  );
  const setSize = (size: string) => {
    for (const n of ['xs', 'sm', 'md', 'lg']) e.classList.toggle(`bl-radio-group-${n}`, n === size);
    for (const mark of marks) ownCall(mark, 'size', [size]);
    for (const dot of dots) dot.style.setProperty('--bl-swatch-dot', `${SWATCH_DOT[size] ?? 8}px`);
  };
  setSize('md');
  e.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const open = enabled();
    if (open.length === 0) return;
    const current = rows.indexOf(event.target as HTMLDivElement);
    const from = open.indexOf(current);
    if (from < 0) return;
    const rtl = getComputedStyle(e).direction === 'rtl';
    let next: number | undefined;
    if (event.key === 'Home') next = open[0];
    else if (event.key === 'End') next = open[open.length - 1];
    else if (event.key === ' ') next = current;
    else {
      const step =
        event.key === 'ArrowDown'
          ? 1
          : event.key === 'ArrowUp'
            ? -1
            : event.key === 'ArrowRight'
              ? rtl
                ? -1
                : 1
              : event.key === 'ArrowLeft'
                ? rtl
                  ? 1
                  : -1
                : 0;
      if (!step) return;
      next = open[(from + step + open.length) % open.length];
    }
    if (next === undefined) return;
    event.preventDefault();
    rows[next]?.focus({ preventScroll: true });
    const option = items[next];
    if (option) pick.choose(untrack(() => $v(option.value)) as V);
  });
  return own(
    e,
    {
      style: (v: Value<string>) =>
        bind(v, (style) => {
          for (const n of ['default', 'card', 'chip', 'swatch'])
            e.classList.toggle(`bl-radio-group-${n}`, n === (style ?? 'default'));
        }),
      size: (v: Value<string>) => bind(v, (size) => setSize(rung(size))),
      tint: (v: Value<string>) => bindClass(e, 'bl-tone-', v),
      disabled: (v: Value<boolean> = true) =>
        bind(v, (d) => {
          groupOff = !!d;
          paintRows();
        }),
    },
    'radioGroup',
  );
}
