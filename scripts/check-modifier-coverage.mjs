#!/usr/bin/env node

/**
 * Fails when a modifier of the spec (`compiler/spec`, `specOf()`) is not drawn on a platform: each one a node takes is part of
 * the language on the web, Android and iOS. Before this check an app found the gap at port time, or never: `Chip(…).hue(…)` was
 * declared, checked and compiled everywhere, and drawn nowhere (the DOM's handler was `() => {}`, Compose's `Chip` took no hue,
 * SwiftUI's had no method).
 *
 * What each platform draws is measured where the compiler is built (`--measure`, CI's language job), by
 * `scripts/probe-modifier-coverage.mjs`: a call of every modifier on every constructor (`Chip.hue`; `*.padding` a universal one,
 * on a stack), compiled for the three platforms and run on the DOM. The measure is never committed: it is the compiler's and the
 * runtimes' own, so a change elsewhere never makes it stale. What is committed is `scripts/modifier-coverage-allowlist/`, the
 * pairs a platform does not draw yet, each with who is drawing it now, one file per pair (`Chip.hue.json`, a universal one's
 * `universal.padding.json`; scripts/allowlist-dir.mjs):
 *
 * - a platform that does not draw a pair fails, unless the spec says the modifier means nothing there (`modifierPlatforms`: the
 *   document's head is the web's) or the allowlist names the pair with that platform and its owner;
 * - an allowlist entry that is stale fails too (the pair drawn there now): the list only shrinks. A modifier no platform draws
 *   and no app uses leaves the spec instead.
 *
 * Without the compiler (`bun run validate:repo`) it holds the allowlist to the spec alone: an owner for each entry,
 * known platforms, and no pair the spec no longer has.
 *
 * A platform that does not draw the node at all is node coverage's (`scripts/check-node-coverage.mjs`), not a gap here.
 *
 * Usage: node scripts/check-modifier-coverage.mjs                    # the allowlist and the spec (CI: `bun run validate:repo`)
 *        node scripts/check-modifier-coverage.mjs --measure          # and what the compiler draws (CI's language job; needs the
 *                                                                    # binaries, `cargo build -p bloomc -p bloom_native --bins`)
 *        node scripts/check-modifier-coverage.mjs --measure --report # each pair a platform does not draw, and why
 */

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAllowlist } from './allowlist-dir.mjs';
import { measure, PLATFORMS, probeCases } from './probe-modifier-coverage.mjs';
import { modifierSignaturesOf, specOf } from '../compiler/spec/load.cjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const _read = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));
/** One file per pair (scripts/allowlist-dir.mjs): `Node.modifier.json`, a universal one's `universal.modifier.json`. */
export const ALLOWLIST = 'scripts/modifier-coverage-allowlist';

/** The platforms a modifier means something on (`spec.modifierPlatforms`), every one when it lists none. */
export function platformsOf(spec, modifier) {
  const listed = spec.modifierPlatforms?.[modifier];
  return Array.isArray(listed) ? listed : PLATFORMS;
}

/** Each pair of the measure with the platforms that do not draw it, but where the spec says it means nothing. */
export function gaps(spec, pairs) {
  const out = [];
  for (const [id, entry] of Object.entries(pairs)) {
    const modifier = id.slice(id.indexOf('.') + 1);
    const means = platformsOf(spec, modifier);
    const missing = Object.keys(entry.missing ?? {})
      .filter((p) => means.includes(p))
      .sort();
    if (missing.length) out.push({ id, missing, why: entry.missing });
  }
  return out;
}

/** The modifier pairs of the spec: `Chip.hue` for each node's own, `*.padding` for each universal one. */
export function specPairs(spec) {
  return new Set(
    probeCases(spec)
      .filter((c) => c.modifier)
      .map((c) => c.id),
  );
}

