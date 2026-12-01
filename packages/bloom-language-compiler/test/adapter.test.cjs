// node --test test/adapter.test.cjs: the JS adapters around the native compiler.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { TraceMap, originalPositionFor } = require('@jridgewell/trace-mapping');
const { vlqMapFromTuples } = require('metro-source-map');

const { compileModule } = require('../js/compile');
const { remapMetroMap } = require('../js/remap');
const { createTransformer } = require('../js/jest');
const { withBloomLanguage } = require('../js/metro');

const ROW = `import { HStack, Text } from '@oxy.so/bloom-language';

export function Row(post) {
  return HStack(Text(post.author.name), Text('Pinned').font('caption-1')).padding('md');
}
`;

test('modules without the language skip the compiler', () => {
  assert.equal(compileModule("import { View } from 'react-native';", 'a.ts'), null);
});

test('a wrong token throws the rendered diagnostic with its position', () => {
  assert.throws(
    () => compileModule(ROW.replace("padding('md')", "padding('mdd')"), 'row.tsx'),
    (error) => {
      assert.equal(error.lineNumber, 4);
      assert.equal(error.column, 82);
      assert.match(error.message, /Unknown padding token 'mdd' for \.padding\(\)/);
      assert.match(error.message, /did you mean 'md'\?/);
      // Metro and Jest print the message: the section that explains the modifier is in it.
      assert.match(
        error.message,
        /\n {2}= docs: https:\/\/github\.com\/OxyHQ\/Bloom\/blob\/main\/docs\/bloom-language-modifiers\.mdx#padding$/m,
      );
      assert.deepEqual(error.docs, [
        'https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-language-modifiers.mdx#padding',
        'https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-language-tokens.mdx#padding',
      ]);
      return true;
    },
  );
});

test('the compiler map sends a runtime value and a hoisted chain back to their source', () => {
  const compiled = compileModule(ROW, 'row.tsx');
  assert.equal(compiled.hoisted, 1);
  const lines = compiled.code.split('\n');
  const trace = new TraceMap(compiled.map);
  const at = (text) => {
    const line = lines.findIndex((l) => l.includes(text)) + 1;
    const position = originalPositionFor(trace, { line, column: lines[line - 1].indexOf(text) });
    return [position.line, position.column];
  };
  assert.deepEqual(at('post.author.name'), [4, 21]);
  assert.deepEqual(at('Text("Pinned")'), [4, 40]);
});

test('Metro maps are remapped in the form they came in', () => {
  const compiled = compileModule(ROW, 'row.tsx');
  const lines = compiled.code.split('\n');
  const hoistLine = lines.findIndex((text) => text.includes('_bloomStatic0 =')) + 1;
  const tuples = [[1, 0, hoistLine, 0]];
  const [[, , line]] = remapMetroMap(tuples, compiled.map);
  assert.equal(line, 4);
  const vlq = remapMetroMap(vlqMapFromTuples(tuples), compiled.map);
  assert.equal(typeof vlq.mappings, 'string');
});

test('the Jest transformer hands the compiled module to the transformer it wraps', () => {
  const upstream = require.resolve('./support/echo-transformer.cjs');
  const transformer = createTransformer({ upstream: [upstream, { tag: 'x' }] });
  const result = transformer.process(ROW, 'row.tsx', {});
  assert.match(result.code, /const _bloomStatic0 = Text\("Pinned"\)/);
  assert.equal(result.options.tag, 'x');
  const other = transformer.getCacheKey(ROW, 'row.tsx', {});
  assert.equal(typeof other, 'string');
});

