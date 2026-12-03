import { transformSync } from 'esbuild';

/** Compact only whitespace. Selector combinators, strings and CSS math keep their meaning. */
export function minify(css: string): string {
  return transformSync(css, {
    loader: 'css',
    minifyWhitespace: true,
    legalComments: 'none',
    charset: 'utf8',
  }).code.trim();
}
