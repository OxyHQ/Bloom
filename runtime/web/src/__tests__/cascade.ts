// A small resolver for the generated stylesheet over a jsdom tree. jsdom's `getComputedStyle` ignores specificity and the at-rules the stylesheet is made of
// (`@supports`, `@media`), and draws no animation, so a test that wants to say what a node ends up with at rest reads the rules itself: it parses the stylesheet
// (the `/*needs:*/` markers dropped), keeps the rules whose at-rule conditions the modelled browser meets, matches each selector with the element's own `matches`,
// orders the matches by specificity and then by place, and takes the last one. It is the cascade of the properties the tests ask about, not a browser's: a property
// that is inherited is looked for in the parent only where it is a custom property or the caller says so, and an animation is read as the data it is (its name,
// timeline, range and keyframes: `animatedNumber`), not run.

export interface Env {
  /** What the modelled browser answers `@supports`. */
  supports?: (condition: string) => boolean;
  /** What the modelled browser answers `@media` (`(pointer: coarse)`). */
  media?: (query: string) => boolean;
  /** The named size container of the elements under test. */
  container?: (query: string) => boolean;
}

export interface Rule {
  selector: string;
  decls: Map<string, string>;
  order: number;
}

export interface Sheet {
  rules: Rule[];
  keyframes: Map<string, Map<string, Map<string, string>>>;
  /** `@property` registrations: name to whether it inherits and its initial value. */
  registered: Map<string, { inherits: boolean; initial: string | undefined }>;
}

/** The index of the brace that closes the one opened at `open`, skipping strings and `url(...)`. */
function close(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") {
      const end = css.indexOf(c, i + 1);
      i = end < 0 ? css.length : end;
    } else if (c === '(' && css.startsWith('url(', i - 3)) {
      i = css.indexOf(')', i);
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return css.length;
}

function declarations(body: string): Map<string, string> {
  const out = new Map<string, string>();
  let depth = 0;
  let quote = '';
  let start = 0;
  const flush = (end: number) => {
    const part = body.slice(start, end);
    const at = part.indexOf(':');
    if (at > 0) out.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
    start = end + 1;
  };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ';' && depth === 0) flush(i);
  }
  flush(body.length);
  return out;
}

export function parseSheet(source: string, env: Env = {}): Sheet {
  const sheet: Sheet = { rules: [], keyframes: new Map(), registered: new Map() };
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  let order = 0;
  const walk = (text: string) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const prelude = text.slice(i, open).trim();
      const end = close(text, open);
      const body = text.slice(open + 1, end);
      i = end + 1;
      if (prelude.startsWith('@supports')) {
        if (env.supports?.(prelude.slice('@supports'.length).trim())) walk(body);
      } else if (prelude.startsWith('@media')) {
        if (env.media?.(prelude.slice('@media'.length).trim())) walk(body);
      } else if (prelude.startsWith('@container')) {
        if (env.container?.(prelude.slice('@container'.length).trim())) walk(body);
      } else if (prelude.startsWith('@keyframes')) {
        const frames = new Map<string, Map<string, string>>();
        let j = 0;
        while (j < body.length) {
          const o = body.indexOf('{', j);
          if (o < 0) break;
          const e = close(body, o);
          frames.set(body.slice(j, o).trim(), declarations(body.slice(o + 1, e)));
          j = e + 1;
        }
        sheet.keyframes.set(prelude.slice('@keyframes'.length).trim(), frames);
      } else if (prelude.startsWith('@property')) {
        const decls = declarations(body);
        sheet.registered.set(prelude.slice('@property'.length).trim(), {
          inherits: decls.get('inherits') === 'true',
          initial: decls.get('initial-value'),
        });
      } else if (!prelude.startsWith('@')) {
        sheet.rules.push({ selector: prelude, decls: declarations(body), order: order++ });
      }
    }
  };
  walk(css);
  return sheet;
}

