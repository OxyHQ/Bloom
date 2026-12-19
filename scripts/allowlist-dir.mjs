/**
 * A coverage allowlist kept one file per entry (`scripts/node-coverage-allowlist/<Constructor>.json`,
 * `scripts/modifier-coverage-allowlist/<Node.modifier>.json`): `{ "missing": [platforms], "owner": "who" }`, and the list's
 * explanation in the directory's README.md. A pull request that takes out an entry deletes its file and one that adds an entry
 * adds a file, so two of them never touch the same text: as one JSON file, each pair of neighbouring changes conflicted.
 *
 * An id is its file's name without `.json`; a universal modifier's `*.name` is `universal.name` (no `*` in a file name, which
 * Windows refuses, and no constructor is lowercase).
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNIVERSAL = 'universal.';
const fileOf = (id) => (id.startsWith('*.') ? UNIVERSAL + id.slice(2) : id);
const idOf = (file) => (file.startsWith(UNIVERSAL) ? `*.${file.slice(UNIVERSAL.length)}` : file);

/** The allowlist in `dir`: each entry by its id, in id order. */
export function readAllowlist(dir) {
  const out = {};
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  for (const file of files.sort())
    out[idOf(file.slice(0, -'.json'.length))] = JSON.parse(readFileSync(join(dir, file), 'utf8'));
  return out;
}

/** One entry's file, as Biome formats it: its platforms, then its owner, then anything else it says, one field a line. */
export function entryText(entry) {
  const { missing, owner, ...rest } = entry;
  const fields = Object.entries({ missing, owner, ...rest }).map(
    ([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v).replaceAll('","', '", "')}`,
  );
  return `{\n${fields.join(',\n')}\n}\n`;
}

/** Writes `allowlist` (its `$` keys left out) into `dir`, one file per entry, and deletes the files of the entries it lacks. */
export function writeAllowlist(dir, allowlist) {
  mkdirSync(dir, { recursive: true });
  const keep = new Set();
  for (const [id, entry] of Object.entries(allowlist)) {
    if (id.startsWith('$')) continue;
    const file = `${fileOf(id)}.json`;
    keep.add(file);
    writeFileSync(join(dir, file), entryText(entry));
  }
  for (const file of readdirSync(dir))
    if (file.endsWith('.json') && !keep.has(file)) rmSync(join(dir, file));
}
