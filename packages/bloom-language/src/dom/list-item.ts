// A list row on the DOM (ADR 0004): Bloom's `ListItem` (`list/ListItemBase.tsx`, its shell) without
// React. What it draws, as react-native-web draws Bloom's:
//
// - **The row**, a column at least 56 px high (30 when `.density(.compact)`), rounded 28, faded
//   when `.disabled()`. Under a pointer (an interactive row), while what it holds has keyboard
//   focus, and while `.active()`, it shows the selected fill (the surface it sits on, mixed 6% with
//   the text colour, 9% in the dark: generated per surface depth, `--bl-list-selected`).
// - **Its press**: with `.onPress`, a button over the whole row, named by `.label` (else the
//   title), focus-ringed inside its edge. Without one a row named by `.label` carries that name
//   (not focusable); else nothing does.
// - **Its body**, a row at 10 px insets (6 compact) and 10 px apart (8 compact): `.prefix` (a column
//   at least 36 px square, unless compact), then the text (the title, in body-medium on one line,
//   and `.supporting` in body-2 on `.supportingLines` lines, `adaptive` to the row's width) or
//   `.content`, then `.trailing`. Then `.footnote` under it.
//
// As react-native-web's `pointerEvents="box-none"`, the body and its columns take no pointer, but
// what they hold does: a press on a `.prefix` or a `.content` is theirs, not the row's (Bloom's
// own; only the title's text lets it through). Swipes, row actions, a context menu, selection
// (`.checkable`), a link and attachments are B0960.

import { bind, el, insert, type Child, type Node } from './core';
import { taker } from './environment';
import type { BloomElement } from './nodes';
import { $v, effect, type Value } from './reactive';
import { space } from './tokens.generated';

/** A row's text: a string in the row's own type, or a view. */
export type ListText = Value<string | null | undefined> | Node;

function isText(value: unknown): value is Value<string | null | undefined> {
  return value == null || typeof value === 'string' || typeof value === 'function';
}

/** A string in its own type (a getter's too), else the view as it is. */
function textOf(value: ListText, cls: string): Child {
  if (!isText(value)) return value as Node;
  const t = el('div', cls);
  t.setAttribute('dir', 'auto');
  bind(value, (v) => {
    t.textContent = v ?? '';
  });
  return t;
}

