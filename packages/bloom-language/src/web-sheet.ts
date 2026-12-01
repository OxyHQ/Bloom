import { Platform } from 'react-native';
import { adoptStyleSheet } from '@oxy.so/bloom/styles';

import { PRESS_RING_CSS } from './dom/press-role';
import { BREAKPOINT, VARIANT_SELECTORS } from './generated/spec.generated';
import { webSheet } from './web-classes';
import { LIVE_ORDER, termsOf, type LiveCondition, type LiveTerm } from './variants';

/**
 * Puts the language's generated stylesheet on the page, through Bloom's
 * `adoptStyleSheet`, as Bloom's own web forks inject theirs.
 *
 * The sheet is built at build time from the spec (every class a token can
 * select), so nothing is compiled or inserted per style at runtime. It is a
 * constructed stylesheet: CSP's `style-src` does not apply to CSSOM, and an
 * adopted sheet orders AFTER every sheet in the document, react-native-web's
 * included, so a language class wins over react-native-web's base `View`/`Text`
 * reset at equal specificity. (A host never mixes the two for one property:
 * styleq keeps one class per property.) A repeat call parses and adopts nothing.
 */
export function adoptLanguageSheet(): void {
  if (Platform.OS !== 'web') return;
  adoptStyleSheet('bloom-language', webSheet());
  // The ink classes' sheet follows it, adopted with it so the variant sheets follow both.
  adoptStyleSheet('bloom-language-ink-classes', inkSheet);
  // A pressable's keyboard focus ring (`press-role.ts`), as Bloom's Button draws it.
  adoptStyleSheet('bloom-language-press', PRESS_RING_CSS);
}

/** A variant class's suffix: its condition, terms joined by `-` (`md-hovered`). */
export function variantSuffix(condition: LiveCondition): string {
  return condition.replaceAll('+', '-');
}

/**
 * The selector of a condition's terms that are no breakpoint (`&` standing for
 * the class it styles). Each spec selector holds `&` once and is one compound
 * selector around it, so terms compose by putting one in the other's `&`: the
 * states on the class itself (each answers the class's nearest anchor, so two
 * states are both of one view), the scheme's on the document around them.
 */
function termsSelector(terms: readonly LiveTerm[]): string {
  const states = terms.filter((term) => term !== 'dark' && !(term in BREAKPOINT));
  const outer = terms.includes('dark') ? [...states, 'dark'] : states;
  return outer.reduce(
    (selector, term) =>
      VARIANT_SELECTORS[term as keyof typeof VARIANT_SELECTORS].replace('&', selector),
    '&',
  );
}

/**
 * One rule of the generated sheet: its place in react-native-web's order, what
 * follows the class in its selector, its declarations, and whether the
 * selector is inside `:where()` (no specificity, as Tailwind's `space-y` rule).
 */
type GeneratedRule = readonly [index: number, rest: string, declarations: string, where: boolean];

/** `:where(` around a selector of the sheet (a child spacing's rule). */
const WHERE = ':where(';

/**
 * The generated sheet's rules by class. A rule is `.<class><rest>{…}`, or
 * `:where(.<class><rest>){…}`: `rest` is what follows the class in its
 * selector (`>*` for what a `pointerEvents` rule reaches, `> :not(:last-child)`
 * for a child spacing's), kept after it; a class can have more than one.
 */
let generated: ReadonlyMap<string, readonly GeneratedRule[]> | undefined;
function generatedRules(): ReadonlyMap<string, readonly GeneratedRule[]> {
  if (generated === undefined) {
    const rules = new Map<string, GeneratedRule[]>();
    webSheet()
      .split('\n')
      .forEach((rule, index) => {
        const open = rule.indexOf('{');
        const where = rule.startsWith(WHERE);
        const selector = where ? rule.slice(WHERE.length + 1, open - 1) : rule.slice(1, open);
        const end = /^[\w-]+/.exec(selector)?.[0].length ?? selector.length;
        const name = selector.slice(0, end);
        const list = rules.get(name) ?? [];
        list.push([index, selector.slice(end), rule.slice(open), where]);
        rules.set(name, list);
      });
    generated = rules;
  }
  return generated;
}

/**
 * A variant sheet: the rules of the generated classes `names` again under one
 * live condition, as `<class>-<condition>`, in the generated sheet's order. A
 * breakpoint is a min-width media query, the scheme and the states the spec's
 * selectors (`.dark &`, the nearest anchor's state). A condition that joins
 * several (a variant inside a variant) is all of them: the widest breakpoint's
 * query around the other terms' selector.
 */
export function variantSheet(condition: LiveCondition, names: Iterable<string>): string {
  const rules = generatedRules();
  const ordered = [...new Set(names)]
    .flatMap((name) =>
      (rules.get(name) ?? inkRules.get(name) ?? []).map((rule) => [name, rule] as const),
    )
    .sort((a, b) => a[1][0] - b[1][0]);
  if (ordered.length === 0) return '';
  const terms = termsOf(condition);
  const suffix = variantSuffix(condition);
  const selector = termsSelector(terms);
  const body = ordered.map(([name, [, rest, declarations, where]]) =>
    where
      ? `${WHERE}${selector.replace('&', `.${name}-${suffix}`)}${rest})${declarations}`
      : `${selector.replace('&', `.${name}-${suffix}${rest}`)}${declarations}`,
  );
  const widths = terms
    .map((term) => (BREAKPOINT as Record<string, number | undefined>)[term])
    .filter((width) => width !== undefined);
  return widths.length === 0
    ? body.join('\n')
    : `@media (min-width: ${Math.max(...widths)}px){${body.join('')}}`;
}

