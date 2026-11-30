// Not read from ./compile: the config loads without loading the native compiler.
const { withImportCheckingStores } = require('./metro-cache');

const BLOOM = 'bloom';

/**
 * Add the Bloom language compiler to a Metro config, in front of whichever
 * transform worker the config already uses, and let Metro resolve `.bloom`
 * modules (`import { Row } from './Row.bloom'`, or `'./Row'`). Its cache
 * stores refuse a cached `.bloom` transform once a file it imports has changed
 * (`./metro-cache`).
 *
 * `allowTsImports` is the migration mode (`--allow-ts-imports`, ADR 0002 section 4):
 * an app module may import TS by path, as `bloom migrate` checks its output.
 *
 * `dom` is the per-module renderer (ADR 0004, the web without React): the `.bloom` files,
 * relative to the project root, whose views draw on the DOM in the web bundle. Each still exports
 * its views as React components (they mount through `@oxy.so/bloom-language/dom/react`), so its TS
 * importers do not change; Android and iOS draw them through React as before. A view one of them
 * calls from another `.bloom` module needs that module in the list too. Temporary, as the React
 * host is: a screen moves to the DOM one file at a time.
 *
 * @param {import('metro-config').MetroConfig} config
 * @param {{ allowTsImports?: boolean, dom?: readonly string[] }} [options]
 */
function withBloomLanguage(config, options = {}) {
  const sourceExts = config.resolver?.sourceExts ?? [];
  const dom = domFiles(options.dom);
  return {
    ...config,
    resolver: {
      ...config.resolver,
      sourceExts: sourceExts.includes(BLOOM) ? sourceExts : [...sourceExts, BLOOM],
    },
    cacheStores: withImportCheckingStores(config.cacheStores),
    transformerPath: require.resolve('./metro-transformer'),
    transformer: {
      ...config.transformer,
      bloomLanguage: {
        upstreamTransformerPath: config.transformerPath,
        allowTsImports: options.allowTsImports === true,
        ...(dom.length > 0 ? { dom } : {}),
      },
    },
  };
}

/**
 * The DOM files, as the transformer matches them: each relative to the project root, with `/`,
 * sorted and once (the list is part of the transform's cache key).
 */
function domFiles(files) {
  if (files === undefined) return [];
  if (!Array.isArray(files) || files.some((file) => typeof file !== 'string')) {
    throw new TypeError(
      'withBloomLanguage: `dom` is a list of .bloom files, relative to the project root',
    );
  }
  const normal = files.map((file) => file.replace(/\\/g, '/').replace(/^\.\//, ''));
  for (const file of normal) {
    if (!file.endsWith('.bloom') || file.startsWith('/') || file.startsWith('../')) {
      throw new TypeError(
        `withBloomLanguage: \`dom\` names ${file}: a .bloom file under the project root`,
      );
    }
  }
  return [...new Set(normal)].sort();
}

module.exports = { withBloomLanguage, domFiles };
