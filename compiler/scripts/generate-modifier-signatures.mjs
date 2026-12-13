/**
 * The `Signature:` line of every modifier in docs/bloom-language-modifiers.mdx, in Bloom, written from the spec.
 *
 *   node scripts/generate-modifier-signatures.mjs [--check]   (in compiler/)
 *
 * A modifier's parameters are the spec's (`spec/language.json`'s `modifiers`): their number, their order, which may be
 * left out (`?`), and the type of each one the spec types itself: a token set is its Bloom type (`corner` is `Corner`,
 * `duration` is `DurationToken`, as `ui::token_type_name` names it), an object its labelled fields (`.frame(width:…)`),
 * `children` the trailing builder. What the spec leaves untyped (`value`, a closure, a condition) takes its name and its
 * Bloom type from `spec/modifier-signatures.json`, one entry per modifier: `"name"` for a parameter the spec types,
 * `"name: Type"` for one it does not. Arguments are positional (`.corner(.xl, .trailing)`), so each is written `_ name:`;
 * one that may be left out ends `= none`.
 *
 * `--check` writes nothing and fails when the names file and the spec disagree (a modifier missing, a parameter more or
 * fewer, a type given where the spec has one or missing where it has none) or when a page's line differs from what this
 * writes. Why: the lines were TypeScript, copied from the package that the generator of this page read, and stayed so after
 * both were deleted (#1731).
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenSetsOf, withoutComment } from './token-sets.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SPEC = join(here, '..', 'spec', 'language.json');
const NAMES = join(here, '..', 'spec', 'modifier-signatures.json');
const PAGE = join(here, '..', '..', 'docs', 'bloom-language-modifiers.mdx');

/** Token sets named otherwise as Bloom types (`ui::RENAMED_TOKEN_TYPES`). */
const RENAMED = { duration: 'DurationToken' };

/** A token set's name as a Bloom type: `space` is `Space`. */
export function tokenType(set) {
  return RENAMED[set] ?? set[0].toUpperCase() + set.slice(1);
}

/** Kinds the spec types without a token set. */
const PLAIN = { view: 'View', number: 'Double', boolean: 'Bool', string: 'String' };

/**
 * How the spec types one parameter kind (`corner`, `edge?`, `frame`, `value`): `{ optional, type }` with `type` the Bloom
 * type, `{ optional, object }` for an object's labelled fields, `{ optional, builder: true }` for the trailing builder, or
 * `{ optional }` alone when the spec leaves it untyped.
 */
export function kindOf(kind, spec, sets) {
  const optional = kind.endsWith('?');
  const name = kind.replace(/\?$/, '');
  if (name === 'children') return { optional, builder: true };
  const object = spec.objects?.[name];
  if (object && name !== '$comment') return { optional, object };
  if (PLAIN[name]) return { optional, type: PLAIN[name] };
  if (sets[name]) return { optional, type: tokenType(name) };
  return { optional };
}

/** One parameter of the names file: `"name"` or `"name: Type"`. */
function parseName(entry) {
  const at = entry.indexOf(':');
  return at < 0
    ? { name: entry.trim() }
    : { name: entry.slice(0, at).trim(), type: entry.slice(at + 1).trim() };
}

/** A type that may be `none`: `T?`, a function type in parentheses (`(() -> Void)?`). */
export function optionalType(type) {
  if (type.endsWith('?')) return type;
  return type.includes('->') ? `(${type})?` : `${type}?`;
}

/** An object's fields as labelled arguments, each one optional: `width: Length? = none`. */
function objectFields(object, sets) {
  const type = object.tokens && sets[object.tokens] ? tokenType(object.tokens) : 'Any';
  return (object.keys ?? []).map((key) => `${key}: ${type}? = none`);
}

/**
 * A modifier's signature in Bloom, or the problems that keep it from being written. `kinds` are the spec's, `names` the
 * names file's entry.
 */
