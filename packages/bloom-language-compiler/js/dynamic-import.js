/**
 * A Babel plugin the Jest transformer adds to `babel-jest`'s options: where the
 * caller cannot run `import(x)` (Jest's CommonJS runtime reports
 * `supportsDynamicImport: false`, and Node refuses `import()` inside a Jest vm
 * context), `import(x)` becomes `Promise.resolve().then(() =>
 * interopRequireWildcard(require(x)))`, which is what Babel's own CommonJS
 * transform writes. A preset that leaves `import()` alone for its bundler
 * (`babel-preset-expo`, which leaves Metro to split lazy imports) would
 * otherwise hand Jest code it cannot run: a `.bloom` module's
 * `lazy { import("./Screen") }`, or a TS module's `React.lazy(() => import(…))`.
 *
 * Where the caller can run `import()` (Jest's ESM mode), the plugin does nothing.
 */
module.exports = function bloomDynamicImport(api) {
  const supported = api.caller((caller) => Boolean(caller?.supportsDynamicImport));
  const t = api.types;
  return {
    name: 'bloom-language-dynamic-import',
    visitor: supported
      ? {}
      : {
          CallExpression(path, state) {
            if (path.node.callee.type !== 'Import') return;
            const required = t.callExpression(state.file.addHelper('interopRequireWildcard'), [
              t.callExpression(t.identifier('require'), path.node.arguments),
            ]);
            path.replaceWith(
              t.callExpression(
                t.memberExpression(
                  t.callExpression(
                    t.memberExpression(t.identifier('Promise'), t.identifier('resolve')),
                    [],
                  ),
                  t.identifier('then'),
                ),
                [t.arrowFunctionExpression([], required)],
              ),
            );
          },
        },
  };
};
