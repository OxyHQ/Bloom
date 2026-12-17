#!/usr/bin/env node

/**
 * Fails when a committed `*.generated.*` file differs from what its generator writes from the
 * sources beside it, so a source change cannot be pushed without its regenerated output (the DOM's
 * embedded stylesheet once lacked the forms, table and Fill rules, and the bottom sheet's keyboard
 * padding, for a day while their CSS was on the branch).
 *
 * Each generator runs with its own `--check`, which writes nothing. With file arguments (the
 * pre-push hook passes the files a push changes) only the generators whose inputs or outputs those
 * files touch run; with `--all` (CI) every one does.
 *
 * A `*.generated.*` file is edited only by its generator: one a change touches must be an output of a
 * generator here (whose `--check` then holds it) or of one a test holds (`CHECKED_ELSEWHERE`). A file
 * no generator writes cannot be edited at all: give it a generator, or make it a source file. Why:
 * the paint engine (`paint-engine.generated.js`) was a bundle edited by hand for months after its
 * sources were deleted (77cb83628), until nobody could rebuild it. `--edited <base>` (CI) checks the
 * files changed since `base`; file arguments (the pre-push hook) check those.
 *
 * Usage: node scripts/check-generated.mjs --all | --edited <base> | <changed file>...
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The generators with a `--check`, where each runs, the paths that make it relevant and the files it writes. */
export const GENERATORS = [
  {
    name: 'DOM stylesheet (runtime/web generate:dom)',
    cwd: 'runtime/web',
    command: ['bun', ['scripts/dom/generate.ts', '--check']],
    touches:
      /^(runtime\/(web\/(src\/.*\.(css|ts)$|scripts\/dom\/)|theme-engine\/)|compiler\/spec\/|runtime\/android\/.*(GlassTokens|Scale)\.generated\.kt$|runtime\/ios\/.*(GlassTokens|Scale)\.generated\.swift$)/,
    outputs:
      /^(runtime\/web\/src\/(styles|structure|tokens|color-preset-names)\.generated\.ts|runtime\/android\/so\/oxy\/bloom\/glassmenu\/render\/GlassTokens\.generated\.kt|runtime\/ios\/Sources\/BloomUI\/Generated\/GlassTokens\.generated\.swift|runtime\/android\/so\/oxy\/bloom\/ui\/Scale\.generated\.kt|runtime\/ios\/Sources\/BloomUI\/Generated\/Scale\.generated\.swift|compiler\/crates\/lang\/src\/preset_pages\.generated\.rs)$/,
  },
  {
    name: 'Paint engine for Android and iOS (runtime/web paint-engine/native)',
    cwd: 'runtime/web',
    command: ['bun', ['scripts/paint-engine/native.ts', '--check']],
    touches:
      /^(runtime\/web\/(src\/paint-engine\/|scripts\/paint-engine\/)|runtime\/theme-engine\/test\/goldens\/|runtime\/android\/so\/oxy\/bloom\/ui\/BloomTheme\.generated\.kt$|runtime\/ios\/Sources\/BloomTheme\/Generated\/|runtime\/theme-engine\/Sources\/ColorEngine\/PresetLabels\.generated\.bloom$)/,
    outputs:
      /^(runtime\/android\/so\/oxy\/bloom\/ui\/BloomTheme\.generated\.kt|runtime\/ios\/Sources\/BloomTheme\/Generated\/(BloomThemeTokens|Presets|Tokens|Constants|EngineTables)\.generated\.swift|runtime\/theme-engine\/Sources\/ColorEngine\/PresetLabels\.generated\.bloom)$/,
  },
  {
    name: 'Compiler spec tables (compiler generate-spec)',
    cwd: 'compiler',
    command: ['node', ['scripts/generate-spec.mjs', '--check']],
    touches:
      /^compiler\/(spec\/|scripts\/(generate-spec|token-sets)\.mjs$|crates\/compiler\/src\/.*\.generated\.rs$)/,
    outputs: /^compiler\/crates\/compiler\/src\/spec\.generated\.rs$/,
  },
  {
    name: 'Token parameters the compiler probes (compiler generate-token-params)',
    cwd: 'compiler',
    command: ['node', ['scripts/generate-token-params.mjs', '--check']],
    touches: /^compiler\/(spec\/|scripts\/(generate-token-params|token-sets)\.mjs$)/,
    outputs: /^compiler\/crates\/compiler\/src\/token_params\.generated\.rs$/,
  },
  {
    name: 'Modifier signatures in the docs (compiler generate-modifier-signatures)',
    cwd: 'compiler',
    command: ['node', ['scripts/generate-modifier-signatures.mjs', '--check']],
    touches:
      /^(compiler\/(spec\/|scripts\/(generate-modifier-signatures|token-sets)\.mjs$)|docs\/bloom-language-modifiers\.mdx$)/,
  },
  {
    name: 'Swift token names (compiler generate-swift-tokens)',
    cwd: 'compiler',
    command: ['node', ['scripts/generate-swift-tokens.mjs', '--check']],
    touches:
      /^compiler\/(spec\/|scripts\/(generate-swift-tokens|token-sets)\.mjs$)|swift_tokens\.generated\.rs$/,
    outputs:
      /^(compiler\/crates\/lang\/src\/swift_tokens\.generated\.rs|compiler\/crates\/native\/src\/swift\/nodes\.generated\.rs|runtime\/ios\/Sources\/BloomUI\/Generated\/Tokens\.generated\.swift)$/,
  },
  {
    name: 'Agent avatar catalog (runtime/web avatars/catalog)',
    cwd: 'runtime/web',
    command: ['bun', ['scripts/avatars/catalog.ts', '--check']],
    touches: /^runtime\/(web\/(scripts\/avatars\/|src\/agent-avatar)|assets\/avatar)/,
    outputs: /^runtime\/web\/src\/agent-avatar-catalog\//,
  },
  {
    name: 'Shape tables (runtime/web shapes/bake)',
    cwd: 'runtime/web',
    command: ['bun', ['scripts/shapes/bake.ts', '--check']],
    touches: /^runtime\/web\/scripts\/shapes\/|ShapeTables\.generated\./,
    outputs: /\/ShapeTables\.generated\.(kt|swift)$/,
  },
  {
    name: 'Plot parity values (runtime/web plot-parity)',
    cwd: 'runtime/web',
    command: ['bun', ['scripts/plot-parity.ts', '--check']],
    touches:
      /^runtime\/(web\/(src\/(plot-motion|chart-plot)\.ts|scripts\/plot-parity\.ts)|plot-parity\.generated\.json)$/,
    outputs: /^runtime\/plot-parity\.generated\.json$/,
  },
  {
    name: 'Glyph set (runtime/icons/generate.py)',
    cwd: '.',
    command: ['python3', ['runtime/icons/generate.py', '--check']],
    touches: /^runtime\/icons\//,
    outputs:
      /^(runtime\/web\/src\/glyphs\.ts|compiler\/crates\/lang\/src\/icons\.generated\.rs|runtime\/android\/so\/oxy\/bloom\/ui\/Icons\.kt|runtime\/ios\/Sources\/BloomUI\/Generated\/Glyphs\.generated\.swift|docs\/icons\.mdx)$/,
  },
  {
    name: 'TextMate grammar (tools/tmlanguage generate)',
    cwd: 'tools/tmlanguage',
    command: ['node', ['scripts/generate.mjs', '--check']],
    touches: /^(tools\/tmlanguage\/|compiler\/spec\/)/,
  },
  {
    name: 'Calling codes for PhoneNumber (runtime/web phone/calling-codes)',
    cwd: 'runtime/web',
    command: ['bun', ['scripts/phone/calling-codes.ts', '--check']],
    touches:
      /^(runtime\/web\/(src\/country-data\.ts|scripts\/phone\/)|ui\/Sources\/PhoneNumber\/CallingCodes\.generated\.bloom$)/,
    outputs: /^ui\/Sources\/PhoneNumber\/CallingCodes\.generated\.bloom$/,
  },
];