test('a warning is said and the module still compiles', () => {
  const source = `import { ScrollView, Text, VStack } from '@oxy.so/bloom-language';

export function Feed() {
  return ScrollView(VStack(Text('Pinned')).glass());
}
`;
  const said = [];
  const warn = console.warn;
  console.warn = (message) => said.push(message);
  try {
    const output = compileModule(source, 'feed.tsx');
    assert.ok(output === null || typeof output.code === 'string');
  } finally {
    console.warn = warn;
  }
  assert.equal(said.length, 1);
  assert.match(said[0], /^warning\[bloom\]: glass in scrolling content/);
  assert.match(said[0], /= docs: https:\/\/\S+\/bloom-language-tour\.mdx#liquid-glass-rules$/m);
});

test('withBloomLanguage lets Metro resolve .bloom modules, once', () => {
  const config = withBloomLanguage({ resolver: { sourceExts: ['ts', 'tsx', 'js'] } });
  assert.deepEqual(config.resolver.sourceExts, ['ts', 'tsx', 'js', 'bloom']);
  assert.deepEqual(withBloomLanguage(config).resolver.sourceExts, ['ts', 'tsx', 'js', 'bloom']);
  assert.match(config.transformerPath, /metro-transformer\.js$/);
});

const COUNTER = `pub view Counter() {
  @state count = 0

  body {
    Button(Text("\${count}")).onPress { count += 1 }
  }
}
`;

test('a .bloom module reaches the upstream transformer as TypeScript, with its map inline', () => {
  const upstream = require.resolve('./support/echo-transformer.cjs');
  const transformer = createTransformer({ upstream: [upstream, {}] });
  const result = transformer.process(COUNTER, '/app/Counter.bloom', {});
  assert.equal(result.filename, '/app/Counter.bloom.ts');
  assert.match(result.code, /useState/);
  const inline = /\/\/# sourceMappingURL=data:application\/json;charset=utf-8;base64,(\S+)\n$/.exec(
    result.code,
  );
  assert.ok(inline, 'an inline source map');
  const map = JSON.parse(Buffer.from(inline[1], 'base64').toString('utf8'));
  assert.deepEqual(map.sources, ['/app/Counter.bloom']);
});

test('a .bloom error is a thrown, rendered diagnostic at its position', () => {
  const transformer = createTransformer({
    upstream: [require.resolve('./support/echo-transformer.cjs'), {}],
  });
  assert.throws(
    () =>
      transformer.process(
        COUNTER.replace('@state count = 0', '@state count = '),
        '/app/Bad.bloom',
        {},
      ),
    (error) => {
      assert.match(error.message, /^error\[B01\d\d\]/m);
      assert.match(error.message, /--> \/app\/Bad\.bloom:4:3\n/);
      assert.equal(error.filename, '/app/Bad.bloom');
      assert.equal(error.lineNumber, 4);
      assert.equal(error.column, 2);
      return true;
    },
  );
});

test('the Metro worker hands a .bloom module on as TypeScript and maps it back to the .bloom', async () => {
  const { transform } = require('../js/metro-transformer');
  const config = {
    bloomLanguage: { upstreamTransformerPath: require.resolve('./support/echo-worker.cjs') },
  };
  const result = await transform(config, '/app', '/app/Counter.bloom', Buffer.from(COUNTER), {});
  assert.equal(result.filename, '/app/Counter.bloom.ts');
  const [output] = result.output;
  assert.match(output.data.code, /useState/);
  // Every mapped segment now points into the .bloom file (7 lines).
  const lines = output.data.map
    .filter((segment) => segment.length >= 4)
    .map((segment) => segment[2]);
  assert.ok(lines.length > 0);
  assert.ok(
    lines.every((line) => line >= 1 && line <= 7),
    `lines ${lines}`,
  );
  assert.equal(output.data.functionMap, null);
});