/** A selector list's members, split at the commas that are not inside a bracket or a parenthesis. */
export function members(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) {
      out.push(list.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(list.slice(start).trim());
  return out.filter(Boolean);
}

/** The specificity of one selector, as `a * 1e6 + b * 1e3 + c` (ids, classes/attributes/pseudo-classes, types/pseudo-elements). `:is`, `:not` and `:has` take their most specific argument, `:where` none. */
export function specificity(selector: string): number {
  let a = 0;
  let b = 0;
  let c = 0;
  const walk = (text: string) => {
    let i = 0;
    while (i < text.length) {
      const ch = text[i]!;
      if (ch === '#') {
        a++;
        i += 1 + (/^[\w-]+/.exec(text.slice(i + 1))?.[0].length ?? 0);
      } else if (ch === '.') {
        b++;
        i += 1 + (/^[\w-]+/.exec(text.slice(i + 1))?.[0].length ?? 0);
      } else if (ch === '[') {
        b++;
        i = text.indexOf(']', i) + 1;
      } else if (ch === ':') {
        if (text[i + 1] === ':') {
          c++;
          i += 2 + (/^[\w-]+/.exec(text.slice(i + 2))?.[0].length ?? 0);
          continue;
        }
        const name = /^[\w-]+/.exec(text.slice(i + 1))?.[0] ?? '';
        i += 1 + name.length;
        if (text[i] === '(') {
          let depth = 0;
          let j = i;
          for (; j < text.length; j++) {
            if (text[j] === '(') depth++;
            else if (text[j] === ')' && --depth === 0) break;
          }
          const inner = text.slice(i + 1, j);
          i = j + 1;
          if (name === 'is' || name === 'not' || name === 'has') {
            const best = Math.max(
              ...members(inner).map((m) => specificity(m.replace(/^[>+~]\s*/, ''))),
            );
            a += Math.floor(best / 1e6);
            b += Math.floor((best % 1e6) / 1e3);
            c += best % 1e3;
          } else if (name !== 'where') b++;
        } else b++;
      } else if (/[a-zA-Z]/.test(ch)) {
        c++;
        i += /^[\w-]+/.exec(text.slice(i))![0].length;
      } else i++;
    }
  };
  walk(selector);
  return a * 1e6 + b * 1e3 + c;
}

/**
 * `el.matches`, with the page's own condition read apart: jsdom's selector engine cannot parse `html:not(:has(...)) .x` (a compound that is not parsed whole), so the
 * condition on the root, which the stylesheet writes first, is asked of the document element, and what follows it of the element.
 */
function matches(el: Element, selector: string): boolean {
  const root = /^html:not\(:has\(/.exec(selector);
  if (!root) return el.matches(selector);
  let depth = 0;
  let end = 'html:not('.length;
  for (; end < selector.length; end++) {
    if (selector[end] === '(') depth++;
    else if (selector[end] === ')' && depth-- === 0) break;
  }
  const prefix = selector.slice(0, end + 1);
  return (
    el.ownerDocument.documentElement.matches(prefix) && el.matches(selector.slice(end + 1).trim())
  );
}

export type Pseudo = 'before' | 'after' | undefined;

const pseudoOf = (selector: string): { base: string; pseudo: Pseudo } => {
  const m = /::(before|after)$/.exec(selector);
  return m
    ? { base: selector.slice(0, m.index), pseudo: m[1] as Pseudo }
    : { base: selector, pseudo: undefined };
};

export interface Match {
  rule: Rule;
  /** The member of the rule's selector list that matched. */
  selector: string;
  specificity: number;
}

/** The selectors the DOM (jsdom's) could not parse, and so never matched: a test that depends on a rule asserts the rule matched, so one of these cannot pass for it. */
export const unparsed = new Set<string>();

/** The rules that apply to `el` (or to its `pseudo`), the strongest last. */
export function matching(sheet: Sheet, el: Element, pseudo?: Pseudo): Match[] {
  const out: Match[] = [];
  for (const rule of sheet.rules) {
    for (const member of members(rule.selector)) {
      const { base, pseudo: own } = pseudoOf(member);
      if (own !== pseudo) continue;
      try {
        if (matches(el, base === '' ? '*' : base))
          out.push({ rule, selector: member, specificity: specificity(member) });
      } catch {
        unparsed.add(member);
      }
    }
  }
  return out.sort((x, y) => x.specificity - y.specificity || x.rule.order - y.rule.order);
}

/** What `prop` is on `el` (or its pseudo-element): the last matching rule that sets it; a custom property that inherits is looked for up the tree. */
export function resolve(
  sheet: Sheet,
  el: Element,
  prop: string,
  pseudo?: Pseudo,
): string | undefined {
  const hit = matching(sheet, el, pseudo)
    .filter((m) => m.rule.decls.has(prop))
    .pop();
  // `inherit` is the parent's value (a box that draws no box handing on a registered property that does not inherit by itself).
  if (hit && hit.rule.decls.get(prop) === 'inherit')
    return el.parentElement ? resolve(sheet, el.parentElement, prop) : undefined;
  if (hit) return hit.rule.decls.get(prop);
  const inherits = prop.startsWith('--') ? (sheet.registered.get(prop)?.inherits ?? true) : false;
  if (!inherits) return undefined;
  const up = pseudo ? el : el.parentElement;
  return up ? resolve(sheet, up, prop) : undefined;
}

/** `value` with every `var(--x, fallback)` replaced by what `--x` is on `el`. */
export function substitute(sheet: Sheet, el: Element, value: string): string {
  let out = value;
  for (let guard = 0; guard < 20 && out.includes('var('); guard++) {
    out = out.replace(
      /var\((--[\w-]+)(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
      (_all, name: string, fallback?: string) => {
        const found = resolve(sheet, el, name);
        return found !== undefined ? substitute(sheet, el, found) : (fallback ?? '').trim();
      },
    );
  }
  return out;
}

/** A `calc(Npx * M)` or `calc(1 - K * M)` of plain numbers, evaluated: the only arithmetic the edge's rules do. */
export function evaluate(expression: string): number {
  const text = expression.trim();
  const inner = /^calc\((.*)\)$/.exec(text)?.[1] ?? text;
  const clean = inner.replace(/px/g, '');
  if (!/^[\d\s.+\-*/()]+$/.test(clean)) throw new Error(`not arithmetic: ${expression}`);
  return Function(`"use strict";return (${clean})`)() as number;
}

export interface Scroll {
  /** The scroll offset of the screen's scroller, and of the page. */
  scroller: number;
  page: number;
}

/**
 * The number `prop` is at `scroll` on `el` once its animation has run: the keyframes' `from` and `to` as the animation's range and timeline place them, or what the cascade
 * says where no animation applies (there is no animation, or its timeline is not one this element can see: a named timeline no scroller of the screen defines).
 */
export function animatedNumber(
  sheet: Sheet,
  el: Element,
  prop: string,
  scroll: Scroll,
  visible: (timeline: string) => boolean,
): number {
  const name =
    resolve(sheet, el, 'animation-name') ??
    /^([\w-]+)/.exec(resolve(sheet, el, 'animation') ?? '')?.[1];
  const frames = name ? sheet.keyframes.get(name) : undefined;
  const timeline = resolve(sheet, el, 'animation-timeline');
  const range = resolve(sheet, el, 'animation-range');
  const rest = Number(resolve(sheet, el, prop) ?? sheet.registered.get(prop)?.initial ?? 1);
  if (!frames || !timeline || !range) return rest;
  const root = /^scroll\(root/.test(timeline);
  // `scroll(nearest)`: the nearest ancestor that scrolls (by the sheet's `overflow-y`), or the page where none does.
  const nearest = /^scroll\(nearest/.test(timeline);
  if (!root && !nearest && !visible(timeline)) return rest;
  const [from, to] = range.split(/\s+/).map((v) => parseFloat(v)) as [number, number];
  const inScroller = () => {
    for (let up = el.parentElement; up; up = up.parentElement) {
      if (/auto|scroll/.test(resolve(sheet, up, 'overflow-y') ?? '')) return true;
    }
    return false;
  };
  const at = root || (nearest && !inScroller()) ? scroll.page : scroll.scroller;
  const p = Math.min(1, Math.max(0, (at - from) / (to - from)));
  const start = Number(frames.get('from')?.get(prop));
  const end = Number(frames.get('to')?.get(prop));
  return start + (end - start) * p;
}
