/**
 * The language's spec, assembled: `compiler/spec/language.json` with its large sections filled from one file per entry, so a
 * pull request that adds, changes or removes a node, a modifier, a token set or a signature touches that entry's file only and
 * never another's (each was a line or a block of one shared file, and every pull request that touched the spec conflicted with
 * every other one). The assembled spec is never written to the repository.
 *
 *   compiler/spec/nodes/<kind>.json              spec.nodes[kind]
 *   compiler/spec/modifiers/<name>.json          spec.modifiers[name]
 *   compiler/spec/enums/<set>.json               spec.enums[set]           (the token sets)
 *   compiler/spec/signatures/<Constructor>.json  spec.signatures[Constructor]
 *   compiler/spec/modifier-signatures/<name>.json  modifierSignaturesOf()[name]
 *
 * A section's `$comment` stays in language.json (`"nodes": { "$comment": "…" }`); its entries follow it in order.txt's order,
 * then by name (`entriesOf`).
 */
// CommonJS, so every reader loads it: the scripts (ESM), the DOM runtime's generator (Bun) and its tests (Jest).
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

/** compiler/spec. */
const SPEC_DIR = __dirname;
/** The sections of language.json kept one file per entry, each in the directory of its name. */
const SPLIT_SECTIONS = ['nodes', 'modifiers', 'enums', 'signatures'];

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The entries of `dir`'s `<name>.json` files, after `head` (a section's `$comment`): first in the order `dir/order.txt` lists them
 * (the order the spec had as one file, which messages and generated tables keep), then the ones it does not list, by name. A
 * name order.txt lists with no file is skipped, so removing an entry never edits it, and a new entry needs no line in it.
 */
function entriesOf(dir, head = {}) {
  const out = { ...head };
  const names = new Set(
    readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.slice(0, -'.json'.length)),
  );
  let listed = [];
  try {
    listed = readFileSync(join(dir, 'order.txt'), 'utf8').split('\n').filter(Boolean);
  } catch {}
  const order = [
    ...listed.filter((n) => names.has(n)),
    ...[...names].filter((n) => !listed.includes(n)).sort(byName),
  ];
  for (const name of new Set(order))
    out[name] = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));
  return out;
}

const cache = new Map();

/** The assembled spec of `dir` (compiler/spec by default). Each call returns a fresh copy. */
function specOf(dir = SPEC_DIR) {
  if (!cache.has(dir)) {
    const spec = JSON.parse(readFileSync(join(dir, 'language.json'), 'utf8'));
    for (const section of SPLIT_SECTIONS)
      spec[section] = entriesOf(join(dir, section), spec[section] ?? {});
    cache.set(dir, JSON.stringify(spec));
  }
  return JSON.parse(cache.get(dir));
}

/** The modifiers' parameter names for their Bloom signatures (`modifier-signatures.json`'s `$comment`, then one file each). */
function modifierSignaturesOf(dir = SPEC_DIR) {
  const head = JSON.parse(readFileSync(join(dir, 'modifier-signatures.json'), 'utf8'));
  return entriesOf(join(dir, 'modifier-signatures'), head);
}

module.exports = { SPEC_DIR, SPLIT_SECTIONS, entriesOf, specOf, modifierSignaturesOf };

// `node compiler/spec/load.cjs`: the assembled spec as JSON, for a reader that wants the file it used to read.
if (require.main === module) process.stdout.write(`${JSON.stringify(specOf(), null, 2)}\n`);
