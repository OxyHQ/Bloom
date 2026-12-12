// `Command` on the DOM (ADR 0004): the command palette, a search field over a list of commands that a keyboard drives.
//
// ```swift
// Command(
//   CommandGroup("Go to",
//     CommandItem("Settings").icon(.settings).shortcut("⌘,").onPress { goToSettings() },
//     CommandItem("New gemie").subtitle("Create one").keywords(["add"]).onPress { create() }),
//   CommandItem("Sign out").onPress { signOut() }
// ).presented($open)
//
// Button("Commands") { open = true }.keyboardShortcut("k", .command, .textFields)
// ```
//
// It is a `Dialog` (`dialogSurface`, `nodes.ts`) with the palette inside, so everything a modal has is its own: a layer over the page
// (the page `inert`), Escape closes it (and writes the `presented` binding false), a press on the backdrop closes it, focus goes into the
// search field and comes back to what had it. What is the palette's:
//
// - **The list is a listbox** the search field drives as a combobox (`aria-activedescendant`): the arrow keys move through the commands
//   that match (Home and End jump, both wrap), Enter runs the active one, a press runs the one pressed, the pointer moves the active row.
//   A disabled command is shown and skipped.
// - **Search.** Each keystroke hides the commands that do not match and the groups left empty; nothing is built again. The default filter
//   is a case-insensitive substring of the label, the subtitle and the keywords; `.filter { item, query in … }` replaces it, and
//   `.query($q)` hands the text to the app. The query and the active row start over each time the palette opens.
// - **Running a command** closes the palette first and runs the action once it has closed, so the action finds the page live.
// - **Assistive technology.** The panel is a named dialog; the field is a combobox that names the list it controls; a polite status
//   announces how many commands match, or that none does.
//
// The rules are a `/*needs:bl-command*/` part of `nodes.css`: a page with no palette has neither them nor this file.

import { bind, type Child, el, insert } from './core';
import { RiSearchLine } from './glyphs.generated';
import { dialogSurface, Icon, type BloomElement } from './nodes';
import { $v, onCleanup, type Value, callback } from './reactive';
import { writeFieldText } from './field-text';

/** What the palette says that is its own (`COMMAND_MESSAGES`): the English words, which a catalog by language replaces. */
const WORDS = {
  placeholder: 'Type a command or search…',
  empty: 'No results found.',
  palette: 'Command palette',
  matches: (count: number) => `${count} ${count === 1 ? 'result' : 'results'}`,
} as const;

/** A command as the filter reads it (the kit's `CommandItem`: `description` is the subtitle, `group` the title it is under). */
export interface CommandRecord {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly keywords: readonly string[];
  readonly shortcut: string;
  readonly group: string | undefined;
}

/** What a command keeps beside its element. */
interface Item {
  readonly element: BloomElement;
  label: string;
  subtitle: string;
  keywords: readonly string[];
  action: (() => unknown) | undefined;
  /** The group it is in, if any. */
  group?: HTMLElement;
}

/** A command's state, by its element. */
const items = new WeakMap<HTMLElement, Item>();
let sequence = 0;

const disabled = (element: HTMLElement) => element.getAttribute('aria-disabled') === 'true';

// ---- CommandItem ----------------------------------------------------------------------------------

/** `CommandItem("Settings")`: a command; its modifiers are `.icon`, `.subtitle`, `.keywords`, `.shortcut`, `.disabled` and `.onPress`. */
export function CommandItem(label: Value<string>): BloomElement {
  const element: BloomElement = el('div', 'bl-command-item');
  element.id = `bl-command-item-${++sequence}`;
  element.setAttribute('role', 'option');
  element.setAttribute('aria-selected', 'false');
  const leading = el('span', 'bl-command-icon');
  leading.setAttribute('aria-hidden', 'true');
  leading.hidden = true;
  const text = el('span', 'bl-command-text');
  const title = el('span', 'bl-command-label');
  const sub = el('span', 'bl-command-subtitle');
  sub.hidden = true;
  text.append(title, sub);
  const hint = el('kbd', 'bl-command-kbd');
  hint.hidden = true;
  element.append(leading, text, hint);
  const item: Item = { element, label: '', subtitle: '', keywords: [], action: undefined };
  items.set(element, item);
  bind(label, (value) => {
    item.label = String(value ?? '');
    title.textContent = item.label;
  });
  element.$own = {
    ...element.$own,
    icon: (v: Value<string>) =>
      bind(v, (path) => {
        leading.hidden = !path;
        if (path) leading.replaceChildren(Icon(path));
        else leading.replaceChildren();
      }),
    subtitle: (v: Value<string | null | undefined>) =>
      bind(v, (value) => {
        item.subtitle = value ?? '';
        sub.textContent = item.subtitle;
        sub.hidden = !item.subtitle;
      }),
    // `.keywords("add", "new")`: words a query also matches.
    keywords: (...values: Value<string>[]) => {
      item.keywords = values.map((word) => String($v(word)));
    },
    // The hint: a label the app writes (`⌘K`), drawn as a key. The key itself is `.keyboardShortcut` on a view.
    shortcut: (v: Value<string | null | undefined>) =>
      bind(v, (value) => {
        hint.textContent = value ?? '';
        hint.hidden = !value;
      }),
    disabled: (v: Value<boolean>) =>
      bind(v, (d) => {
        element.setAttribute('aria-disabled', d ? 'true' : 'false');
        element.classList.toggle('bl-command-disabled', !!d);
      }),
    onPress: (action: (() => unknown) | null | undefined) => {
      item.action = callback(action);
    },
    didAddPress: () => {},
  } as BloomElement['$own'];
  return element;
}