/** The classes each live condition has drawn, and its sheet's text. */
const drawn = new Map<LiveCondition, { names: Set<string>; css: string }>();

/**
 * Puts the rules of classes `names` under `condition` on the page: one
 * constructed sheet per live condition, holding exactly the variant classes
 * that have rendered, so a page parses only the variants it draws. A class is
 * added the first time a style naming it is resolved (styles are cached by
 * key, so once), and the condition's sheet is rewritten in the generated
 * sheet's order.
 *
 * The sheets sit after the language's own, in the order conditions override
 * (`LIVE_ORDER`, then each condition that joins several, in the order they
 * first render), each adopted (empty until it draws) on the first variant.
 * Order and specificity do the overriding: a breakpoint's rule has the base
 * rule's specificity and comes after it (a wider breakpoint after a narrower);
 * the scheme's selector is one class stronger, a state's two (a press after a
 * hover), and a joined condition's at least its strongest term's. Within each
 * sheet, rules keep react-native-web's precedence.
 */
export function adoptVariantClasses(condition: LiveCondition, names: readonly string[]): void {
  if (Platform.OS !== 'web') return;
  adoptLanguageSheet();
  let entry = drawn.get(condition);
  if (entry === undefined) {
    entry = { names: new Set(), css: '' };
    drawn.set(condition, entry);
  }
  const size = entry.names.size;
  for (const name of names) entry.names.add(name);
  if (entry.names.size !== size) entry.css = variantSheet(condition, entry.names);
  for (const live of LIVE_ORDER)
    adoptStyleSheet(`bloom-language-${live}`, drawn.get(live)?.css ?? '');
  for (const [joined, { css }] of drawn)
    if (joined.includes('+')) adoptStyleSheet(`bloom-language-${variantSuffix(joined)}`, css);
}

/**
 * The language's sheets as server-rendered HTML takes them, in the order
 * they are adopted: the generated sheet and the ink classes drawn, then each
 * live condition's variant sheet that has drawn a class (the same ids
 * `adoptVariantClasses` adopts), then the inks those classes paint.
 */
export function languageSheets(): (readonly [id: string, css: string])[] {
  const sheets: (readonly [string, string])[] = [['bloom-language', webSheet()]];
  if (inkSheet) sheets.push(['bloom-language-ink-classes', inkSheet]);
  for (const live of LIVE_ORDER) {
    const css = drawn.get(live)?.css;
    if (css) sheets.push([`bloom-language-${live}`, css]);
  }
  for (const [joined, { css }] of drawn)
    if (joined.includes('+') && css) sheets.push([`bloom-language-${variantSuffix(joined)}`, css]);
  if (inks.size > 0) sheets.push(['bloom-language-ink', inkDeclarations()]);
  return sheets;
}

/** The ink classes drawn so far, by name: their generated class's rules, painting the ink. */
const inkRules = new Map<string, readonly GeneratedRule[]>();
/** The ink classes' rules, in the generated sheet's order. */
let inkSheet = '';

/**
 * A class painting `ink` (a role at an opacity, `var(--bl-…)`) where the
 * generated class `base` paints the role as `paint`: `base`'s rules with the
 * ink for the role's colour, named `<base>-<role>-<opacity>`. Added the first
 * time a style naming it is resolved; `undefined` when `base` does not write
 * `paint`.
 *
 * A class, not an inline style, so a live variant can override it: the
 * variant is this class again under its condition (`variantSheet`), in the
 * generated sheet's order. Its sheet follows the language's: a view's own
 * classes never write one property twice (styleq keeps one class per style
 * key, and an edge's border colour and every edge's are two views).
 */
export function inkClass(
  base: string,
  token: string,
  paint: string,
  ink: string,
): string | undefined {
  const name = `${base}-${token.replace('/', '-')}`;
  if (inkRules.has(name)) return name;
  const rules = generatedRules().get(base) ?? [];
  if (rules.length === 0 || !rules.every(([, , declarations]) => declarations.includes(paint)))
    return undefined;
  inkRules.set(
    name,
    rules.map(([index, rest, declarations, where]) => [
      index,
      rest,
      declarations.replaceAll(paint, ink),
      where,
    ]),
  );
  inkSheet = [...inkRules]
    .flatMap(([ruleName, list]) => list.map((rule) => [ruleName, rule] as const))
    .sort((a, b) => a[1][0] - b[1][0])
    .map(([ruleName, [, rest, declarations, where]]) =>
      where ? `${WHERE}.${ruleName}${rest})${declarations}` : `.${ruleName}${rest}${declarations}`,
    )
    .join('\n');
  adoptLanguageSheet();
  return name;
}

/** The colours at an opacity drawn so far: each custom property and the mix it holds. */
const inks = new Map<string, string>();

/**
 * Declares the custom property `name` as `value` (a role's colour at an
 * opacity, `webInk`): one sheet holding exactly the inks that have rendered,
 * a property added the first time a style naming it is resolved.
 *
 * The rule is on every element (`*`), not the root: a custom property's
 * `var()` is substituted where it is declared, so one declared at the root
 * would keep the root's colours inside a colour scope (Bloom's `ColorScope`
 * declares its palette on its own element). Declared on each element, it
 * mixes the palette that element sees, so a scheme, a preset or a scope
 * repaints it with no JavaScript.
 */
export function adoptInk(name: string, value: string): void {
  if (Platform.OS !== 'web' || inks.get(name) === value) return;
  inks.set(name, value);
  adoptStyleSheet('bloom-language-ink', inkDeclarations());
}

/** The ink sheet: every ink drawn so far, declared on every element. */
function inkDeclarations(): string {
  let declarations = '';
  for (const [ink, mix] of inks) declarations += `${ink}:${mix};`;
  return `*{${declarations}}`;
}