test('the addon compiles .bloom: a tiny view has code, a bad token a diagnostic', () => {
  const { compileBloom, checkBloom } = require('../js/native');
  const view = 'view A {\n  body { Text("a") }\n}\n';
  const output = compileBloom(view, 'min.bloom', {});
  assert.deepEqual(output.diagnostics, []);
  assert.match(output.code, /inlineView\(function A\(/);
  assert.ok(JSON.parse(output.map).mappings.length > 0);
  const bad = compileBloom(
    view.replace('Text("a")', 'Text("a").padding("medium")'),
    'min.bloom',
    {},
  );
  assert.equal(bad.code, '');
  assert.deepEqual(
    bad.diagnostics.map((d) => d.code),
    ['B0502'],
  );
  assert.ok(checkBloom(view, 'min.bloom', {}).types.length > 0);
});

const PROJECT = path.join(__dirname, 'bloom/project');
/** What the adapters said, but the B0950 warnings of the 0.x forms the fixture is written in. */
const withoutRetired = (said) => said.filter((m) => !String(m).includes('[B0950]'));
const HELLO = path.join(PROJECT, 'src/screens/hello.bloom');

test("a .bloom module's TS imports resolve from Jest's rootDir, through the tsconfig's paths", () => {
  const transformer = createTransformer({
    upstream: [require.resolve('./support/echo-transformer.cjs'), {}],
  });
  const said = [];
  const warn = console.warn;
  console.warn = (message) => said.push(message);
  try {
    transformer.process(fs.readFileSync(HELLO, 'utf8'), HELLO, { config: { rootDir: PROJECT } });
    assert.deepEqual(withoutRetired(said), []);
    // Without the root, `@/greeting` is not found: the case the root fixes.
    transformer.process(fs.readFileSync(HELLO, 'utf8'), HELLO, {});
    assert.match(
      said.join('\n'),
      /warning\[B0602\]: cannot find TS declarations for "@\/greeting"/,
    );
  } finally {
    console.warn = warn;
  }
});

test('Metro compiles a .bloom module by its absolute path, from the project root', async () => {
  const { transform } = require('../js/metro-transformer');
  const config = {
    bloomLanguage: { upstreamTransformerPath: require.resolve('./support/echo-worker.cjs') },
  };
  const said = [];
  const warn = console.warn;
  console.warn = (message) => said.push(message);
  try {
    const relative = path.relative(PROJECT, HELLO);
    const result = await transform(config, PROJECT, relative, fs.readFileSync(HELLO), {});
    assert.equal(result.filename, `${relative}.ts`);
    assert.deepEqual(withoutRetired(said), []);
  } finally {
    console.warn = warn;
  }
});

test('bloom-lang-dts writes Name.d.bloom.ts beside each .bloom file, once', () => {
  const { main } = require('../js/dts');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'bloom-dts-'));
  fs.writeFileSync(path.join(dir, 'Counter.bloom'), COUNTER);
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal(main([dir]), 0);
    const dts = fs.readFileSync(path.join(dir, 'Counter.d.bloom.ts'), 'utf8');
    assert.match(dts, /export declare const Counter/);
    const before = fs.statSync(path.join(dir, 'Counter.d.bloom.ts')).mtimeMs;
    assert.equal(main([path.join(dir, 'Counter.bloom')]), 0);
    assert.equal(fs.statSync(path.join(dir, 'Counter.d.bloom.ts')).mtimeMs, before);
    fs.writeFileSync(path.join(dir, 'Bad.bloom'), 'pub view Bad( {\n');
    assert.equal(main([dir]), 1);
  } finally {
    console.error = error;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Mention's AccountInfoScreen and FeedHeader (compiler 1.16.0): a view that tests `#if os(web)` in
// its body failed bloom-lang-dts with B0112, since the run names no platform.
const PLATFORM_VIEW = `public struct Greeting: View {
  let name: String

  var body: some View {
    #if os(web)
    Text("Hello, \\(name), on the web")
    #else
    Text("Hello, \\(name)")
    #endif
  }
}
`;

const PLATFORM_EXPORTS = `#if os(web)
public let limit: Int = 10
#else
public let limit: String = "ten"
#endif
`;

test('bloom-lang-dts writes the declarations of a view that tests #if os(…), the same on every platform', () => {
  const { main } = require('../js/dts');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'bloom-dts-os-'));
  fs.writeFileSync(path.join(dir, 'Greeting.bloom'), PLATFORM_VIEW);
  const error = console.error;
  const said = [];
  console.error = (line) => said.push(String(line));
  try {
    assert.equal(main([dir]), 0, said.join('\n'));
    const dts = fs.readFileSync(path.join(dir, 'Greeting.d.bloom.ts'), 'utf8');
    assert.match(dts, /export declare const Greeting/);
    assert.doesNotMatch(said.join('\n'), /B0112/);
    // Exports that differ by platform have no one declaration file: it says so, and fails.
    fs.writeFileSync(path.join(dir, 'Limit.bloom'), PLATFORM_EXPORTS);
    said.length = 0;
    assert.equal(main([path.join(dir, 'Limit.bloom')]), 1);
    assert.match(said.join('\n'), /declarations differ between os\(web\) and os\(android\)/);
    assert.equal(fs.existsSync(path.join(dir, 'Limit.d.bloom.ts')), false);
  } finally {
    console.error = error;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('under babel-jest, import(x) is a promise of require(x) where Jest cannot run import()', () => {
  const babel = {
    babelrc: false,
    configFile: false,
    presets: [require.resolve('@babel/preset-typescript')],
  };
  const transformer = createTransformer({ upstream: [require.resolve('babel-jest'), babel] });
  const source = 'export const load = (): Promise<unknown> => import("./Screen");\n';
  const file = path.join(__dirname, 'lazy.ts');
  const run = (supportsDynamicImport) =>
    transformer.process(source, file, {
      config: { cwd: __dirname, rootDir: __dirname },
      supportsDynamicImport,
    }).code;
  const cjs = run(false);
  assert.match(
    cjs,
    /Promise\.resolve\(\)\.then\(\(\) => _interopRequireWildcard\(require\("\.\/Screen"\)\)\)/,
  );
  assert.doesNotMatch(cjs, /\bimport\(/);
  // Jest's ESM mode runs import() itself.
  assert.match(run(true), /import\("\.\/Screen"\)/);
  // Opted out, the upstream's options are as given.
  const kept = createTransformer({
    upstream: [require.resolve('babel-jest'), babel],
    dynamicImport: false,
  });
  const keptCode = kept.process(source, file, {
    config: { cwd: __dirname, rootDir: __dirname },
    supportsDynamicImport: false,
  }).code;
  assert.match(keptCode, /import\("\.\/Screen"\)/);
});

/**
 * An app part-way through its port: one target at its package root (an adopted Expo app's
 * `Package.bloom`), whose `.bloom` file still imports a TS module by path, as `bloom migrate`
 * writes it. Built in a temporary directory: compiling writes the package's `.bloom/std`.
 */
function migratingApp() {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'bloom-migrating-'));
  fs.writeFileSync(
    path.join(dir, 'Package.bloom'),
    `let package = Package(
  name: "Migrating",
  platforms: [.iOS(17), .android(26), .web],
  dependencies: [
    .package("Bloom", from: "23.9.1"),
  ],
  targets: [
    .app("Migrating", path: "."),
  ]
)
`,
  );
  fs.writeFileSync(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { strict: true, paths: { '@/*': ['./*'] } } }),
  );
  fs.mkdirSync(path.join(dir, 'lib'));
  fs.writeFileSync(
    path.join(dir, 'lib/greeting.ts'),
    [
      'export function greeting(name: string): string {',
      '  return "Hello, " + name;',
      '}',
      '',
    ].join('\n'),
  );
  const hello = path.join(dir, 'Hello.bloom');
  fs.writeFileSync(
    hello,
    `import { greeting } from "@/lib/greeting"

public struct Hello: View {
  let name: String

  var body: some View {
    Text(greeting(name))
  }
}
`,
  );
  return { dir, hello, remove: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const B0806 = /error\[B0806\]/;

test('the migration mode: Jest compiles an app module that imports TS by path only when asked', () => {
  const app = migratingApp();
  const upstream = [require.resolve('./support/echo-transformer.cjs'), {}];
  const options = { config: { rootDir: app.dir } };
  try {
    const source = fs.readFileSync(app.hello, 'utf8');
    const finished = createTransformer({ upstream });
    assert.throws(() => finished.process(source, app.hello, options), B0806);

    const migrating = createTransformer({ upstream, allowTsImports: true });
    const result = migrating.process(source, app.hello, options);
    assert.match(result.code, /from "@\/lib\/greeting"/);
    assert.match(result.code, /export const Hello/);
    // A transform cached in one mode is never read in the other.
    assert.notEqual(
      migrating.getCacheKey(source, app.hello, options),
      finished.getCacheKey(source, app.hello, options),
    );
  } finally {
    app.remove();
  }
});

test('the migration mode: withBloomLanguage passes it to the Metro worker, and its cache key', async () => {
  const app = migratingApp();
  const { transform, getCacheKey } = require('../js/metro-transformer');
  const worker = require.resolve('./support/echo-worker.cjs');
  try {
    const finished = withBloomLanguage({ transformerPath: worker }).transformer;
    const migrating = withBloomLanguage(
      { transformerPath: worker },
      { allowTsImports: true },
    ).transformer;
    assert.equal(finished.bloomLanguage.allowTsImports, false);
    assert.equal(migrating.bloomLanguage.allowTsImports, true);

    const relative = path.relative(app.dir, app.hello);
    const source = fs.readFileSync(app.hello);
    await assert.rejects(() => transform(finished, app.dir, relative, source, {}), B0806);
    const result = await transform(migrating, app.dir, relative, source, {});
    assert.match(result.output[0].data.code, /from "@\/lib\/greeting"/);
    assert.notEqual(getCacheKey(migrating), getCacheKey(finished));
  } finally {
    app.remove();
  }
});

test('a wrapped worker with no getCacheKey of its own is keyed by its file (NativeWind)', () => {
  const { getCacheKey } = require('../js/metro-transformer');
  const worker = require.resolve('./support/transform-only-worker.cjs');
  const { transformer } = withBloomLanguage({ transformerPath: worker });
  const key = getCacheKey(transformer);
  assert.equal(typeof key, 'string');
  assert.match(key, /^[0-9a-f]{40}\$bloom-language\$/);
  assert.equal(getCacheKey(transformer), key);
});

test('bloom-lang-dts writes Name.d.ts for a platform split, never over an app-written one', () => {
  const { main } = require('../js/dts');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'bloom-dts-split-'));
  fs.writeFileSync(path.join(dir, 'Counter.bloom'), COUNTER);
  fs.writeFileSync(path.join(dir, 'Counter.web.tsx'), 'export const Counter = () => null;\n');
  fs.writeFileSync(path.join(dir, 'Plain.bloom'), COUNTER.replaceAll('Counter', 'Plain'));
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal(main([dir]), 0);
    const split = fs.readFileSync(path.join(dir, 'Counter.d.ts'), 'utf8');
    assert.match(split, /^\/\/ Generated by bloom-lang-dts:/);
    assert.match(split, /export \* from '\.\/Counter\.bloom';/);
    // No platform sibling, no split declarations.
    assert.equal(fs.existsSync(path.join(dir, 'Plain.d.ts')), false);
    // An app's own Name.d.ts is left alone.
    fs.writeFileSync(path.join(dir, 'Counter.d.ts'), 'export {};\n');
    assert.equal(main([dir]), 0);
    assert.equal(fs.readFileSync(path.join(dir, 'Counter.d.ts'), 'utf8'), 'export {};\n');
  } finally {
    console.error = error;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('bloom-lang-dts writes no Name.d.ts under the app routes, and removes its own from there', () => {
  const { main } = require('../js/dts');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'bloom-dts-routes-'));
  const app = path.join(dir, 'app', '(app)');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'you.bloom'), COUNTER);
  fs.writeFileSync(path.join(app, 'you.web.tsx'), 'export const Counter = () => null;\n');
  // One an earlier run wrote: Expo Router took it for the route `/you.d`.
  fs.writeFileSync(
    path.join(app, 'you.d.ts'),
    "// Generated by bloom-lang-dts: old\nexport * from './you.bloom';\n",
  );
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal(main(['--root', dir, app]), 0);
    assert.equal(fs.existsSync(path.join(app, 'you.d.ts')), false);
    assert.match(
      fs.readFileSync(path.join(app, 'you.d.bloom.ts'), 'utf8'),
      /export declare const Counter/,
    );
    // An app's own `you.d.ts` there is its own.
    fs.writeFileSync(path.join(app, 'you.d.ts'), 'export {};\n');
    assert.equal(main(['--root', dir, app]), 0);
    assert.equal(fs.readFileSync(path.join(app, 'you.d.ts'), 'utf8'), 'export {};\n');
  } finally {
    console.error = error;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the migration mode: bloom-lang-dts --allow-ts-imports writes an app module that imports TS', () => {
  const app = migratingApp();
  const { main } = require('../js/dts');
  const error = console.error;
  const said = [];
  console.error = (message) => said.push(String(message));
  try {
    assert.equal(main(['--root', app.dir, app.hello]), 1);
    assert.match(said.join('\n'), B0806);

    assert.equal(main(['--root', app.dir, '--allow-ts-imports', app.hello]), 0);
    const dts = fs.readFileSync(path.join(app.dir, 'Hello.d.bloom.ts'), 'utf8');
    assert.match(dts, /export declare const Hello/);
  } finally {
    console.error = error;
    app.remove();
  }
});

