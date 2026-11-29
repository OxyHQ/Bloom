/**
 * The language's web classes (web-sheet.ts adopts them): the class that sets
 * a `property:value` (a role as `property:@role`), and the sheet holding every
 * such class, in react-native-web's precedence order.
 *
 * The generated table is compact (`WEB_RULES`: one template per property and
 * the values that fill it), and is expanded here once, on the first view
 * styled on the web: the class table on the first lookup, the sheet's text on
 * the first adoption. The expansion gives back, character for character, the
 * sheet and the table react-native-web's compiler wrote (generate.mjs checks it
 * and web-classes.test.ts its digest). Native never loads this module or the
 * table (web-classes.native.ts).
 */
import { WEB_ROLES, WEB_RULES } from './generated/web-sheet.generated';

export { GEOMETRY_VAR } from './generated/web-sheet.generated';

/** FNV-1a, base 36: the class name of a key, as generate.mjs names it. */
function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(36);
}

let names: Map<string, string> | undefined;

/** Every key's class, read from the table on the first lookup. */
function classes(): Map<string, string> {
  if (names === undefined) {
    names = new Map();
    for (const [property, , , values] of WEB_RULES)
      for (const value of values.split('|')) {
        const key = `${property}:${value}`;
        if (!names.has(key)) names.set(key, `bl${hash(key)}`);
      }
  }
  return names;
}

/** The class that sets `key` (`property:value`, a role as `property:@role`), if the sheet has one. */
export function webClass(key: string): string | undefined {
  return classes().get(key);
}

/** Every key the sheet has a class for, with its class. */
export function webClasses(): ReadonlyMap<string, string> {
  return classes();
}

let sheet: string | undefined;

/** The sheet: one rule per line, in react-native-web's precedence order, then by class name. */
export function webSheet(): string {
  if (sheet === undefined) {
    const table = classes();
    const rules: { order: number; name: string; text: string }[] = [];
    for (const [property, order, template, values] of WEB_RULES)
      for (const value of values.split('|')) {
        const name = table.get(`${property}:${value}`) as string;
        const css = value.startsWith('@') ? (WEB_ROLES[value.slice(1)] as string) : value;
        rules.push({ order, name, text: template.replace('¤', name).split('§').join(css) });
      }
    // Stable: a class's rules keep the order they were written in.
    rules.sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    sheet = rules.map((rule) => rule.text).join('\n');
  }
  return sheet;
}
