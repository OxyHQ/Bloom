#!/usr/bin/env node
/**
 * The language's web weight: what an app's bundle carries for the language.
 * Bundles the BUILT packages (`lib/module` of the language and of Bloom) as
 * Metro's web export does with no tree shaking (every module an import
 * reaches is in the bundle whole), minified, every other package external,
 * and fails when:
 *
 * - the root (`@oxy.so/bloom-language`) reaches a family's module beyond the
 *   ones the renderer draws itself (`CORE`): a family is an entry of its own,
 *   so an app pays for it only by importing it (`scripts/generate-entries.mjs`);
 * - the root exceeds its budget (minified bytes and gzip);
 * - a family's entry does not reach its family's module;
 * - the core (`/core`, the root without its chrome, what bloomc imports a view
 *   from) reaches a chrome family's module or a Bloom family only the chrome
 *   draws, or exceeds its budget: on native, where nothing is tree-shaken, a
 *   view pays for the chrome only by importing its slice (`/command`…);
 * - a chrome slice does not reach its chrome module;
 * - a feature family's registration is dropped from a tree-shaken production
 *   bundle of its bare import (\`import '@oxy.so/bloom-language/motion'\`, what
 *   bloomc writes for a modifier the family draws), or the core reaches it:
 *   an animation or a presentation is never dropped in silence;
 * - the core reaches the strings (`text.js`, its graphemes table), which are
 *   `/text`'s, or `/text` reaches the renderer or any Bloom module: the
 *   standard library's string helpers are `/text`, one table per app;
 * - `/text`'s first chunk carries UAX #29's rules or their break table: on the
 *   web they are a chunk only a browser without `Intl.Segmenter` loads.
 *
 * `--report` also prints what each family's entry adds over the root.
 *
 * Budgets have ~5% headroom over the measurement; raise one only with a reason
 * in the commit.
 *
 *   node scripts/verify-bundle.mjs [--report]   (after `bun run build` at the
 *   repository root and in this package)
 */
import { build } from 'esbuild';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const { mapPool } = createRequire(import.meta.url)('./map-pool.cjs');
const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = join(packageRoot, '../..');
const report = process.argv.includes('--report');
const KiB = 1024;
/** Bundles in flight at once: one per core, no more (esbuild also spreads each over the cores). */
const CONCURRENCY = Math.max(1, availableParallelism());

/** The families the renderer draws itself (a modifier presents them): the root carries these. */
const CORE = new Set(['confirmation-dialog', 'draw', 'overlays', 'product']);
/** The root's budget: minified bytes and gzip of the language and the Bloom it reaches. */
const ROOT_BUDGET = { bytes: 2160 * KiB, gzip: 740 * KiB };
/** The core's budget: the root without its chrome (`/core`). */
const CORE_BUDGET = { bytes: 1450 * KiB, gzip: 490 * KiB };

/** The root's slices (`/core` and each chrome family), from generate-entries.mjs. */
const slices = Object.keys(
  JSON.parse(readFileSync(join(packageRoot, 'spec/entries.generated.json'), 'utf8')).slices ?? {},
);
const families = readdirSync(join(packageRoot, 'src/entries'))
  .filter((file) => file.endsWith('.ts'))
  .map((file) => file.slice(0, -'.ts'.length))
  .filter((entry) => !slices.includes(entry))
  // `/glass-presentation` is a policy helper (`glassPresentationOf`), not a family: no `controls/` module.
  .filter((entry) => entry !== 'glass-presentation')
  .sort();
/** Each chrome slice's module (`src/chrome/<module>.ts`) and the Bloom families only it draws. */
const CHROME = {
  command: { module: 'command', bloom: ['command'] },
  'settings-modal': { module: 'settings', bloom: ['settings-modal'] },
  sidebar: { module: 'sidebar', bloom: ['sidebar'] },
  rail: { module: 'rail', bloom: ['rail'] },
  'bottom-toolbar': { module: 'bottom-toolbar', bloom: ['bottom-toolbar'] },
  layout: { module: 'layout', bloom: [] },
};
const chromeOf = (input) =>
  input.match(
    /packages\/bloom-language\/lib\/module\/chrome\/(command|settings|sidebar|rail|bottom-toolbar|edge-scrim|layout)(-hosts?)?\.js$/,
  )?.[1];