export function signatureOf(modifier, kinds, names, spec, sets) {
  const problems = [];
  // A modifier the checker reads otherwise than its spec entry says (`.drag(.horizontal) { d in … }`, whose spec entry is a
  // MotionValue's): its signature written out, with why.
  if (names && !Array.isArray(names) && typeof names.signature === 'string') {
    if (!names.why)
      return { problems: [`${modifier}: a written-out signature says why (\`why\`)`] };
    if (
      !names.signature.startsWith(`.${modifier}(`) &&
      !names.signature.startsWith(`.${modifier} {`)
    ) {
      return { problems: [`${modifier}: its written-out signature is not \`.${modifier}(…)\``] };
    }
    return { signature: names.signature };
  }
  if (!Array.isArray(names))
    return { problems: [`${modifier}: no entry in spec/modifier-signatures.json`] };
  if (names.length !== kinds.length) {
    return {
      problems: [
        `${modifier}: the spec has ${kinds.length} parameter(s) (${kinds.join(', ')}), spec/modifier-signatures.json ${names.length}`,
      ],
    };
  }
  const params = [];
  let builder = '';
  kinds.forEach((kind, i) => {
    const k = kindOf(kind, spec, sets);
    const { name, type } = parseName(names[i]);
    if (!name) problems.push(`${modifier}: parameter ${i + 1} has no name`);
    if (k.builder) {
      if (type)
        problems.push(`${modifier}: \`${name}\` is the trailing builder; the spec types it`);
      builder = ' { … }';
      return;
    }
    if (k.object) {
      if (type)
        problems.push(
          `${modifier}: \`${name}\` is the spec's object \`${kind}\`; the spec types it`,
        );
      params.push(...objectFields(k.object, sets));
      return;
    }
    const known = k.type;
    if (known && type)
      problems.push(
        `${modifier}: \`${name}\` is \`${kind}\` in the spec, which types it (${known})`,
      );
    if (!known && !type)
      problems.push(`${modifier}: \`${name}\` (\`${kind}\`) needs its Bloom type: "${name}: Type"`);
    const written = known ?? type;
    params.push(
      k.optional ? `_ ${name}: ${optionalType(written)} = none` : `_ ${name}: ${written}`,
    );
  });
  if (problems.length) return { problems };
  return {
    signature: `.${modifier}(${params.join(', ')})${builder}`.replace('() { … }', ' { … }'),
  };
}

/** Every modifier's signature, and every problem. */
export function signatures(spec, names) {
  const sets = tokenSetsOf(spec);
  const modifiers = withoutComment(spec.modifiers);
  const out = {};
  const problems = [];
  for (const [modifier, kinds] of Object.entries(modifiers)) {
    const result = signatureOf(modifier, kinds, names[modifier], spec, sets);
    if (result.problems) problems.push(...result.problems);
    else out[modifier] = result.signature;
  }
  for (const modifier of Object.keys(withoutComment(names))) {
    if (!(modifier in modifiers))
      problems.push(`${modifier}: in spec/modifier-signatures.json, not a modifier of the spec`);
  }
  return { out, problems };
}

/**
 * The page with each modifier section's `- Signature:` line written: replaced where it is, else put after its
 * `- Parameters:` line. A section is a `### \`name\`` heading of a modifier the spec has.
 */
export function writePage(page, sigs) {
  const lines = page.split('\n');
  const result = [];
  let current = null;
  let wrote = false;
  const flush = () => {
    if (current && !wrote && sigs[current]) {
      const at = result.findLastIndex((l) => l.startsWith('- Parameters:'));
      const line = `- Signature: \`${sigs[current]}\``;
      if (at >= 0 && at > result.findLastIndex((l) => l.startsWith('### ')))
        result.splice(at + 1, 0, line);
    }
  };
  for (const line of lines) {
    const heading = /^### `([^`]+)`$/.exec(line);
    if (heading || /^## /.test(line)) {
      flush();
      current = heading ? heading[1] : null;
      wrote = false;
    }
    if (current && sigs[current] && line.startsWith('- Signature:')) {
      result.push(`- Signature: \`${sigs[current]}\``);
      wrote = true;
      continue;
    }
    result.push(line);
  }
  flush();
  // The count in the page's opening line is the spec's.
  return result
    .join('\n')
    .replace(
      /^Every modifier the language has \(\d+\)/m,
      `Every modifier the language has (${Object.keys(sigs).length})`,
    );
}

function main(argv) {
  const check = argv.includes('--check');
  const spec = JSON.parse(readFileSync(SPEC, 'utf8'));
  const names = JSON.parse(readFileSync(NAMES, 'utf8'));
  const { out, problems } = signatures(spec, names);
  if (problems.length) {
    for (const p of problems) console.error(`  FAIL ${p}`);
    console.error(
      "spec/modifier-signatures.json does not match the spec: give each modifier its parameters' names, in order.",
    );
    return 1;
  }
  const page = readFileSync(PAGE, 'utf8');
  const written = writePage(page, out);
  if (written === page) {
    console.log(`modifier signatures: ${Object.keys(out).length} current`);
    return 0;
  }
  if (check) {
    console.error(
      'docs/bloom-language-modifiers.mdx: a Signature line differs from the spec: run node scripts/generate-modifier-signatures.mjs (in compiler/)',
    );
    return 1;
  }
  writeFileSync(PAGE, written);
  console.log(`modifier signatures: ${Object.keys(out).length} written`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main(process.argv.slice(2)));
}