/**
 * Generated files whose generator a test runs and holds (its `--check`, or the test compares what it writes): an edit is
 * theirs to make, and the named test fails a hand edit.
 */
export const CHECKED_ELSEWHERE = [
  {
    name: "HTML.bloom's sanitizer in the Swift runtime (compiler/crates/native/tests/swift_std_html.rs, BLESS=1 writes it)",
    outputs: /^runtime\/ios\/Sources\/Bloom\/HTML\.generated\.swift$/,
  },
  {
    name: 'Grapheme break table (runtime/web generate:graphemes --check, under the Node whose Unicode data it names)',
    outputs: /^runtime\/web\/text\/generated\/graphemes\.generated\.ts$/,
  },
  {
    name: 'Emoji table (runtime/web generate:emoji --check, which the emoji-only test runs under the Node whose Unicode data it names)',
    outputs:
      /^runtime\/(web\/text\/generated\/emoji\.generated\.ts|android\/so\/oxy\/bloom\/std\/EmojiTable\.generated\.kt|ios\/Sources\/Bloom\/EmojiTable\.generated\.swift)$/,
  },
  {
    name: 'Baked agent avatars (runtime/web avatars/bake.ts; cargo test agent_avatars_fresh)',
    outputs:
      /^runtime\/(web\/src\/(agent-avatars\/|agent-avatar-account-colors\.generated\.ts$)|android\/so\/oxy\/bloom\/ui\/AgentAvatarPresets\.generated\.kt$)/,
  },
  {
    name: 'File routes fixture (BLOOM_BLESS=1 cargo test -p bloom_lang --test lang file_routes::)',
    outputs: /^compiler\/crates\/lang\/tests\/fixtures\/.*\/Routes\.generated\.bloom$/,
  },
  {
    name: 'Android colour engine (runtime/theme-engine/scripts/emit-runtime.sh; cargo test theme_engine)',
    outputs: /^runtime\/android\/bloom\/bloomthemeengine\//,
  },
  {
    name: 'Portable composer (compiler/scripts/generate-portable-composer.mjs --check, with bloomc and bloom-native)',
    outputs:
      /^runtime\/(web\/src\/(composer-bar|portable-composer|power-selector)\.generated\.ts|android\/so\/oxy\/bloom\/ui\/(ComposerBar|PortableComposer|PowerSelector)\.generated\.kt|ios\/Sources\/BloomUI\/Nodes\/(ComposerBar|PortableComposer|PowerSelector)\.generated\.swift)$/,
  },
];

