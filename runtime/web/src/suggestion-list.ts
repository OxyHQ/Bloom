// `SuggestionList(kind, suggestions, options)` on the DOM (ADR 0004): the rows offered for what is being typed (a `@mention`, a `/command`,
// an `:emoji`), Bloom's `SuggestionList` (`chat-composer`) without React, drawn as Android's (`ComposerParts.kt`).
//
// ```swift
// SuggestionList("mention", people, { onSelectSuggestion: pick, activeIndex: active, loading: searching, showEmpty: true })
// ```
//
// - **Rows.** Each row is its leading mark (a mention's avatar, or its initial on a muted disc; a command's `/`; an emoji itself), its
//   `label` (medium) and its `handle` beside it (muted), and a `description` under them; a heading where `group` changes. The app's own
//   structs are the rows: whatever has `id` and `label` (and the optional fields) is one.
// - **The active row** is marked (`activeIndex`, from the options or `.activeIndex`): the field that owns the list moves it with its arrow
//   keys; a pointer over a row makes it the active one and reports it (`onActiveIndexChange`); it is scrolled into view when it changes.
// - **Choosing** a row (a press, or the owner's Enter on the active one) calls `onSelectSuggestion(row, index)`. A press never takes the
//   focus from the text field being typed in: its default is prevented, so the keyboard stays up.
// - **Searching and nothing found.** With no rows, `loading` says "Searching…", and `showEmpty` says "No results" once it is done
//   (`loadingLabel`, `emptyLabel` name them in the app's language); otherwise a list with no rows draws nothing.
// - **Semantics.** A `listbox` (named by `label`) of `option`s, the active one `aria-selected`; a disabled row is `aria-disabled` and
//   cannot be chosen.

import { bind, el, type Node } from './core';
import { ownCall } from './environment';
import { type BloomElement, own } from './nodes';
import { $r, $signal, $v, type Value } from './reactive';

/** One row: the app's struct, read by these fields. */
export interface SuggestionRow {
  readonly id: string;
  readonly label: string;
  readonly handle?: string | null;
  readonly description?: string | null;
  readonly emoji?: string | null;
  readonly group?: string | null;
  readonly avatar?: string | null;
  readonly disabled?: boolean | null;
}

/** `SuggestionList`'s options. */
export interface SuggestionListOptions {
  readonly onSelectSuggestion?: (row: SuggestionRow, index: number) => unknown;
  readonly activeIndex?: number | null;
  readonly onActiveIndexChange?: (index: number) => unknown;
  readonly loading?: boolean | null;
  readonly showEmpty?: boolean | null;
  /** The tallest the list grows before it scrolls (232 by default). */
  readonly maxHeight?: number | string | null;
  readonly loadingLabel?: string | null;
  readonly emptyLabel?: string | null;
  readonly label?: string | null;
}

/** `SuggestionList`'s ceiling on Android (`heightIn(max = 232.dp)`). */
const MAX_HEIGHT = 232;

let serial = 0;

