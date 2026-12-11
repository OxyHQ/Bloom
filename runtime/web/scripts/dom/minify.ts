import { transformSync } from 'esbuild';

/**
 * Compact only whitespace. Selector combinators, strings and CSS math keep their meaning. Each rule ends its own line
 * (`ruleLines`): the generated stylesheets (`styles.generated.ts`, `structure.generated.ts`) are committed, and as one
 * minified line every two pull requests that touched `nodes.css` conflicted on the whole file; a line per rule merges
 * the way the source does, and the newline between two rules means nothing to CSS.
 */
export function minify(css: string): string {
  return ruleLines(
    transformSync(css, {
      loader: 'css',
      minifyWhitespace: true,
      legalComments: 'none',
      charset: 'utf8',
    }).code.trim(),
  );
}

/**
 * Minified CSS with a newline after each top-level rule: `a{x}b{y}@media(…){c{z}d{w}}` is `a{x}`, `b{y}` and `@media(…){c{z}d{w}}`,
 * one per line (an at-rule's block stays whole, as what reads a part of the sheet expects it). A brace inside a string or a comment
 * is not one. Removing every newline it adds gives back its input.
 */
export function ruleLines(css: string): string {
  let out = '';
  let quote: string | undefined;
  let comment = false;
  let depth = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!;
    out += c;
    if (comment) {
      if (c === '/' && css[i - 1] === '*') comment = false;
      continue;
    }
    if (quote) {
      if (c === '\\') {
        out += css[++i] ?? '';
      } else if (c === quote) {
        quote = undefined;
      }
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '*' && css[i - 1] === '/') comment = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && i + 1 < css.length && css[i + 1] !== '\n') out += '\n';
    }
  }
  return out;
}
