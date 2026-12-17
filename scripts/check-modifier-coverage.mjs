#!/usr/bin/env node

/**
 * Fails when a modifier of the spec (`compiler/spec/language.json`) is not drawn on a platform: each one a node takes is part of
 * the language on the web, Android and iOS. Before this check an app found the gap at port time, or never: `Chip(…).hue(…)` was
 * declared, checked and compiled everywhere, and drawn nowhere (the DOM's handler was `() => {}`, Compose's `Chip` took no hue,
 * SwiftUI's had no method).
 *
 * What each platform draws is measured by `scripts/probe-modifier-coverage.mjs` (a call of every modifier on every constructor,
 * compiled for the three platforms and run on the DOM) into `scripts/modifier-coverage.generated.json`; its `--check` runs where the
 * compiler is built (CI's apps job). This check holds that file to the spec and to `scripts/modifier-coverage-allowlist.json`:
 *
 * - every modifier of the spec on each of its constructors (`Chip.hue`, `*.padding` for a universal one) is in the file, and
 *   nothing else: a spec change without its measure fails here;
 * - a platform that does not draw a pair fails, unless the spec says the modifier means nothing there (`modifierPlatforms`: the
 *   document's head is the web's) or the allowlist names the pair with that platform and who is drawing it now (`owner`);
 * - an allowlist entry that is stale fails too (the pair drawn there now, or gone from the spec): the list only shrinks. A
 *   modifier no platform draws and no app uses leaves the spec instead.
 *
 * A platform that does not draw the node at all is node coverage's (`scripts/check-node-coverage.mjs`), not a gap here.
 *
 * Usage: node scripts/check-modifier-coverage.mjs           # the check (CI: `bun run validate:repo`)
 *        node scripts/check-modifier-coverage.mjs --report  # each pair a platform does not draw, and why
 */

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OUTPUT, PLATFORMS, probeCases } from './probe-modifier-coverage.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const read = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));
export const ALLOWLIST = 'scripts/modifier-coverage-allowlist.json';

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

/** The measure held to the spec: the pairs it lacks and the ones the spec no longer has. */
export function stale(spec, pairs) {
  const want = new Set(
    probeCases(spec)
      .filter((c) => c.modifier)
      .map((c) => c.id),
  );
  const have = new Set(Object.keys(pairs));
  const problems = [];
  const lacking = [...want].filter((id) => !have.has(id));
  const extra = [...have].filter((id) => !want.has(id));
  if (lacking.length || extra.length) {
    problems.push(
      `${OUTPUT} is not the spec's: ${[
        lacking.length
          ? `${lacking.length} pair(s) not measured (${lacking.slice(0, 5).join(', ')})`
          : '',
        extra.length
          ? `${extra.length} the spec no longer has (${extra.slice(0, 5).join(', ')})`
          : '',
      ]
        .filter(Boolean)
        .join(
          '; ',
        )}. Run node scripts/probe-modifier-coverage.mjs (with the compiler built) and commit it.`,
    );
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

/** The allowlist held to the gaps: what is not drawn and not listed, and what is listed and stale. */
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
    if (id.startsWith('$')) continue;
    if (!(id in pairs)) {
      problems.push(
        `allowlist: \`${id}\` is no longer a modifier of its node in the spec: remove its entry.`,
      );
      continue;
    }
    if (typeof entry.owner !== 'string' || entry.owner.trim() === '') {
      problems.push(
        `allowlist: \`${id}\` names no owner: who is drawing it now (an agent, a person, a pull request).`,
      );
    }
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
  const spec = read('compiler/spec/language.json');
  const { pairs } = read(OUTPUT);
  const rows = gaps(spec, pairs);
  if (args.includes('--report')) {
    for (const r of rows)
      console.log(
        `${r.id.padEnd(40)} ${r.missing.join(' ').padEnd(18)} ${r.missing.map((p) => r.why[p]).join(' | ')}`,
      );
    console.log(`\n${rows.length} of ${Object.keys(pairs).length} pairs lack a platform.`);
    return 0;
  }
  const allowlist = read(ALLOWLIST);
  const problems = [...stale(spec, pairs), ...compare(rows, allowlist, pairs)];
  for (const p of problems) console.error(p);
  if (problems.length > 0) {
    console.error(`\nModifier coverage: ${problems.length} problem(s).`);
    return 1;
  }
  const listed = Object.keys(allowlist).filter((k) => !k.startsWith('$')).length;
  console.log(
    `Modifier coverage: every modifier of the spec is drawn on every platform it means something on, but the ${listed} being drawn now (${ALLOWLIST}).`,
  );
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