/**
 * The language's own \`sideEffects\` (package.json), applied to its files as an
 * app's bundler reads the package (Metro, Expo's tree shaking): \`bob\` writes
 * \`lib/module/package.json\` (\`{"type":"module"}\`) with none, which esbuild
 * would read instead and so keep every module. A module is side-effect free
 * unless the field lists it.
 */
const declared = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')).sideEffects;
const sideEffectsOf = (path) =>
  declared === true ||
  (Array.isArray(declared) && declared.some((listed) => join(packageRoot, listed) === path));
/**
 * Every bundle re-resolves the same ~1000 modules' imports, and each resolve
 * here is a round trip from esbuild into this plugin and back: ~10 s a bundle,
 * against under 1 s without the plugin. A resolution depends only on what is
 * imported, from where and how, and the built tree does not change while this
 * runs, so each is made once and shared by every bundle, concurrent ones
 * included (what is kept is the promise).
 */
const resolutions = new Map();
const resolveWithSideEffects = async (builder, args) => {
  const resolved = await builder.resolve(args.path, {
    kind: args.kind,
    importer: args.importer,
    resolveDir: args.resolveDir,
    pluginData: { resolving: true },
  });
  if (resolved.errors.length > 0 || resolved.external) return resolved;
  const own = relative(packageRoot, resolved.path);
  if (own.startsWith('..') || !/^(lib|src)\//.test(own)) return resolved;
  return { ...resolved, sideEffects: sideEffectsOf(resolved.path) };
};
const languageSideEffects = {
  name: 'language-side-effects',
  setup(builder) {
    builder.onResolve({ filter: /.*/ }, (args) => {
      if (args.pluginData?.resolving) return undefined;
      const key = JSON.stringify([args.kind, args.resolveDir, args.importer, args.path]);
      let resolution = resolutions.get(key);
      if (resolution === undefined) {
        resolution = resolveWithSideEffects(builder, args);
        resolutions.set(key, resolution);
      }
      return resolution;
    });
  },
};

/** Bare imports other than Bloom's and the language's are the app's: external. */
const externals = {
  name: 'externals',
  setup(builder) {
    builder.onResolve({ filter: /^[^./]/ }, (args) =>
      /^@oxy\.so\/bloom(-language)?(\/|$)/.test(args.path)
        ? undefined
        : { path: args.path, external: true },
    );
  },
};

/** The first chunk of a bundle of `entries` (each `export *`): what a page loads before it draws. */
async function measure(...entries) {
  return bundle({
    treeShaking: false,
    source: entries.map((entry) => `export * from ${JSON.stringify(entry)};\n`).join(''),
  });
}

/** The first chunk of a bundle of `source`, tree-shaken or not, with its inputs' bytes. */
async function bundle({ treeShaking, source }) {
  const dir = mkdtempSync(join(tmpdir(), 'bloom-language-bundle-'));
  try {
    const entryFile = join(dir, 'entry.js');
    writeFileSync(entryFile, source);
    const result = await build({
      entryPoints: [entryFile],
      absWorkingDir: packageRoot,
      nodePaths: [join(packageRoot, 'node_modules'), join(repoRoot, 'node_modules')],
      outdir: join(dir, 'out'),
      bundle: true,
      // A dynamic `import()` is a chunk of its own, as in an app's web export.
      splitting: true,
      treeShaking,
      minify: true,
      format: 'esm',
      platform: 'browser',
      conditions: ['browser', 'import'],
      resolveExtensions: ['.web.js', '.js', '.json'],
      loader: {
        '.js': 'jsx',
        '.woff2': 'empty',
        '.png': 'empty',
        '.svg': 'empty',
        '.ttf': 'empty',
      },
      define: {
        __DEV__: 'false',
        'process.env.NODE_ENV': '"production"',
        'process.env.EXPO_OS': '"web"',
      },
      plugins: [externals, languageSideEffects],
      metafile: true,
      write: false,
      logLevel: 'error',
    });
    const outputs = result.metafile.outputs;
    const contents = new Map(result.outputFiles.map((file) => [file.path, file.contents]));
    const first = Object.keys(outputs).find((file) =>
      outputs[file].entryPoint?.endsWith('/entry.js'),
    );
    const initial = new Set([first]);
    const queue = [first];
    while (queue.length)
      for (const link of outputs[queue.pop()].imports)
        if (link.kind === 'import-statement' && !link.external && !initial.has(link.path)) {
          initial.add(link.path);
          queue.push(link.path);
        }
    let bytes = 0;
    let gzip = 0;
    const inputs = [];
    /** Each input's bytes in the output: a tree-shaken input that is kept writes some. */
    const written = {};
    for (const file of initial) {
      const code = contents.get(join(packageRoot, file));
      bytes += code.length;
      gzip += gzipSync(code).length;
      for (const [input, { bytesInOutput }] of Object.entries(outputs[file].inputs)) {
        const path = relative(repoRoot, join(packageRoot, input));
        inputs.push(path);
        written[path] = (written[path] ?? 0) + bytesInOutput;
      }
    }
    return { bytes, gzip, inputs, written };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const familyOf = (input) =>
  input.match(/packages\/bloom-language\/lib\/module\/controls\/([\w-]+)\.js$/)?.[1];
const bloomOf = (input) =>
  input.startsWith('packages/') ? undefined : input.match(/^lib\/module\/([\w-]+)\//)?.[1];
const kib = (bytes) => `${(bytes / KiB).toFixed(0)} KiB`;

const problems = [];
const root = await measure('@oxy.so/bloom-language');
const rootInputs = new Set(root.inputs);
const rootFamilies = new Set(root.inputs.map(familyOf).filter(Boolean));
console.log(`root: ${kib(root.bytes)} (gzip ${kib(root.gzip)}), ${root.inputs.length} modules`);
for (const family of rootFamilies)
  if (!CORE.has(family))
    problems.push(
      `the root reaches controls/${family}: a family is drawn only once its entry is imported`,
    );
for (const key of ['bytes', 'gzip'])
  if (root[key] > ROOT_BUDGET[key])
    problems.push(`the root's ${key} ${kib(root[key])} exceed the budget ${kib(ROOT_BUDGET[key])}`);

// The root's bundle above has made (and shared) every resolution the families have in common; each
// family's entry is then a bundle of its own, run a few at a time, and read below in family order.
const entries = await mapPool(families, CONCURRENCY, (family) =>
  measure('@oxy.so/bloom-language', `@oxy.so/bloom-language/${family}`),
);
for (const [index, family] of families.entries()) {
  const entry = entries[index];
  const added = entry.inputs.filter((input) => !rootInputs.has(input));
  const reached = new Set(added.map(familyOf).filter(Boolean));
  reached.delete(family);
  const bloom = [...new Set(added.map(bloomOf).filter(Boolean))].sort();
  if (report)
    console.log(
      `${family}: +${kib(entry.bytes - root.bytes)} (gzip +${kib(entry.gzip - root.gzip)})` +
        `${reached.size ? `, families ${[...reached].join(' ')}` : ''}, Bloom ${bloom.join(' ')}`,
    );
  if (!entry.inputs.some((input) => familyOf(input) === family))
    problems.push(`${family}: its entry does not reach controls/${family}`);
}

const core = await measure('@oxy.so/bloom-language/core');
const coreInputs = new Set(core.inputs);
console.log(`core: ${kib(core.bytes)} (gzip ${kib(core.gzip)}), ${core.inputs.length} modules`);
for (const module of new Set(core.inputs.map(chromeOf).filter(Boolean)))
  problems.push(
    `the core reaches chrome/${module}: the chrome is drawn only once its slice is imported`,
  );
const chromeBloom = Object.values(CHROME).flatMap(({ bloom }) => bloom);
for (const family of new Set(core.inputs.map(bloomOf).filter(Boolean)))
  if (chromeBloom.includes(family))
    problems.push(`the core reaches Bloom's ${family}, which only the chrome draws`);
for (const key of ['bytes', 'gzip'])
  if (core[key] > CORE_BUDGET[key])
    problems.push(`the core's ${key} ${kib(core[key])} exceed the budget ${kib(CORE_BUDGET[key])}`);
/**
 * Each feature family's bare import, as bloomc writes it, and the module that
 * registers what the family draws: a production bundle, tree-shaken, keeps it
 * (package.json's \`sideEffects\` declares it), and the core alone never has it.
 */
const FEATURES = {
  motion: 'packages/bloom-language/lib/module/motion/feature.js',
  overlays: 'packages/bloom-language/lib/module/controls/overlays.js',
  'confirmation-dialog': 'packages/bloom-language/lib/module/platform/confirmation-feature.js',
};
const shakenCore = await bundle({
  treeShaking: true,
  source: "export { toElement } from '@oxy.so/bloom-language/core';\n",
});
for (const [family, module] of Object.entries(FEATURES)) {
  const shaken = await bundle({
    treeShaking: true,
    source: `import '@oxy.so/bloom-language/${family}';\nexport { toElement } from '@oxy.so/bloom-language/core';\n`,
  });
  const name = module.split('lib/module/')[1];
  if (!(shaken.written[module] > 0))
    problems.push(
      `a tree-shaken bundle of import '@oxy.so/bloom-language/${family}' drops ${name}: its registration must survive (package.json sideEffects)`,
    );
  if (shakenCore.written[module] > 0 || core.inputs.includes(module))
    problems.push(`the core reaches ${name}, which is /${family}'s`);
  if (report)
    console.log(
      `${family}: registration kept, tree-shaken (+${kib(shaken.bytes - shakenCore.bytes)} over the shaken core)`,
    );
}

// The strings: text.js, its rules' seam (grapheme-rules.js; .web.js on the web) and UAX #29's
// rules with their break table (uax29.js, graphemes.generated.js).
const STRINGS =
  /packages\/bloom-language\/lib\/module\/(text|grapheme-rules(\.web)?|uax29|generated\/graphemes\.generated)\.js$/;
// On the web the rules and their table are a chunk of their own, which only a browser without
// `Intl.Segmenter` loads: /text's first chunk carries neither.
const BREAK_TABLE =
  /packages\/bloom-language\/lib\/module\/(uax29|generated\/graphemes\.generated)\.js$/;
for (const input of core.inputs.filter((input) => STRINGS.test(input)))
  problems.push(`the core reaches ${input.split('lib/module/')[1]}: the strings are /text's`);
if (slices.includes('text')) {
  const text = await measure('@oxy.so/bloom-language/text');
  console.log(`text: ${kib(text.bytes)} (gzip ${kib(text.gzip)}), ${text.inputs.length} modules`);
  for (const input of text.inputs) {
    if (!STRINGS.test(input) && !/(entries\/text|\/entry)\.js$/.test(input))
      problems.push(
        `/text reaches ${relative(repoRoot, join(repoRoot, input))}: it loads only the strings`,
      );
    if (BREAK_TABLE.test(input))
      problems.push(
        `/text's first chunk carries ${input.split('lib/module/')[1]}: on the web UAX #29's rules are a chunk only a browser without Intl.Segmenter loads`,
      );
  }
}
for (const slice of slices) {
  if (slice === 'core' || slice === 'text' || slice === 'motion') continue;
  const chrome = CHROME[slice];
  if (chrome === undefined) {
    problems.push(`${slice}: a slice of the root with no CHROME row here`);
    continue;
  }
  const entry = await measure('@oxy.so/bloom-language/core', `@oxy.so/bloom-language/${slice}`);
  if (report)
    console.log(
      `${slice}: +${kib(entry.bytes - core.bytes)} over the core (gzip +${kib(entry.gzip - core.gzip)})`,
    );
  if (!entry.inputs.some((input) => !coreInputs.has(input) && chromeOf(input) === chrome.module))
    problems.push(`${slice}: its slice does not reach chrome/${chrome.module}`);
}

if (problems.length) {
  console.error(problems.map((problem) => `- ${problem}`).join('\n'));
  process.exit(1);
}
console.log(
  `${families.length} family entries, each drawn only once imported; the core draws no chrome`,
);