// ---- CommandGroup ---------------------------------------------------------------------------------

/** `CommandGroup("Go to", items…)`: commands under a title. */
export function CommandGroup(title: Value<string>, ...rows: Child[]): BloomElement {
  const group: BloomElement = el('div', 'bl-command-group');
  group.setAttribute('role', 'group');
  const heading = el('div', 'bl-command-group-title');
  heading.id = `bl-command-group-${++sequence}`;
  group.setAttribute('aria-labelledby', heading.id);
  bind(title, (value) => {
    heading.textContent = String(value ?? '');
  });
  group.appendChild(heading);
  insert(group, rows);
  return group;
}

// ---- Command --------------------------------------------------------------------------------------

/** `Command(rows…)`: the palette. It is drawn while its `presented` binding holds. */
export function Command(...rows: Child[]): BloomElement {
  const field = el('input', 'bl-command-input');
  field.type = 'text';
  field.setAttribute('role', 'combobox');
  field.setAttribute('aria-expanded', 'true');
  field.setAttribute('aria-autocomplete', 'list');
  field.setAttribute('autocomplete', 'off');
  field.setAttribute('autocapitalize', 'off');
  field.setAttribute('spellcheck', 'false');
  field.placeholder = WORDS.placeholder;
  field.setAttribute('aria-label', WORDS.placeholder);
  const search = el('div', 'bl-command-search');
  const glass = el('span', 'bl-command-search-icon');
  glass.setAttribute('aria-hidden', 'true');
  glass.appendChild(Icon(RiSearchLine));
  search.append(glass, field);

  const list = el('div', 'bl-command-list');
  list.id = `bl-command-list-${++sequence}`;
  list.setAttribute('role', 'listbox');
  field.setAttribute('aria-controls', list.id);
  insert(list, rows);
  // The list is drawn while it shows a command (`nodes.css`): read when the query hides some and when its rows change.
  const showList = () =>
    list.classList.toggle(
      'bl-command-list-empty',
      list.querySelector('.bl-command-item:not([hidden])') === null,
    );
  if (typeof MutationObserver !== 'undefined') {
    const rowsChanged = new MutationObserver(showList);
    rowsChanged.observe(list, { childList: true, subtree: true });
    onCleanup(() => rowsChanged.disconnect());
  }
  const empty = el('div', 'bl-command-empty');
  empty.hidden = true;
  empty.textContent = WORDS.empty;
  const status = el('div', 'bl-command-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  /** Every command, in the order they were given (the groups' too). */
  const all = (): Item[] =>
    [...list.querySelectorAll<HTMLElement>('.bl-command-item')]
      .map((element) => items.get(element))
      .filter((item): item is Item => item !== undefined);

  let filter: ((item: CommandRecord, query: string) => boolean) | undefined;
  let queryBinding: readonly [Value<string>, (value: string) => unknown] | undefined;
  let query = '';
  let active: Item | undefined;

  const matches = (item: Item): boolean => {
    const needle = query.trim().toLowerCase();
    if (filter) {
      const group = item.element.closest<HTMLElement>('.bl-command-group');
      return filter(
        {
          id: item.element.dataset.blId ?? item.label,
          label: item.label,
          description: item.subtitle,
          keywords: item.keywords,
          shortcut: item.element.querySelector('.bl-command-kbd')?.textContent ?? '',
          group: group?.querySelector('.bl-command-group-title')?.textContent ?? undefined,
        },
        query,
      );
    }
    if (!needle) return true;
    return [item.label, item.subtitle, ...item.keywords].some((text) =>
      text.toLowerCase().includes(needle),
    );
  };

  /** The commands that are shown and can be run, in order. */
  const reachable = (): Item[] =>
    all().filter((item) => !item.element.hidden && !disabled(item.element));

  const activate = (next: Item | undefined, scroll = true) => {
    if (active) {
      active.element.setAttribute('aria-selected', 'false');
      active.element.removeAttribute('data-active');
    }
    active = next;
    if (!next) {
      field.removeAttribute('aria-activedescendant');
      return;
    }
    next.element.setAttribute('aria-selected', 'true');
    next.element.setAttribute('data-active', '');
    field.setAttribute('aria-activedescendant', next.element.id);
    if (scroll) next.element.scrollIntoView?.({ block: 'nearest' });
  };

  /** Applies the query: hides what does not match and the groups left empty; the first command that can be run is the active one. */
  const refresh = () => {
    let shown = 0;
    for (const item of all()) {
      const visible = matches(item);
      item.element.hidden = !visible;
      if (visible) shown += 1;
    }
    for (const group of list.querySelectorAll<HTMLElement>('.bl-command-group')) {
      group.hidden = group.querySelector('.bl-command-item:not([hidden])') === null;
    }
    empty.hidden = shown !== 0;
    showList();
    status.textContent = shown === 0 ? WORDS.empty : WORDS.matches(shown);
    const first = reachable()[0];
    activate(active && reachable().includes(active) ? active : first, false);
  };

  const setQuery = (value: string) => {
    query = value;
    writeFieldText(field, value);
    refresh();
  };

  let close: (() => unknown) | undefined;
  /** Runs `item`: the palette closes first, then the action, once the page is live again. */
  const run = (item: Item | undefined) => {
    if (!item || disabled(item.element)) return;
    const action = item.action;
    close?.();
    if (action) queueMicrotask(() => void action());
  };

  field.addEventListener('input', () => {
    if (queryBinding) void queryBinding[1](field.value);
    setQuery(field.value);
  });
  field.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    const ready = reachable();
    const at = active ? ready.indexOf(active) : -1;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        activate(ready[(at + 1) % Math.max(ready.length, 1)]);
        break;
      case 'ArrowUp':
        event.preventDefault();
        activate(ready[(at - 1 + ready.length) % Math.max(ready.length, 1)]);
        break;
      case 'Home':
        if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        activate(ready[0]);
        break;
      case 'End':
        if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        activate(ready[ready.length - 1]);
        break;
      case 'Enter':
        event.preventDefault();
        run(active);
        break;
    }
  });
  // A command under the pointer is the active one; a press runs it. Listening on the list, not on each row.
  const commandAt = (event: Event): Item | undefined => {
    const row = (event.target as Element | null)?.closest<HTMLElement>('.bl-command-item');
    return row ? items.get(row) : undefined;
  };
  list.addEventListener('pointermove', (event) => {
    const item = commandAt(event);
    if (item && item !== active && !disabled(item.element)) activate(item, false);
  });
  list.addEventListener('click', (event) => run(commandAt(event)));
  // A press on a row must not take the focus from the field (its keys drive the list).
  list.addEventListener('pointerdown', (event) => event.preventDefault());

  const content: Child[] = [search, list, empty, status];
  const anchor = dialogSurface(content, (root, panel) => {
    root.classList.add('bl-command-root');
    panel.classList.add('bl-command');
    panel.setAttribute('aria-label', WORDS.palette);
    // Each time it is drawn it starts over: nothing typed, the first command active.
    setQuery('');
    if (queryBinding) void queryBinding[1]('');
    return () => {};
  });
  // The palette starts over each time it opens, not only the first: the dialog's `presented` binding is where that is known.
  const base = anchor.$own?.presented as
    | ((binding: readonly [Value<boolean>, (value: boolean) => unknown]) => void)
    | undefined;
  anchor.$own = {
    ...anchor.$own,
    presented: (binding: readonly [Value<boolean>, (value: boolean) => unknown]) => {
      close = () => binding[1](false);
      let was = false;
      base?.(binding);
      bind(binding[0], (open) => {
        if (open && !was) {
          if (queryBinding) void queryBinding[1]('');
          setQuery('');
          field.focus({ preventScroll: true });
        }
        was = !!open;
      });
    },
    placeholder: (v: Value<string>) =>
      bind(v, (text) => {
        field.placeholder = String(text ?? '');
        field.setAttribute('aria-label', String(text ?? '') || WORDS.placeholder);
      }),
    emptyLabel: (v: Value<string>) =>
      bind(v, (text) => {
        empty.textContent = String(text ?? '');
      }),
    // The text the app holds: `.query($q)` shows it in the field and is written as it is typed.
    query: (binding: readonly [Value<string>, (value: string) => unknown]) => {
      queryBinding = binding;
      bind(binding[0], (text) => {
        if (String(text ?? '') !== query) setQuery(String(text ?? ''));
      });
    },
    filter: (fn: Value<((item: CommandRecord, query: string) => boolean) | undefined>) =>
      bind(fn, (given) => {
        filter = given;
        refresh();
      }),
  } as BloomElement['$own'];
  onCleanup(() => {
    active = undefined;
  });
  refresh();
  return anchor;
}