/** `ListItem(title)`: Bloom's list row, titled. */
export function ListItem(title?: ListText): BloomElement {
  // Bloom's swipe row holds it (clipped to its corners), what a chain's layout and paint apply to.
  const e: BloomElement = el('div', 'bl-list');
  const row = el('div', 'bl-list-row');
  row.dataset.interactive = 'false';
  row.dataset.active = 'false';
  e.appendChild(row);
  const body = el('div', 'bl-list-body');
  const column = el('div', 'bl-list-content');
  const text = el('div', 'bl-list-text');
  if (title !== undefined) insert(text, textOf(title, 'bl-list-title'));
  column.appendChild(text);

  let link: HTMLButtonElement | null = null;
  let named: HTMLElement | null = null;
  let leading: HTMLElement | null = null;
  let trailing: HTMLElement | null = null;
  let footer: HTMLElement | null = null;
  let label: string | null | undefined;
  let testID: string | undefined;
  let disabled = false;
  let compact = false;
  const defaultLabel = () => {
    const t = typeof title === 'function' ? $v(title as Value<unknown>) : title;
    return typeof t === 'string' ? t : '';
  };

  // The press target, named, and the text hidden behind it.
  const show = () => {
    const name = label ?? defaultLabel();
    if (link) {
      link.setAttribute('aria-label', name);
      link.disabled = disabled;
      link.tabIndex = disabled ? -1 : 0;
      if (disabled) link.setAttribute('aria-disabled', 'true');
      else link.removeAttribute('aria-disabled');
    }
    if (!link && label) {
      if (!named) {
        named = el('div', 'bl-list-named');
      }
      named.setAttribute('aria-label', label);
      if (disabled) named.setAttribute('aria-disabled', 'true');
      else named.removeAttribute('aria-disabled');
    } else named = null;
    if (link || label) text.setAttribute('aria-hidden', 'true');
    else text.removeAttribute('aria-hidden');
    for (const [at, suffix] of [
      [e, '-swipe'],
      [row, ''],
      [link ?? named, '-link'],
      [footer, '-footer'],
    ] as const) {
      if (!at) continue;
      if (testID) at.setAttribute('data-testid', `${testID}${suffix}`);
      else at.removeAttribute('data-testid');
    }
    row.classList.toggle('bl-list-disabled', disabled);
    arrange();
  };
  const arrange = () => {
    body.replaceChildren(...[leading, column, trailing].filter((n): n is HTMLElement => !!n));
    row.replaceChildren(...[link ?? named, body, footer].filter((n): n is HTMLElement => !!n));
  };
  const slot = (cls: string, node: Node) => {
    const at = el('div', cls);
    insert(at, node);
    return at;
  };
  arrange();

  e.$own = {
    supporting: (value: ListText) => {
      const s = textOf(value, 'bl-list-supporting');
      if (s instanceof HTMLElement && s.classList.contains('bl-list-supporting'))
        s.dataset.lines = s.dataset.lines ?? '1';
      insert(text, s);
    },
    supportingLines: (v: Value<number | string>) =>
      effect(() => {
        const lines = String($v(v));
        for (const s of text.querySelectorAll<HTMLElement>('.bl-list-supporting'))
          s.dataset.lines = lines;
        text.dataset.lines = lines;
      }),
    prefix: (node: Node) => {
      leading = slot(compact ? 'bl-list-leading bl-list-leading-compact' : 'bl-list-leading', node);
      arrange();
    },
    trailing: (node: Node) => {
      trailing = slot('bl-list-trailing', node);
      arrange();
    },
    content: (node: Node) => {
      column.replaceChildren();
      insert(column, node);
    },
    footnote: (node: Node) => {
      footer = slot('bl-list-footer', node);
      show();
    },
    density: (v: Value<string>) =>
      effect(() => {
        compact = $v(v) === 'compact';
        row.classList.toggle('bl-list-compact', compact);
        leading?.classList.toggle('bl-list-leading-compact', compact);
      }),
    compactPadding: (v: Value<string | number>) =>
      effect(() => {
        const p = $v(v);
        const n = typeof p === 'number' ? p : space[p];
        row.style.setProperty('--bl-list-compact-pad', n === undefined ? '' : `${n}px`);
      }),
    active: (v: Value<boolean | null | undefined>) =>
      effect(() => {
        const on = !!$v(v);
        row.dataset.active = String(on);
        if (link) {
          if (on) link.setAttribute('aria-current', 'true');
          else link.removeAttribute('aria-current');
        }
      }),
    disabled: (v: Value<boolean> = true) =>
      effect(() => {
        disabled = !!$v(v);
        show();
      }),
    onPress: (action: (() => unknown) | null | undefined) => {
      if (!action) return;
      link = el('button', 'bl-list-link');
      link.type = 'button';
      link.setAttribute('role', 'button');
      link.addEventListener('click', () => {
        if (!disabled) void action();
      });
      row.dataset.interactive = 'true';
      if (row.dataset.active === 'true') link.setAttribute('aria-current', 'true');
      show();
    },
    label: (v: Value<string | null | undefined>) =>
      effect(() => {
        label = $v(v) ?? undefined;
        show();
      }),
    testID: (v: Value<string>) =>
      effect(() => {
        testID = $v(v);
        show();
      }),
  };
  // A title a getter reads names the press target again when it changes.
  if (typeof title === 'function') effect(() => show());
  else show();
  // A `.disabled()` above it reaches it, as on the React path.
  return taker(e, 'listItem');
}