const GENERATED = /(^|\/)[^/]*\.generated\.[^/]+$/;

/** The generators a set of changed files makes relevant: those whose inputs or outputs they touch. */
export function relevantGenerators(files, generators = GENERATORS) {
  return generators.filter((g) => files.some((f) => g.touches.test(f) || g.outputs?.test(f)));
}

/** The `*.generated.*` files among `files` that no generator writes: edited by hand. */
export function editedByHand(files, generators = GENERATORS, elsewhere = CHECKED_ELSEWHERE) {
  return files.filter(
    (f) =>
      GENERATED.test(f) &&
      !generators.some((g) => g.outputs?.test(f)) &&
      !elsewhere.some((c) => c.outputs.test(f)),
  );
}

/** The files changed since `base` that are still there (a deleted generated file is not an edit). */
function changedSince(root, base) {
  const diff = spawnSync('git', ['diff', '--name-only', '--diff-filter=d', base, 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (diff.status !== 0) throw new Error(`git diff ${base}: ${diff.stderr}`);
  return diff.stdout.split('\n').filter(Boolean);
}

function main(argv) {
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  const editedAt = argv.indexOf('--edited');
  let files;
  if (editedAt >= 0) {
    const base = argv[editedAt + 1];
    if (!base) {
      console.error('--edited takes the commit the changes are measured from');
      return 2;
    }
    files = changedSince(root, base);
  } else if (!argv.includes('--all')) {
    files = argv.filter((f) => existsSync(resolve(root, f)));
  }
  let failed = 0;
  const byHand = files ? editedByHand(files) : [];
  for (const f of byHand) {
    failed++;
    console.error(
      `  FAIL ${f} is a generated file no generator writes: give it a generator (here, or one a test holds), or make it a source file.`,
    );
  }
  // `--edited` (CI) holds the hand edits only; `--all` runs every generator in the same job.
  const chosen = editedAt >= 0 ? [] : files ? relevantGenerators(files) : GENERATORS;
  for (const g of chosen) {
    const [cmd, args] = g.command;
    const run = spawnSync(cmd, args, { cwd: resolve(root, g.cwd), encoding: 'utf8' });
    if (run.status === 0) {
      console.log(`  ok   ${g.name}`);
    } else {
      failed++;
      console.error(`  FAIL ${g.name}\n${run.error?.message ?? ''}${run.stdout}${run.stderr}`);
    }
  }
  if (failed) {
    console.error(
      'A generated file differs from what its sources generate, or was edited by hand: run its generator (without --check) and commit the output with the source.',
    );
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
