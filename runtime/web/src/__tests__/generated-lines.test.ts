// The generated stylesheets are committed (`styles.generated.ts`, `structure.generated.ts`), and were one minified line each: every two pull requests
// that touched `nodes.css` conflicted on the whole file and jammed the merge queue. The generator ends each top-level rule on its own line
// (`scripts/dom/minify.ts`), so two changes to different rules merge as the source does.

import { ruleLines } from '../../scripts/dom/minify';
import { DOM_STRUCTURE } from '../structure.generated';
import { STYLESHEET } from '../styles.generated';

describe('a rule per line', () => {
  it('ends each top-level rule on its own line and keeps an at-rule block whole', () => {
    expect(ruleLines('a{x:1}b{y:2}@media(min-width:1px){c{z:3}d{w:4}}e{v:5}')).toBe(
      'a{x:1}\nb{y:2}\n@media(min-width:1px){c{z:3}d{w:4}}\ne{v:5}',
    );
  });

  it('reads no brace inside a string or a comment', () => {
    expect(ruleLines('a{content:"}{"}/*}*/b{c:\'}\'}')).toBe('a{content:"}{"}\n/*}*/b{c:\'}\'}');
  });

  it('adds nothing but newlines between rules', () => {
    const css = 'a{x:1}b{y:2}@media(hover:hover){c{z:3}}';
    expect(ruleLines(css).replace(/\n/g, '')).toBe(css);
  });

  it('is how both stylesheets are written: every line holds one top-level rule', () => {
    for (const sheet of [STYLESHEET, DOM_STRUCTURE]) {
      const lines = sheet.split('\n');
      expect(lines.length).toBeGreaterThan(1000);
      expect(lines.filter((line) => ruleLines(line) !== line)).toEqual([]);
    }
  });
});