export function SuggestionList(
  kind: Value<string>,
  suggestions: Value<readonly SuggestionRow[] | null | undefined>,
  options?: Value<SuggestionListOptions | null | undefined>,
): BloomElement {
  const list: BloomElement = el('div', 'bl-suggestions');
  list.setAttribute('role', 'listbox');
  const id = `bl-suggestions-${++serial}`;
  list.id = id;
  // The text field keeps its focus: a press on the list is never a focus change.
  list.addEventListener('mousedown', (event) => event.preventDefault());

  /** The active row, the options' or a modifier's, or where the pointer last rested. */
  let active = -1;
  // A modifier's value, read with the options' (a signal: the chain applies it after the list is built).
  const [ownActive, setOwnActive] = $signal<Value<number | null | undefined> | undefined>(
    undefined,
  );
  const [ownLoading, setOwnLoading] = $signal<Value<boolean | null | undefined> | undefined>(
    undefined,
  );
  let rowsEls: HTMLElement[] = [];
  let shown: readonly SuggestionRow[] = [];

  const opts = (): SuggestionListOptions => ($v(options) ?? {}) as SuggestionListOptions;

  const mark = (index: number, reveal: boolean) => {
    active = index;
    rowsEls.forEach((row, at) => {
      const on = at === index;
      row.classList.toggle('bl-suggestion-active', on);
      row.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && reveal) row.scrollIntoView?.({ block: 'nearest' });
    });
    const current = rowsEls[index];
    if (current) list.setAttribute('aria-activedescendant', current.id);
    else list.removeAttribute('aria-activedescendant');
  };

  const choose = (index: number) => {
    const row = shown[index];
    if (!row || row.disabled) return;
    void opts().onSelectSuggestion?.(row, index);
  };

  const leading = (k: string, row: SuggestionRow): HTMLElement => {
    if (k === 'emoji') {
      const e = el('span', 'bl-suggestion-emoji');
      e.textContent = row.emoji ?? '';
      e.setAttribute('aria-hidden', 'true');
      return e;
    }
    const disc = el('span', 'bl-suggestion-mark');
    disc.setAttribute('aria-hidden', 'true');
    if (k === 'command') disc.textContent = '/';
    else if (row.avatar) {
      const img = el('img') as HTMLImageElement;
      img.src = row.avatar;
      img.alt = '';
      img.decoding = 'async';
      img.loading = 'lazy';
      disc.appendChild(img);
    } else disc.textContent = (row.label ?? '').slice(0, 1).toUpperCase();
    return disc;
  };

  const line = (text: string) => {
    const e = el('div', 'bl-suggestion-status');
    e.setAttribute('role', 'status');
    e.textContent = text;
    return e;
  };

  bind(
    $r(() => ({
      k: $v(kind) ?? 'mention',
      rows: ($v(suggestions) ?? []) as readonly SuggestionRow[],
      o: opts(),
      loading: !!($v(ownLoading()) ?? opts().loading),
      wanted: $v(ownActive()) ?? opts().activeIndex ?? null,
    })),
    ({ k, rows, o, loading, wanted }) => {
      list.replaceChildren();
      rowsEls = [];
      shown = rows;
      list.dataset.kind = k;
      if (o.label) list.setAttribute('aria-label', o.label);
      const max = o.maxHeight ?? MAX_HEIGHT;
      list.style.maxHeight = typeof max === 'number' ? `${max}px` : max;
      list.setAttribute('aria-busy', loading ? 'true' : 'false');
      if (rows.length === 0) {
        if (loading) list.appendChild(line(o.loadingLabel ?? 'Searching…'));
        else if (o.showEmpty) list.appendChild(line(o.emptyLabel ?? 'No results'));
        list.classList.toggle('bl-suggestions-empty', !loading && !o.showEmpty);
        mark(-1, false);
        return;
      }
      list.classList.remove('bl-suggestions-empty');
      let section: string | null = null;
      rows.forEach((row, index) => {
        if (row.group && row.group !== section) {
          section = row.group;
          const heading = el('div', 'bl-suggestion-group');
          heading.setAttribute('role', 'presentation');
          heading.textContent = row.group;
          list.appendChild(heading);
        }
        const option = el('div', 'bl-suggestion-row');
        option.id = `${id}-${index}`;
        option.setAttribute('role', 'option');
        if (row.disabled) option.setAttribute('aria-disabled', 'true');
        option.appendChild(leading(k, row));
        const text = el('div', 'bl-suggestion-text');
        const top = el('div', 'bl-suggestion-line');
        const label = el('span', 'bl-suggestion-label');
        label.textContent = row.label ?? '';
        top.appendChild(label);
        if (row.handle) {
          const handle = el('span', 'bl-suggestion-handle');
          handle.textContent = row.handle;
          top.appendChild(handle);
        }
        text.appendChild(top);
        if (row.description) {
          const description = el('div', 'bl-suggestion-description');
          description.textContent = row.description;
          text.appendChild(description);
        }
        option.appendChild(text);
        option.addEventListener('pointerenter', (event) => {
          if ((event as PointerEvent).pointerType === 'touch' || active === index) return;
          mark(index, false);
          void opts().onActiveIndexChange?.(index);
        });
        option.addEventListener('click', () => choose(index));
        list.appendChild(option);
        rowsEls.push(option);
      });
      const next = wanted == null ? -1 : Math.min(Math.max(wanted, -1), rows.length - 1);
      mark(next, next !== active);
    },
  );

  return own(
    list,
    {
      activeIndex: (v: Value<number | null | undefined>) => setOwnActive(v),
      loading: (v: Value<boolean | null | undefined> = true) => setOwnLoading(v),
      presented: (b: readonly [Value<boolean>, (open: boolean) => unknown] | Value<boolean>) => {
        const open = Array.isArray(b)
          ? (b as readonly [Value<boolean>, unknown])[0]
          : (b as Value<boolean>);
        bind(open, (on) => {
          list.hidden = !on;
        });
      },
      size: (v: Value<string>) =>
        bind(v, (s) => {
          list.dataset.size = s ?? 'md';
        }),
    },
    'suggestionList',
  );
}

/**
 * `.activeIndex(i)`: the marked row of a `SuggestionList`; on a `Sparkline`, `.activeIndex($index)` is the point under the pointer, a
 * binding the line sets (the node's own; on any other node it does nothing).
 */
export function m$activeIndex(node: Node, v: Value<number | null | undefined>): Node {
  if (node instanceof HTMLElement) ownCall(node as BloomElement, 'activeIndex', [v]);
  return node;
}