test('a .bloom module host file reads as its compiled code while it is transformed', async () => {
  // Reanimated's worklets plugin reads the file it transforms (`<file>.bloom.ts`, not on disk):
  // it gets the compiled code, and only while the transform runs.
  const os = require('node:os');
  const { withHostFile } = require('../js/host-files');
  const host = path.join(os.tmpdir(), `bloom-host-${process.pid}`, 'Probe.bloom.ts');
  assert.equal(
    withHostFile(host, 'export const x = 1;', () => fs.readFileSync(host, 'utf8')),
    'export const x = 1;',
  );
  assert.equal(
    withHostFile(host, 'b', () => fs.readFileSync(host).toString('utf8')),
    'b',
  );
  const read = await withHostFile(host, 'async', async () => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    return fs.readFileSync(host, { encoding: 'utf8' });
  });
  assert.equal(read, 'async');
  assert.throws(() => fs.readFileSync(host), { code: 'ENOENT' });
  // Any other file reads as itself.
  assert.ok(fs.readFileSync(__filename, 'utf8').includes('host file reads'));
});

/** An app with one view, `Card.bloom`, and the language release `version` installed. */
function domApp(version) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'bloom-dom-'));
  fs.writeFileSync(
    path.join(dir, 'Package.bloom'),
    'let package = Package(\n  name: "Shop",\n  platforms: [.android(26), .web],\n  targets: [\n    .app("Shop", path: "."),\n  ]\n)\n',
  );
  const card = path.join(dir, 'components/Card.bloom');
  fs.mkdirSync(path.dirname(card));
  fs.writeFileSync(
    card,
    'public struct Card: View {\n  let title: String\n\n  var body: some View {\n    Text(title)\n  }\n}\n',
  );
  const language = path.join(dir, 'node_modules/@oxy.so/bloom-language');
  fs.mkdirSync(language, { recursive: true });
  fs.writeFileSync(
    path.join(language, 'package.json'),
    JSON.stringify({ name: '@oxy.so/bloom-language', version }),
  );
  return { dir, card, remove: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('the per-module renderer: a `dom` file draws on the DOM in the web bundle, and exports React components', async () => {
  const { languageVersion } = require('../js/native');
  const { transform, getCacheKey } = require('../js/metro-transformer');
  const app = domApp(languageVersion());
  const worker = require.resolve('./support/echo-worker.cjs');
  try {
    const plain = withBloomLanguage({ transformerPath: worker }).transformer;
    const dom = withBloomLanguage(
      { transformerPath: worker },
      { dom: ['./components/Card.bloom'] },
    ).transformer;
    assert.deepEqual(dom.bloomLanguage.dom, ['components/Card.bloom']);
    assert.equal(plain.bloomLanguage.dom, undefined);
    // The list is part of the cache key; without one, the key is what it was.
    assert.notEqual(getCacheKey(dom), getCacheKey(plain));
    assert.doesNotMatch(getCacheKey(plain), /dom:/);

    const relative = path.relative(app.dir, app.card);
    const source = fs.readFileSync(app.card);
    const web = (await transform(dom, app.dir, relative, source, { platform: 'web' })).output[0]
      .data.code;
    assert.match(web, /from "@oxy\.so\/bloom-language\/dom"/);
    assert.match(web, /import \{ \$reactView \} from "@oxy\.so\/bloom-language\/dom\/react"/);
    assert.match(web, /export \{ Card\$react as Card, Card as Card\$dom \}/);
    assert.doesNotMatch(web, /useState|from "react"/);
    // Android draws it through React as before, and so does the web without the option.
    for (const [config, platform] of [
      [dom, 'android'],
      [plain, 'web'],
    ]) {
      const code = (await transform(config, app.dir, relative, source, { platform })).output[0].data
        .code;
      assert.doesNotMatch(code, /bloom-language\/dom/, `${platform}`);
    }
  } finally {
    app.remove();
  }
});

test('the per-module renderer: another language release than the one the compiler emits for fails the transform', async () => {
  const { transform } = require('../js/metro-transformer');
  const app = domApp('0.0.1');
  try {
    const config = withBloomLanguage(
      { transformerPath: require.resolve('./support/echo-worker.cjs') },
      { dom: ['components/Card.bloom'] },
    ).transformer;
    const relative = path.relative(app.dir, app.card);
    await assert.rejects(
      () => transform(config, app.dir, relative, fs.readFileSync(app.card), { platform: 'web' }),
      /resolves 0\.0\.1\. Pin @oxy\.so\/bloom-language to /,
    );
    assert.throws(
      () => withBloomLanguage({}, { dom: ['../Other.bloom'] }),
      /under the project root/,
    );
  } finally {
    app.remove();
  }
});
