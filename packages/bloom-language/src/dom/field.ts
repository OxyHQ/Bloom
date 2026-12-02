// A field on the DOM (ADR 0004): Bloom's `Field` (`field/Field.tsx`) without React. The label above
// its control, the control, and a description or an error under it, all wired to the control as
// Bloom's field context does (`field/context.ts`):
//
// - **The label** (Bloom's `Label`: body-medium in the field's text colour, 4px above, quiet when
//   disabled; `.required()` adds the error-coloured asterisk 2px after it, named "required"). It
//   names the control: a text field inside takes it as its `aria-label`, its id is the field's,
//   and its `aria-describedby` the description or error showing.
// - **The hint**: caption-1-medium 4px under the control (and its own 1px): the error (`.error`,
//   an `alert`, the field's error colour), which also makes the control invalid; else
//   `.description` (the hint colour, quiet when disabled).
// - **Its constraints**: `.disabled()` (its own, or one above it) and the error reach the control.
//   `.multiple()` makes it a group its label names and its hint describes, and its controls get no
//   id of their own.
//
// The controls it wires are the text fields it holds when it is built (a field's control is not
// drawn later). Others draw as they are.

import { bind, el, insert, type Child } from './core';
import { taker } from './environment';
import type { BloomElement } from './nodes';
import { $signal, $v, effect, type Value } from './reactive';
import { TEXT_FIELD_WORDS } from './text-field.generated';

/** What a field hands the control it holds, each read where it is used. */
export interface FieldControl {
  readonly id: () => string | undefined;
  readonly describedBy: () => string | undefined;
  readonly labelText: () => string | undefined;
  readonly invalid: () => boolean;
  readonly required: () => boolean;
  readonly disabled: () => boolean;
}

/** A control a field wires (a text field). */
export interface FieldControlled extends BloomElement {
  $field?: (control: FieldControl) => void;
}

let fields = 0;

/** `Field(label) { control }`: Bloom's field round a control. */
export function Field(label: Value<string | null | undefined>, ...children: Child[]): BloomElement {
  const base = `bloom-field-${++fields}`;
  const labelId = `${base}-label`;
  const e: BloomElement = el('div', 'bl-field');
  const [error, setError] = $signal<string | null | undefined>(undefined);
  const [description, setDescription] = $signal<string | null | undefined>(undefined);
  const [required, setRequired] = $signal(false);
  const [disabled, setDisabled] = $signal(false);
  const [multiple, setMultiple] = $signal(false);
  const hasError = () => {
    const v = error();
    return typeof v === 'string' && v.length > 0;
  };
  const describedBy = () =>
    hasError() ? `${base}-error` : description() != null ? `${base}-description` : undefined;

  // The label: its text, then the required asterisk.
  const head = el('div', 'bl-field-label');
  head.setAttribute('dir', 'auto');
  const words = document.createTextNode('');
  head.appendChild(words);
  const mark = el('span', 'bl-field-required');
  mark.setAttribute('aria-label', TEXT_FIELD_WORDS.required);
  mark.textContent = '*';
  bind(label, (v) => {
    words.data = v ?? '';
    head.hidden = v == null;
  });
  effect(() => {
    head.id = labelId;
    head.classList.toggle('bl-field-quiet', disabled());
    if (required()) head.appendChild(mark);
    else mark.remove();
  });
  e.appendChild(head);
  insert(e, children);

  // The hint: the error (an alert), else the description. A different element for each, so an
  // error that replaces a description is said as a new alert.
  let hint: HTMLElement | null = null;
  effect(() => {
    const wrong = hasError();
    const text = wrong ? error() : description();
    hint?.remove();
    hint = null;
    if (text == null) return;
    hint = el('div', wrong ? 'bl-field-hint bl-field-error' : 'bl-field-hint');
    hint.setAttribute('dir', 'auto');
    hint.id = wrong ? `${base}-error` : `${base}-description`;
    if (wrong) hint.setAttribute('role', 'alert');
    else hint.classList.toggle('bl-field-quiet', disabled());
    hint.textContent = text;
    e.appendChild(hint);
  });

  // A group of several controls: its label names it and its hint describes it.
  effect(() => {
    const group = multiple();
    if (group) {
      e.setAttribute('role', 'group');
      e.setAttribute('aria-labelledby', labelId);
      const by = describedBy();
      if (by) e.setAttribute('aria-describedby', by);
      else e.removeAttribute('aria-describedby');
    } else {
      for (const a of ['role', 'aria-labelledby', 'aria-describedby']) e.removeAttribute(a);
    }
  });

  const control: FieldControl = {
    id: () => (multiple() ? undefined : base),
    describedBy: () => (multiple() ? undefined : describedBy()),
    labelText: () => {
      const v = $v(label);
      return typeof v === 'string' ? v : undefined;
    },
    invalid: hasError,
    required,
    disabled,
  };
  for (const c of e.querySelectorAll<HTMLElement>('.bl-tf'))
    (c as FieldControlled).$field?.(control);

  e.$own = {
    description: (v: Value<string | null | undefined>) => effect(() => setDescription($v(v))),
    error: (v: Value<string | null | undefined>) => effect(() => setError($v(v))),
    required: (v: Value<boolean> = true) => effect(() => setRequired(!!$v(v))),
    disabled: (v: Value<boolean> = true) => effect(() => setDisabled(!!$v(v))),
    multiple: (v: Value<boolean> = true) => effect(() => setMultiple(!!$v(v))),
  };
  // A `.disabled()` above it reaches it, as on the React path.
  return taker(e, 'field');
}
