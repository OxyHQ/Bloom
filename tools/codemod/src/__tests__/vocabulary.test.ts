import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  installedSpec,
  renameVocabulary,
  toLegacyVocabulary,
  vocabularyAgainst,
} from '../vocabulary';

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

describe('legacy vocabulary', () => {
  it('writes the names of the language before the toolbar rename', () => {
    const code = [
      "import { Embed, TopToolbar } from '@oxy.so/bloom-language';",
      "toElement(TopToolbar('Shop').presentation('floating').inPage())",
      "Embed(content).screenScroll('auto').topToolbar(Embed(header));",
    ].join('\n');
    expect(toLegacyVocabulary(code)).toBe(
      [
        "import { Embed, Header } from '@oxy.so/bloom-language';",
        "toElement(Header('Shop').presentation('floating').inPage())",
        "Embed(content).screenScroll('auto').header(Embed(header));",
      ].join('\n'),
    );
  });
  it('undoes the forward rename', () => {
    const code = 'x.header(Header("a"))';
    expect(toLegacyVocabulary(renameVocabulary(code).code)).toBe(code);
  });
});

describe('bloomPin', () => {
  it('is the vocabulary this codemod carries (run `node scripts/pin.mjs` after it changes)', () => {
    const root = join(__dirname, '..', '..');
    const pin = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).bloomPin;
    expect(pin.spec).toBe(
      createHash('sha256')
        .update(readFileSync(join(root, 'language/spec/language.json')))
        .digest('hex'),
    );
  });
});
