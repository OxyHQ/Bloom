// node --test test/modifier-signatures.test.mjs: the modifiers reference's Signature lines are Bloom, written from the spec
// (scripts/generate-modifier-signatures.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  optionalType,
  signatureOf,
  signatures,
  tokenType,
  writePage,
} from '../scripts/generate-modifier-signatures.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const spec = JSON.parse(readFileSync(join(here, '..', 'spec', 'language.json'), 'utf8'));
const names = JSON.parse(
  readFileSync(join(here, '..', 'spec', 'modifier-signatures.json'), 'utf8'),
);
const sets = { corner: [], cornerSide: [], duration: [], length: [] };
const mini = { objects: { frame: { keys: ['width', 'height'], tokens: 'length' } } };

test('a token set is its Bloom type, as the compiler names it', () => {
  assert.equal(tokenType('corner'), 'Corner');
  assert.equal(tokenType('cornerSide'), 'CornerSide');
  assert.equal(tokenType('duration'), 'DurationToken');
});

test('an optional function type is parenthesised', () => {
  assert.equal(optionalType('Bool'), 'Bool?');
  assert.equal(optionalType('() -> Void'), '(() -> Void)?');
  assert.equal(optionalType('String?'), 'String?');
});

test('the spec types what it can; the names file types the rest', () => {
  const sig = (m, kinds, n) => signatureOf(m, kinds, n, mini, sets);
  assert.deepEqual(sig('corner', ['corner', 'cornerSide?'], ['value', 'side']), {
    signature: '.corner(_ value: Corner, _ side: CornerSide? = none)',
  });
  assert.deepEqual(sig('frame', ['frame'], ['value']), {
    signature: '.frame(width: Length? = none, height: Length? = none)',
  });
  assert.deepEqual(sig('onLongPress', ['value', 'duration?'], ['action: () -> Void', 'duration']), {
    signature: '.onLongPress(_ action: () -> Void, _ duration: DurationToken? = none)',
  });
  assert.deepEqual(sig('hoverMenu', ['children'], ['content']), { signature: '.hoverMenu { … }' });
});

test('a names entry that disagrees with the spec is refused', () => {
  const sig = (m, kinds, n) => signatureOf(m, kinds, n, mini, sets).problems?.[0] ?? '';
  assert.match(sig('corner', ['corner', 'cornerSide?'], ['value']), /2 parameter/);
  assert.match(sig('corner', ['corner'], ['value: Double']), /the spec types it|which types it/);
  assert.match(sig('label', ['value'], ['value']), /needs its Bloom type/);
  assert.match(sig('label', ['value'], undefined), /no entry/);
  assert.match(sig('drag', ['value'], { signature: '.drag(_ a: Any)' }), /why/);
  assert.deepEqual(
    signatureOf('drag', ['value'], { signature: '.drag(_ a: Any)', why: 'x' }, mini, sets),
    {
      signature: '.drag(_ a: Any)',
    },
  );
});

test('a page section gets its line, replaced or put after its parameters', () => {
  const page =
    '### `corner`\n\n- Parameters: x\n- Signature: `.corner(value: CornerToken)`\n\n### `opacity`\n\n- Parameters: y\n';
  const out = writePage(page, {
    corner: '.corner(_ value: Corner)',
    opacity: '.opacity(_ value: Opacity)',
  });
  assert.equal(
    out,
    '### `corner`\n\n- Parameters: x\n- Signature: `.corner(_ value: Corner)`\n\n### `opacity`\n\n- Parameters: y\n- Signature: `.opacity(_ value: Opacity)`\n',
  );
});

test('every modifier of the spec has its signature, and the page is current', () => {
  const { out, problems } = signatures(spec, names);
  assert.deepEqual(problems, []);
  const page = readFileSync(join(here, '..', '..', 'docs', 'bloom-language-modifiers.mdx'), 'utf8');
  assert.equal(writePage(page, out), page, 'run node scripts/generate-modifier-signatures.mjs');
  assert.ok(
    !/- Signature: `[^`]*(=>|: string|: number|: boolean|\| undefined)/.test(page),
    'a TypeScript type is left',
  );
});
