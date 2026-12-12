// A list of values made again on each pass keeps the rows of the values that did not change. A struct crosses to the DOM as a
// plain object (`ts_passes`), so a screen whose `rows()` reads its query returns new objects after every keystroke, each equal to
// the one before but not the same object. A list that keeps a row by its item (`for` without `.id`, a `VirtualList` without
// `.itemKey`) made every row again on every pass: a text field in one of them was a new input, its caret at the end of its text and
// its IME composition gone (Mention's Search: a letter typed at the start of the query jumped the caret to the end). `keepSame`
// hands the list the value it already had wherever the new one is equal to it, so the row stays as it is; a row whose value
// changed is a new value, drawn again with it, as before.

/** A plain object: a struct, as the compiler hands it to the DOM. Class instances (an `@Observable` model) are kept by identity. */
function isPlain(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Whether two values are the same Bloom value: equal primitives, or plain objects and arrays whose fields are. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameValue(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  if (a instanceof Date) return b instanceof Date && a.getTime() === b.getTime();
  if (!isPlain(a) || !isPlain(b)) return false;
  const keys = Object.keys(a);
  const own = new Set(Object.keys(b));
  if (keys.length !== own.size) return false;
  for (const k of keys) {
    if (!own.has(k)) return false;
    if (!sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
      return false;
  }
  return true;
}

/** An item's `id` (an `Identifiable`'s), when it is a primitive. */
function idOf(item: unknown): unknown {
  if (typeof item !== 'object' || item === null) return undefined;
  const id = (item as { id?: unknown }).id;
  return id !== null && typeof id === 'object' ? undefined : id;
}

/**
 * `next` with each item that equals the one it replaces given back as that one (the item of the same `id`, else the item at the
 * same place in `previous`): a list keyed by its items keeps those rows. `next` itself when nothing was kept.
 */
export function keepSame<T>(previous: readonly T[], next: readonly T[]): readonly T[] {
  if (previous.length === 0 || previous === next) return next;
  let byId: Map<unknown, T> | undefined;
  let kept = false;
  const out = next.map((item, i) => {
    if (typeof item !== 'object' || item === null) return item;
    const id = idOf(item);
    let before: T | undefined;
    if (id === undefined) before = previous[i];
    else {
      if (!byId) {
        byId = new Map();
        for (const p of previous) {
          const pid = idOf(p);
          if (pid !== undefined && !byId.has(pid)) byId.set(pid, p);
        }
      }
      before = byId.get(id);
    }
    if (before === undefined || before === item || !sameValue(before, item)) return item;
    kept = true;
    return before;
  });
  return kept ? out : next;
}