/** What needs no compiler: the allowlist's form, its owners and platforms, and its pairs the spec's; the spec's modifierPlatforms. */
export function checkAllowlist(spec, allowlist) {
  const problems = [];
  const pairs = specPairs(spec);
  for (const [id, entry] of Object.entries(allowlist)) {
    if (id.startsWith('$')) continue;
    if (!pairs.has(id))
      problems.push(
        `allowlist: \`${id}\` is no longer a modifier of its node in the spec: remove its entry.`,
      );
    if (typeof entry.owner !== 'string' || entry.owner.trim() === '')
      problems.push(
        `allowlist: \`${id}\` names no owner: who is drawing it now (an agent, a person, a pull request).`,
      );
    const missing = Array.isArray(entry.missing) ? entry.missing : [];
    if (missing.length === 0 || missing.some((p) => !PLATFORMS.includes(p)))
      problems.push(`allowlist: \`${id}\` lists no platforms of ${PLATFORMS.join(', ')}.`);
  }
  for (const m of Object.keys(spec.modifierPlatforms ?? {})) {
    if (m.startsWith('$')) continue;
    if (!spec.modifiers?.[m])
      problems.push(`modifierPlatforms: \`${m}\` is no modifier of the spec.`);
    const listed = spec.modifierPlatforms[m];
    if (!Array.isArray(listed) || listed.length === 0 || listed.some((p) => !PLATFORMS.includes(p)))
      problems.push(`modifierPlatforms: \`${m}\` lists no platforms of ${PLATFORMS.join(', ')}.`);
  }
  return problems;
}

/** The allowlist held to the measure: what is not drawn and not listed, and what is listed and drawn now. */
export function compare(rows, allowlist, pairs) {
  const problems = [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const row of rows) {
    const listed = new Set(allowlist[row.id]?.missing ?? []);
    for (const p of row.missing.filter((x) => !listed.has(x))) {
      problems.push(
        `\`${row.id}\` is not drawn on ${p} (${row.why[p]}): draw it, or remove it from the spec. Only a modifier being drawn now goes in ${ALLOWLIST}, with its owner.`,
      );
    }
  }
  for (const [id, entry] of Object.entries(allowlist)) {
    if (id.startsWith('$') || !(id in pairs)) continue;
    const row = byId.get(id);
    const drawnNow = (entry.missing ?? []).filter((p) => !row?.missing.includes(p));
    if (!row)
      problems.push(`allowlist: \`${id}\` is drawn on every platform now: remove its entry.`);
    else if (drawnNow.length) {
      problems.push(
        `allowlist: \`${id}\` is drawn on ${drawnNow.join(', ')} now: take ${drawnNow.length > 1 ? 'them' : 'it'} out of its entry.`,
      );
    }
  }
  return problems;
}

function main(args) {
  const spec = specOf();
  const allowlist = readAllowlist(join(root, ALLOWLIST));
  const problems = checkAllowlist(spec, allowlist);
  let measured = '';
  if (args.includes('--measure')) {
    const names = modifierSignaturesOf();
    const pairs = measure(spec, names);
    const rows = gaps(spec, pairs);
    if (args.includes('--report')) {
      for (const r of rows)
        console.log(
          `${r.id.padEnd(40)} ${r.missing.join(' ').padEnd(18)} ${r.missing.map((p) => r.why[p]).join(' | ')}`,
        );
      console.log(`\n${rows.length} of ${Object.keys(pairs).length} pairs lack a platform.`);
      return 0;
    }
    problems.push(...compare(rows, allowlist, pairs));
    measured = ' (measured from this compiler and these runtimes)';
  }
  for (const p of problems) console.error(p);
  if (problems.length > 0) {
    console.error(`\nModifier coverage: ${problems.length} problem(s).`);
    return 1;
  }
  const listed = Object.keys(allowlist).filter((k) => !k.startsWith('$')).length;
  console.log(
    `Modifier coverage: every modifier of the spec is drawn on every platform it means something on${measured}, but the ${listed} being drawn now (${ALLOWLIST}).`,
  );
  return 0;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
