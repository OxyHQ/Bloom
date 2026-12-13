// A route's address (`@route("/@:handle/details")` above a `Routable` case, `route.rs` in the compiler): segments between `/`, each a literal
// (`details`), a value (`:id`) or a literal prefix and a value (`@:handle`, so `/@pepe` is `gemie(handle: "pepe")`). A case without one is
// its name in kebab-case then its values (`/c/:id`). The cases are tried by how fixed their first segment is (a literal one, then a prefix and
// a value, then a bare value), fewer values first, then as declared: a static route wins over a dynamic one, and `/@pepe` is never taken for a
// static route. A last segment `*rest` is a catch-all: the rest of the path (one segment or more) as a `[String]` value, tried after the other
// patterns of its rank; one that starts the path (`/*path`) is tried after every other. A value the path does not hold is the query's, under its
// label's name, or the name the pattern gives it after a `?` (`/login?screen=:startsAt`: any name an address uses, a keyword of the language included).

/** One segment: a literal prefix (all of it, with no value) and the value after it. */
export interface Slot {
  readonly prefix: string;
  readonly param?: string;
  /** `*name`: the rest of the path (the last slot only). */
  readonly rest?: boolean;
}

/** What the navigator knows of a case: its values' labels and types, in order. */
/** `oneOf`: the text a value of an enum with raw values can be (its raw values). */
export type Params = readonly {
  readonly label: string;
  readonly type: string;
  readonly oneOf?: readonly string[];
}[];

/** `/@:handle/details` as slots (the path alone: what follows a `?` is the query's names, `queryNames`). */
export function parsePattern(pattern: string): Slot[] {
  const at = pattern.indexOf('?');
  return (at < 0 ? pattern : pattern.slice(0, at))
    .split('/')
    .filter((s) => s !== '')
    .map((part) => {
      if (part.startsWith('*')) return { prefix: '', param: part.slice(1), rest: true };
      const at = part.indexOf(':');
      return at < 0 ? { prefix: part } : { prefix: part.slice(0, at), param: part.slice(at + 1) };
    });
}

/**
 * The query values a pattern names in the address (`/login?screen=:startsAt`): each label's name there (`startsAt` → `screen`). A label it
 * does not name is its own name (`?error=` for `error`).
 */
export function queryNames(pattern: string): Readonly<Record<string, string>> {
  const at = pattern.indexOf('?');
  const names: Record<string, string> = {};
  if (at < 0) return names;
  for (const pair of pattern.slice(at + 1).split('&')) {
    const split = pair.indexOf('=:');
    if (split > 0) names[pair.slice(split + 2)] = pair.slice(0, split);
  }
  return names;
}

/** How fixed the first segment is, the order cases are tried in (lower first). */
export function rank(slots: readonly Slot[]): number {
  const first = slots[0];
  const base =
    first === undefined || first.param === undefined
      ? 0
      : first.rest === true
        ? 3
        : first.prefix === ''
          ? 2
          : 1;
  // A catch-all is tried after the patterns of its rank.
  return base * 2 + (slots[slots.length - 1]?.rest === true ? 1 : 0);
}

export const valueCount = (slots: readonly Slot[]): number =>
  slots.filter((s) => s.param !== undefined).length;

/** The value a path's text gives a parameter of this type. */
export function parameter(type: string, text: string): unknown {
  const base = type.replace(/\?$/, '');
  return base === 'Int' || base === 'Double' || base === 'Float'
    ? Number(text)
    : base === 'Bool'
      ? text === 'true'
      : text;
}

/** A path segment as text (`%40pepe` is `@pepe`); one that is not valid percent-encoding is left as it was. */
export function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The address of a route: its slots with its values in them; Optional last values that are `undefined` leave their segments off. */
export function pathOf(slots: readonly Slot[], route: Record<string, unknown>): string {
  const parts: string[] = [];
  // The values left off: the run of bare values at the end that hold none (`/clips` for `/clips/:postId/:mediaIndex` with neither).
  let end = slots.length;
  while (end > 0) {
    const slot = slots[end - 1]!;
    const value = slot.param === undefined ? 0 : route[slot.param];
    if (slot.param === undefined || slot.rest === true || (value !== undefined && value !== null))
      break;
    end -= 1;
  }
  for (const slot of slots.slice(0, end)) {
    if (slot.param === undefined) {
      parts.push(slot.prefix);
      continue;
    }
    const value = route[slot.param];
    if (slot.rest === true) {
      const list = Array.isArray(value) ? value : [];
      for (const part of list) parts.push(encodeURIComponent(String(part)).replace(/%40/g, '@'));
      continue;
    }
    // The `@` of a prefix is the address's own; only a value is escaped, and the `@` inside a value stays one too: a fediverse handle's
    // address is `/@ana@mastodon.social`, the spelling every link to it already uses, and `@` is a legal path character.
    parts.push(`${slot.prefix}${encodeURIComponent(String(value ?? '')).replace(/%40/g, '@')}`);
  }
  return `/${parts.join('/')}`;
}

/** How many of the last slots are Optional values the address may leave off: bare values (no prefix) whose type ends in `?`, at the end. */
export function optionalTail(slots: readonly Slot[], params: Params): number {
  let count = 0;
  for (let at = slots.length - 1; at >= 0; at--) {
    const slot = slots[at]!;
    const optional =
      slot.param !== undefined &&
      slot.rest !== true &&
      slot.prefix === '' &&
      (params.find((p) => p.label === slot.param)?.type.endsWith('?') ?? false);
    if (!optional) break;
    count += 1;
  }
  return count;
}

/**
 * The route these segments name for this case, or `undefined`. A segment is compared as the text it is (a link may write the `@` as
 * `%40`); the Optional last values (`type` ends in `?`, their segments have no prefix) may be left off, the last first (`/clips`,
 * `/clips/42` and `/clips/42/1` for `/clips/:postId/:mediaIndex`).
 */
export function matchSlots(
  kind: string,
  slots: readonly Slot[],
  segments: readonly string[],
  params: Params,
): Record<string, unknown> | undefined {
  const last = slots[slots.length - 1];
  const rest = last?.rest === true;
  if (
    rest
      ? segments.length < slots.length
      : segments.length > slots.length ||
        segments.length < slots.length - optionalTail(slots, params)
  )
    return undefined;
  const route: Record<string, unknown> = { kind };
  for (const [index, slot] of slots.entries()) {
    if (slot.rest === true && slot.param !== undefined) {
      route[slot.param] = segments.slice(index).map(decoded);
      break;
    }
    const text = segments[index];
    if (text === undefined) continue;
    const raw = decoded(text);
    if (slot.param === undefined) {
      if (raw !== slot.prefix) return undefined;
      continue;
    }
    if (!raw.startsWith(slot.prefix) || raw.length <= slot.prefix.length) return undefined;
    const declared = params.find((p) => p.label === slot.param);
    const type = declared?.type ?? 'String';
    const written = raw.slice(slot.prefix.length);
    // An enum with raw values takes only those: another text names no route.
    if (declared?.oneOf !== undefined && !declared.oneOf.includes(written)) return undefined;
    const value = parameter(type, written);
    // A number that is not one names no route.
    if (typeof value === 'number' && Number.isNaN(value)) return undefined;
    route[slot.param] = value;
  }
  return route;
}
