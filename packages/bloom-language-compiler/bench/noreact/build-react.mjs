#!/usr/bin/env node
// Today's web path (ADR 0004's baseline): a `.bloom` screen → bloomc's TypeScript → the
// language runtime → Bloom → react-native-web → React DOM. Bundled the way a production web
// export bundles it (esbuild, minified, tree-shaken, `browser` conditions, `.web.*` forks),
// from the BUILT packages of a Bloom checkout (`bun run build` at its root and in
// packages/bloom-language), with React, React DOM and react-native-web in the bundle.
//
//   node build-react.mjs --bloom <Bloom checkout> --package <bench package> --view <Module/File> --out <dir>
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const bloom = resolve(arg('bloom'));
// The package is copied beside the build (`--out`, outside any checkout), so its imports resolve
// as a consumer's do, through the Bloom checkout's built packages, and not through the checkout
// the bench lives in.
const source = resolve(arg('package'));
const view = arg('view') ?? 'Settings/NotificationSettings';
const out = resolve(arg('out'));
const name = view.split('/').pop();
mkdirSync(out, { recursive: true });
const pkg = join(out, 'package');
rmSync(pkg, { recursive: true, force: true });
cpSync(source, pkg, {
  recursive: true,
  filter: (p) => !p.includes('/.bloom/build') && !p.includes('/.bloom/dist'),
});

const require = createRequire(join(bloom, 'package.json'));
const compiler = require(join(bloom, 'packages/bloom-language-compiler/js/compile.js'));

/** `.bloom` modules compile through bloomc's TypeScript backend, as Metro's transformer does. */
const bloomPlugin = {
  name: 'bloom',
  setup(b) {
    b.onLoad({ filter: /\.bloom$/ }, (args) => {
      const source = readFileSync(args.path, 'utf8');
      const { code } = compiler.compileBloomModule(source, args.path, { root: pkg });
      return { contents: code, loader: 'ts', resolveDir: join(args.path, '..') };
    });
  },
};

/**
 * `react-native` is react-native-web, resolved from the Bloom checkout. Metro leaves a name
 * react-native-web lacks `undefined` (native-only modules guard on it); esbuild rejects a
 * missing export, so the shim gives the same undefined-equivalents.
 */
const rnWeb = {
  name: 'react-native-web',
  setup(b) {
    b.onResolve({ filter: /^react-native$/ }, () => ({
      path: 'react-native',
      namespace: 'rn-web',
    }));
    b.onLoad({ filter: /.*/, namespace: 'rn-web' }, () => ({
      contents:
        "export * from 'react-native-web';\nexport const TurboModuleRegistry = { get: () => null, getEnforcing: () => null };\n",
      resolveDir: bloom,
      loader: 'js',
    }));
  },
};

const entry = join(out, 'entry.tsx');
// A page that draws a video gets expo-video's web players, as an app's Metro bundle does by
// \`require\`: an ESM bundle hands the language's pool its factory (\`provideVideoPlayers\`).
// Only there, so no other page carries expo-video.
const videoPlayers = /\bVideo\(/.test(readFileSync(join(pkg, 'Sources', `${view}.bloom`), 'utf8'))
  ? "import { createVideoPlayer } from 'expo-video';\nimport { provideVideoPlayers } from '@oxy.so/bloom-language/video-view';\nprovideVideoPlayers(createVideoPlayer);\n"
  : '';
writeFileSync(
  entry,
  `import { createElement } from 'react';
import { AppRegistry } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BloomProvider } from '@oxy.so/bloom/provider';
import { Screen } from '@oxy.so/bloom/screen';
import { toElement } from '@oxy.so/bloom-language';
import { ${name} } from ${JSON.stringify(join(pkg, 'Sources', `${view}.bloom`))};
${videoPlayers}
// bloomc's single_root (crates/bloomc/src/expo.rs), on the web.
function Root() {
  return createElement(GestureHandlerRootView, { style: { flex: 1 } },
    createElement(SafeAreaProvider, null,
      createElement(BloomProvider, null,
        createElement(Screen, null,
          createElement(SafeAreaView, { style: { flex: 1 }, edges: ['top', 'left', 'right'] }, toElement(${name}()))))));
}
performance.mark('bench-start');
AppRegistry.registerComponent('main', () => Root);
AppRegistry.runApplication('main', { rootTag: document.getElementById('root') });
`,
);

const result = await build({
  entryPoints: [entry],
  absWorkingDir: bloom,
  nodePaths: [join(bloom, 'node_modules')],
  outdir: out,
  bundle: true,
  minify: true,
  // A dynamic `import()` is a chunk of its own, as in an app's web export.
  splitting: true,
  treeShaking: true,
  metafile: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  conditions: ['browser', 'import', 'default'],
  mainFields: ['browser', 'module', 'main'],
  resolveExtensions: [
    '.web.tsx',
    '.web.ts',
    '.web.mjs',
    '.web.js',
    '.tsx',
    '.ts',
    '.mjs',
    '.js',
    '.json',
  ],
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.EXPO_OS': '"web"',
    // expo's runtime (expo-video pulls it in) asks whether it is a server render: a page is not.
    'process.env.EXPO_SERVER': 'undefined',
    __DEV__: 'false',
    global: 'globalThis',
  },
  jsx: 'automatic',
  // The bench's package sits in a checkout whose tsconfig `paths` point at its sources: resolve
  // as a consumer does, through the checkout's built packages.
  tsconfigRaw: '{}',
  loader: {
    '.js': 'jsx',
    '.png': 'file',
    '.ttf': 'file',
    '.otf': 'file',
    '.woff2': 'file',
    '.svg': 'file',
  },
  logLevel: 'warning',
  plugins: [rnWeb, bloomPlugin],
});
writeFileSync(join(out, 'meta.json'), JSON.stringify(result.metafile));
writeFileSync(
  join(out, 'index.html'),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body,#root{height:100%;margin:0}</style></head><body><div id="root"></div><script type="module" src="entry.js"></script></body></html>`,
);
console.log(`react: ${out}`);
