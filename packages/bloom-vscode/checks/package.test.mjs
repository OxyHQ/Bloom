// node --test checks/: what the Marketplace and Open VSX show, the editor's
// language configuration, and the compiler commands the client starts.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, normalize } from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url));
const manifest = JSON.parse(read('package.json'));
const config = JSON.parse(read('language-configuration.json'));
const { candidates } = require('../src/bloomc-path.js');

test('the listing: Bloom Language, the language by Oxy, with its icon, links and categories', () => {
  assert.equal(manifest.publisher, 'oxy');
  assert.equal(manifest.displayName, 'Bloom Language');
  assert.match(manifest.description, /^Bloom, the language by Oxy/);
  // Not an npm package: Oxy's npm release publishes every package that is not private.
  assert.equal(manifest.private, true);
  assert.equal(manifest.license, 'SEE LICENSE IN LICENSE');
  assert.equal(manifest.pricing, 'Free');
  for (const link of [manifest.homepage, manifest.bugs.url, manifest.qna])
    assert.match(link, /^https:\/\/github\.com\/OxyHQ\/Bloom\b/);
  assert.deepEqual(manifest.categories, [
    'Programming Languages',
    'Snippets',
    'Formatters',
    'Linters',
  ]);

  // A PNG of at least 128 by 128 (the Marketplace takes no SVG icon).
  const icon = read(manifest.icon);
  assert.equal(icon.subarray(1, 4).toString(), 'PNG');
  const [width, height] = [icon.readUInt32BE(16), icon.readUInt32BE(20)];
  assert.equal(width, height);
  assert.ok(width >= 128, `the icon is ${width}px`);
});

test('.bloom files show the Bloom mark: the language declares a light and a dark file icon inside the package', () => {
  // The fallback VS Code (1.64 and later) uses when the file icon theme has no icon for the language.
  const language = manifest.contributes.languages.find((entry) => entry.id === 'bloom');
  assert.ok(language, 'the bloom language');
  assert.deepEqual(Object.keys(language.icon ?? {}).sort(), ['dark', 'light']);
  for (const path of [language.icon.light, language.icon.dark]) {
    assert.equal(typeof path, 'string');
    assert.ok(
      !isAbsolute(path) && !normalize(path).split(/[\\/]/).includes('..'),
      `${path} leaves the package`,
    );
    assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), `${path} does not exist`);
  }
  const [major, minor] = manifest.engines.vscode.match(/\d+/g).map(Number);
  assert.ok(major > 1 || (major === 1 && minor >= 64), 'language icons need VS Code 1.64');
});

test('the README links only absolute URLs, which the listing can follow', () => {
  const readme = read('README.md').toString();
  for (const [, url] of readme.matchAll(/\]\(([^)]+)\)/g)) assert.match(url, /^https:\/\//);
  assert.doesNotMatch(readme, /<img|!\[/, 'no images: the Marketplace refuses most of them');
});

test('the language configuration', () => {
  const regex = (pattern) => new RegExp(pattern);
  const words = (text) => [...text.matchAll(new RegExp(config.wordPattern, 'g'))].map((m) => m[0]);
  assert.deepEqual(words('@State private var draft = $0.id + $draft #expect(1_000)'), [
    '@State',
    'private',
    'var',
    'draft',
    '$0',
    'id',
    '$draft',
    '#expect',
    '1_000',
  ]);
  assert.deepEqual(words('0xff 1.5 2e3'), ['0xff', '1.5', '2e3']);

  const { increaseIndentPattern, decreaseIndentPattern } = config.indentationRules;
  for (const line of [
    'struct Post {',
    '  HStack(',
    'case .ready(let n):',
    '  default:',
    'a { // b',
  ])
    assert.match(line, regex(increaseIndentPattern), line);
  for (const line of ['// a {', 'case loading', 'Text("{")', 'let x = 1'])
    assert.doesNotMatch(line, regex(increaseIndentPattern), line);
  for (const line of ['}', '  )', 'case let .failed(message):', 'default:', '} label: {'])
    assert.match(line, regex(decreaseIndentPattern), line);
  assert.doesNotMatch('  case loading', regex(decreaseIndentPattern));

  const docs = config.onEnterRules[0];
  assert.match('  /// A post.', regex(docs.beforeText));
  assert.doesNotMatch('  //// a rule', regex(docs.beforeText));
  assert.equal(docs.action.appendText, '/// ');
  assert.ok(config.autoClosingPairs.some((pair) => pair.open === '"""' && pair.close === '"""'));
});

test('the PATH serves bloomc, then bloom; a setting or the workspace, only itself', () => {
  assert.deepEqual(
    candidates({ command: 'bloomc', args: ['lsp'], from: 'path' }).map((c) => c.command),
    ['bloomc', 'bloom'],
  );
  const own = { command: '/x/bloom', args: ['lsp'], from: 'setting' };
  assert.deepEqual(candidates(own), [own]);
});

test('every command the manifest lists is registered, and formatting on save stays the user’s choice', () => {
  const { readdirSync } = require('node:fs');
  const sources = readdirSync(new URL('../src', import.meta.url))
    .map((file) => read(`src/${file}`).toString())
    .join('\n');
  for (const { command } of manifest.contributes.commands)
    assert.ok(sources.includes(`'${command}'`), `${command} is not registered`);
  const bloom = manifest.contributes.configurationDefaults['[bloom]'];
  assert.equal(bloom['editor.defaultFormatter'], `${manifest.publisher}.${manifest.name}`);
  assert.equal(bloom['editor.formatOnSave'], undefined);
});

test('bloom.json is JSON with comments, validated by the compiler’s schema the extension carries', () => {
  const ours = JSON.parse(read('schemas/bloom.schema.json'));
  const compiler = JSON.parse(read('../bloom-language-compiler/schema/bloom.schema.json'));
  // The editor's own keywords aside (trailing commas, comments), the compiler's schema as it is.
  const { allowTrailingCommas, allowComments, ...rest } = ours;
  assert.equal(allowTrailingCommas, true);
  assert.equal(allowComments, true);
  assert.deepEqual(rest, compiler, 'copy schema/bloom.schema.json of the compiler into schemas/');
  assert.deepEqual(manifest.contributes.jsonValidation, [
    { fileMatch: 'bloom.json', url: './schemas/bloom.schema.json' },
  ]);
  const jsonc = manifest.contributes.languages.find((l) => l.id === 'jsonc');
  assert.deepEqual(jsonc?.filenames, ['bloom.json']);
});
