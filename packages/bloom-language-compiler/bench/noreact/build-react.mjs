#!/usr/bin/env node
// Today's web path (ADR 0004's baseline): a `.bloom` screen → bloomc's TypeScript → the
// language runtime → Bloom → react-native-web → React DOM. Bundled the way a production web
// export bundles it (esbuild, minified, tree-shaken, `browser` conditions, `.web.*` forks),
// from the BUILT packages of a Bloom checkout (`bun run build` at its root and in
// packages/bloom-language), with React, React DOM and react-native-web in the bundle.
//
//   node build-react.mjs --bloom <Bloom checkout> --package <bench package> --view <Module/File> [--layout <Module/Shell>] --out <dir>
//
// With `--layout`, the page is drawn in the shell view, `Shell { Page() }`, as `bloom build web
// --layout` draws it: the shell's `AppLayout` draws Bloom's `AppShell`, the page a screen in it.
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
const layout = arg('layout');
const shell = layout?.split('/').pop();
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
        "export * from 'react-native-web';\nexport const TurboModuleRegistry = { get: () => null, getEnforcing: () => null };\nexport const requireNativeComponent = () => () => null;\n",
      resolveDir: bloom,
      loader: 'js',
    }));
  },
};

/**
 * A shell's destinations draw Bloom's pager for Expo Router, which reads the router's hooks. The
 * bench has no Expo Router root (an app's root layout is one), so with `--layout` the hooks read
 * a static route, `/`: what the app's root gives the shell on its first page, with nothing to
 * navigate to. Every other export is Expo Router's own.
 */
const staticRouter = {
  name: 'static-expo-router',
  setup(b) {
    b.onResolve({ filter: /^expo-router$/ }, (args) =>
      args.namespace === 'expo-static' ? undefined : { path: 'expo-router', namespace: 'expo-static' },
    );
    b.onLoad({ filter: /.*/, namespace: 'expo-static' }, () => ({
      contents: `import { useEffect } from 'react';
export * from 'expo-router';
const none = () => {};
const router = { navigate: none, push: none, replace: none, back: none, prefetch: none, dismiss: none, dismissAll: none, dismissTo: none, setParams: none, canGoBack: () => false, canDismiss: () => false };
const navigation = { addListener: () => none, removeListener: none, getState: () => undefined, getParent: () => undefined, isFocused: () => true, setOptions: none, dispatch: none };
export const useRouter = () => router;
export const usePathname = () => '/';
export const useSegments = () => [];
export const useLocalSearchParams = () => ({});
export const useGlobalSearchParams = () => ({});
export const useNavigation = () => navigation;
export const useIsFocused = () => true;
export const useFocusEffect = (effect) => useEffect(() => effect(), [effect]);
`,
      resolveDir: bloom,
      loader: 'js',
    }));
  },
};

const entry = join(out, 'entry.tsx');
writeFileSync(
  entry,
  `import { createElement } from 'react';
import { AppRegistry } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BloomProvider } from '@oxy.so/bloom/provider';
import { drawScreen } from '@oxy.so/bloom-language/screen-host';
import { ${name} } from ${JSON.stringify(join(pkg, 'Sources', `${view}.bloom`))};
${layout ? `import { toElement } from '@oxy.so/bloom-language/core';\nimport { ${shell} } from ${JSON.stringify(join(pkg, 'Sources', `${layout}.bloom`))};\n` : ''}
// bloomc's single_root (crates/bloomc/src/expo.rs), on the web, with the view drawn as the Bloom
// router draws a route (\`drawScreen\`, through views): a Bloom \`Screen\` whose chrome is its root's.
function Root() {
  return createElement(GestureHandlerRootView, { style: { flex: 1 } },
    createElement(SafeAreaProvider, null,
      createElement(BloomProvider, null,
        ${layout ? `toElement(${shell}({ content: ${name}() }))` : `drawScreen(${name}(), { throughViews: true })`})));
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
  plugins: [rnWeb, bloomPlugin, ...(layout ? [staticRouter] : [])],
});
writeFileSync(join(out, 'meta.json'), JSON.stringify(result.metafile));
writeFileSync(
  join(out, 'index.html'),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body,#root{height:100%;margin:0}</style>${layout ? '<script>globalThis.process={env:{},emit(){}}</script>' : ''}</head><body><div id="root"></div><script type="module" src="entry.js"></script></body></html>`,
);
console.log(`react: ${out}`);
