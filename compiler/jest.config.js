/**
 * The language's own semantics, run: each test requires `.bloom` modules through this package's
 * Jest transformer (`js/jest.js`, over the addon `bun run build:addon` builds), as TypeScript
 * Babel turns into CommonJS.
 */
const path = require('node:path');

const BLOOM_BABEL = {
  babelrc: false,
  configFile: false,
  presets: [require.resolve('@babel/preset-typescript')],
  plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
};

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  rootDir: __dirname,
  // Each test package's standard library, written before the workers start (`test/global-setup.js`).
  globalSetup: '<rootDir>/test/global-setup.js',
  // The crates hold the core's own snapshots (`*.snap`), which are not Jest's.
  roots: ['<rootDir>/test'],
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  moduleFileExtensions: ['ts', 'js', 'json', 'bloom'],
  transform: {
    // The DOM runtime's bundled engines (`*.generated.js`) are ES modules: Babel makes them CommonJS, as it does a `.bloom` module's TS.
    '(paint-engine|markdown-parser)\\.generated\\.js$': [
      require.resolve('babel-jest'),
      BLOOM_BABEL,
    ],
    '^.+\\.ts$': [
      'ts-jest',
      { tsconfig: { module: 'commonjs', esModuleInterop: true, skipLibCheck: true } },
    ],
    '\\.bloom$': [
      path.join(__dirname, 'js/jest.js'),
      { upstream: [require.resolve('babel-jest'), BLOOM_BABEL] },
    ],
  },
  moduleNameMapper: {
    // The DOM runtime's modules a compiled module imports, from source.
    '^@oxy.so/bloom-language/dom$': path.join(__dirname, '../runtime/web/src/index.ts'),
    // The dev page's tools import each other as the browser loads them (`./keys.js`): their `.ts`.
    '^\\./(keys|info|logbox)\\.js$': path.join(__dirname, 'crates/bloomc/src/dom/dev/$1.ts'),
  },
};
