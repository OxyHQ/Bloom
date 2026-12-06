import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { installedSpec, renameVocabulary, vocabularyAgainst } from '../vocabulary';

describe('vocabulary', () => {
  it('names only what the installed language renamed', () => {
    expect(vocabularyAgainst(installedSpec())).toEqual([]);
  });

  it('writes the toolbar names, calls only, whole words', () => {
    const { code, renamed } = renameVocabulary(
      [
        'Group(content)',
        '  .header(Header("Shop").backLabel("Back").inPage())',
        '  .headerPlacement(.overlay)',
        'PageFooter(actions)',
        'MyHeader(x)',
        'ChatHeader(chat)',
        'let header = 1',
        'a.footer = 2',
      ].join('\n'),
    );
    expect(code).toBe(
      [
        'Group(content)',
        '  .topToolbar(TopToolbar("Shop").backLabel("Back").inPage())',
        '  .topToolbarPlacement(.overlay)',
        'BottomToolbar(actions)',
        'MyHeader(x)',
        'ChatTopToolbar(chat)',
        'let header = 1',
        'a.footer = 2',
      ].join('\n'),
    );
    expect(renamed).toBe(5);
  });

  it('is idempotent', () => {
    const once = renameVocabulary('x.header(Header("a"))').code;
    expect(renameVocabulary(once)).toEqual({ code: once, renamed: 0 });
  });
});

describe('bloomPin', () => {
  it('is the language of this checkout (run `node scripts/pin.mjs` after the language changes)', () => {
    const root = join(__dirname, '..', '..');
    const pin = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).bloomPin;
    const language = join(root, '..', 'bloom-language');
    expect(pin).toEqual({
      language: JSON.parse(readFileSync(join(language, 'package.json'), 'utf8')).version,
      spec: createHash('sha256').update(readFileSync(join(language, 'spec/language.json'))).digest('hex'),
    });
  });
});
