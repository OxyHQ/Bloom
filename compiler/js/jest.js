const crypto = require('node:crypto');

const {
  bloomDependencies,
  compileBloomModule,
  compileModule,
  hostFilename,
  isBloomFile,
} = require('./compile');
const { withHostFile } = require('./host-files');
const { digestOf } = require('./dependencies');
const { digest } = require('./native');

/**
 * A Jest transformer that compiles Bloom chains and `.bloom` modules, then
 * hands the module to the transformer it wraps (`babel-jest` by default):
 *
 * ```js
 * moduleFileExtensions: ['bloom', 'tsx', 'ts', 'js', 'json'],
 * transform: {
 *   '\\.(bloom|[jt]sx?)$': ['@oxy.so/bloom-language-compiler/jest', { upstream: ['babel-jest', babelOptions] }],
 * },
 * ```
 *
 * `{ allowTsImports: true }` is the migration mode (`--allow-ts-imports`, ADR 0002
 * section 4): an app module may import TS by path, as `bloom migrate` checks its output.
 * `{ platform: 'web' }` names the platform `#if os(…)` tests where the project's
 * `haste.defaultPlatform` does not; `{ debug: false }` builds `#if DEBUG`'s `#else`.
 *
 * A `.bloom` module reaches the upstream transformer as the TypeScript it
 * compiles to, named `<file>.bloom.ts` so Babel's TypeScript preset parses
 * it, with the compiler's source map inline: Babel composes it into its own
 * (`inputSourceMap`), so a stack trace from a `.bloom` handler names the
 * `.bloom` file and line. A `.tsx` module's hoisted declarations still shift
 * lines below them (its map is not composed here; Metro's adapter composes it).
 *
 * Under `babel-jest`, `import(x)` runs where Jest's CommonJS runtime cannot run
 * `import()` (`./dynamic-import`): a lazy screen loads its real module in a
 * test, whatever the Babel preset leaves for its bundler.
 *
 * A `.bloom` module's cache key holds the content of every file its compile
 * reads (the `.bloom` modules and TS declarations it imports), so editing a
 * declaration it imports compiles it again.
 */
function createTransformer(options = {}) {
  const [upstreamPath, upstreamOptions] = options.upstream ?? ['babel-jest', {}];
  const loaded = require(upstreamPath);
  const upstreamModule = loaded.default ?? loaded;
  const upstream = upstreamModule.createTransformer
    ? upstreamModule.createTransformer(withDynamicImport(upstreamPath, upstreamOptions, options))
    : upstreamModule;

  /**
   * What the upstream transformer gets: the module's code and the name it
   * parses it by. A `.bloom` module's TS imports resolve from the project's
   * root (Jest's `rootDir`: its tsconfig's `paths`, `node_modules`).
   */
  const migration = options.allowTsImports ? { allowTsImports: true } : {};
  // What `#if os(…)` and `#if DEBUG` test: the project's platform (`haste.defaultPlatform`,
  // React Native's and Expo's presets set it), or the transformer's `platform`; a test run is a
  // debug build, as Swift's are, unless the transformer says `debug: false`.
  const conditions = (transformOptions) => {
    const platform =
      options.platform ?? transformOptions?.config?.haste?.defaultPlatform ?? undefined;
    return { ...(platform ? { platform } : {}), debug: options.debug ?? true };
  };
  const bloomOptions = (transformOptions) => {
    const root = transformOptions?.config?.rootDir;
    const base = { ...migration, ...conditions(transformOptions) };
    return root ? { root, ...base } : base;
  };
  const prepared = (source, filename, transformOptions) => {
    if (!isBloomFile(filename)) {
      return { code: compileModule(source, filename)?.code ?? source, filename };
    }
    const { code, map } = compileBloomModule(source, filename, bloomOptions(transformOptions));
    const inline = map
      ? `\n//# sourceMappingURL=data:application/json;charset=utf-8;base64,${Buffer.from(map).toString('base64')}\n`
      : '';
    return { code: code + inline, filename: hostFilename(filename) };
  };

  return {
    canInstrument: upstream.canInstrument,
    getCacheKey(source, filename, transformOptions) {
      const key = upstream.getCacheKey
        ? upstream.getCacheKey(source, filename, transformOptions)
        : '';
      const imports = isBloomFile(filename)
        ? digestOf(bloomDependencies(source, filename, bloomOptions(transformOptions)))
        : '';
      // The migration mode and the conditions are in the key: they change what a `.bloom`
      // module compiles to.
      const { platform = '', debug } = conditions(transformOptions);
      const mode = `${migration.allowTsImports ? 'allow-ts-imports' : ''}$${platform}$${debug}`;
      return crypto
        .createHash('sha1')
        .update(`${key}$bloom-language$${digest}$${imports}$${mode}`)
        .digest('hex');
    },
    // A `.bloom` module's host file (`<file>.bloom.ts`) reads as its compiled code meanwhile
    // (`./host-files`): a plugin that reads its file (Reanimated's worklets) finds it.
    process(source, filename, transformOptions) {
      const module = prepared(source, filename, transformOptions);
      const run = () => upstream.process(module.code, module.filename, transformOptions);
      return isBloomFile(filename) ? withHostFile(module.filename, module.code, run) : run();
    },
    async processAsync(source, filename, transformOptions) {
      const module = prepared(source, filename, transformOptions);
      const run = () =>
        upstream.processAsync
          ? upstream.processAsync(module.code, module.filename, transformOptions)
          : upstream.process(module.code, module.filename, transformOptions);
      return isBloomFile(filename) ? withHostFile(module.filename, module.code, run) : run();
    },
  };
}

/**
 * `babel-jest`'s options with `./dynamic-import` among its plugins: `import(x)`
 * as a promise of `require(x)` where Jest cannot run `import()` (its CommonJS
 * runtime), in every module this transformer hands it, `.bloom` or TS. Another
 * upstream transformer's options are its own; `{ dynamicImport: false }` keeps
 * `babel-jest`'s as given.
 */
function withDynamicImport(upstreamPath, upstreamOptions, options) {
  if (options.dynamicImport === false || !/(^|[/\\])babel-jest([/\\]|$)/.test(upstreamPath)) {
    return upstreamOptions;
  }
  const plugin = require.resolve('./dynamic-import');
  return { ...upstreamOptions, plugins: [...(upstreamOptions?.plugins ?? []), plugin] };
}

module.exports = { createTransformer };
