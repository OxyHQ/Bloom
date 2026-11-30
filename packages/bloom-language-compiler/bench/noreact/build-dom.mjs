#!/usr/bin/env node
// The web without React (ADR 0004, prototype): a `.bloom` screen → `bloom-native emit --target
// dom` → the DOM runtime (`crates/native/runtime/web`), bundled as build-react.mjs bundles
// today's path (esbuild, minified, tree-shaken). The standard library's modules come from the
// TypeScript backend (a Bloom checkout's compiler addon), unchanged. React is aliased to a
// module that throws, so a bundle that still reached React would fail at load.
//
//   node build-dom.mjs --bloom <Bloom checkout> --native <bloom-native> --package <bench package>
//                      --module Settings --view Settings/NotificationSettings --out <dir>
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const bloom = resolve(arg('bloom'));
const native = resolve(arg('native'));
const pkg = resolve(arg('package'));
const module = arg('module') ?? 'Settings';
const view = arg('view') ?? 'Settings/NotificationSettings';
const out = resolve(arg('out'));
const name = view.split('/').pop();
const runtime = join(import.meta.dirname, '../../crates/native/runtime/web');
mkdirSync(out, { recursive: true });

// The emitted modules sit where bloomc's would, so their std imports resolve the same way.
// bloom-native reads a copy (it writes its own checker's std into the package it reads).
const emitted = join(pkg, '.bloom-dom');
const copy = join(out, 'package');
rmSync(copy, { recursive: true, force: true });
mkdirSync(copy, { recursive: true });
cpSync(join(pkg, 'Package.bloom'), join(copy, 'Package.bloom'));
cpSync(join(pkg, 'Sources'), join(copy, 'Sources'), { recursive: true });
execFileSync(
  native,
  ['emit', '--target', 'dom', copy, '--module', module, '--out', join(emitted, 'Sources')],
  {
    stdio: 'inherit',
  },
);

const require = createRequire(join(bloom, 'package.json'));
const compiler = require(join(bloom, 'packages/bloom-language-compiler/js/compile.js'));

const plugin = {
  name: 'bloom-dom',
  setup(b) {
    b.onResolve({ filter: /^@bloom\/dom\// }, (args) => ({
      path: join(runtime, `${args.path.slice('@bloom/dom/'.length)}.js`),
    }));
    // `../../.bloom/std/...` from `.bloom-dom/Sources/<Module>/` is the package's own std.
    b.onResolve({ filter: /\.bloom$/ }, (args) => ({
      path: resolve(args.resolveDir.replace(emitted, pkg), args.path),
    }));
    b.onLoad({ filter: /\.bloom$/ }, (args) => {
      const { code } = compiler.compileBloomModule(readFileSync(args.path, 'utf8'), args.path, {
        root: pkg,
      });
      return { contents: code, loader: 'ts', resolveDir: join(args.path, '..') };
    });
    b.onResolve({ filter: /^react(-native)?(\/.*)?$/ }, (args) => ({
      path: args.path,
      namespace: 'no-react',
    }));
    b.onLoad({ filter: /.*/, namespace: 'no-react' }, () => ({
      contents:
        'const no = () => { throw new Error("React reached the DOM build"); };\nexport const useSyncExternalStore = no, useState = no, useEffect = no, Platform = { OS: "web" }, TurboModuleRegistry = { get: no };\nexport default {};\n',
      loader: 'js',
    }));
  },
};

mkdirSync(join(out, 'src'), { recursive: true });
const entry = join(out, 'src', 'entry.js');
writeFileSync(
  entry,
  `import { mount } from '@bloom/dom/ui';
import { ${name} } from ${JSON.stringify(join(emitted, 'Sources', `${view}.js`))};
performance.mark('bench-start');
mount(() => ${name}(), document.getElementById('root'));
`,
);
const result = await build({
  entryPoints: [entry],
  absWorkingDir: bloom,
  nodePaths: [join(bloom, 'node_modules')],
  outdir: out,
  bundle: true,
  minify: true,
  treeShaking: true,
  splitting: true,
  metafile: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  resolveExtensions: ['.web.ts', '.web.js', '.ts', '.js', '.json'],
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' },
  logLevel: 'warning',
  plugins: [plugin],
});
writeFileSync(join(out, 'meta.json'), JSON.stringify(result.metafile));

// The stylesheet: generated from the tokens and the theme, then the rules this page's classes
// use (the compiler knows them; here they are read back from the bundle).
const css = execFileSync('bun', [join(runtime, 'generate-css.ts'), bloom], { encoding: 'utf8' });
writeFileSync(join(out, 'bloom.full.css'), css);
// The face the stylesheet names: the same file Bloom ships to the React path.
cpSync(join(bloom, 'src/fonts/assets/InterVariable.woff2'), join(out, 'InterVariable.woff2'));
const js = readFileSync(join(out, 'entry.js'), 'utf8');
const used = new Set(js.match(/[A-Za-z][\w-]*/g));
const kept = css
  .split('\n')
  .flatMap((line) => line.split(/(?<=\})(?=\.)/))
  .filter((rule) => {
    const classes = rule.split('{')[0].match(/\.([\w-]+)/g) ?? [];
    // A class the runtime composes (`gap-${spacing}`) is used when its prefix and its token are.
    const composed = (c) => {
      const at = c.lastIndexOf('-');
      return at > 0 && used.has(c.slice(0, at + 1)) && used.has(c.slice(at + 1));
    };
    return classes.every((c) => used.has(c.slice(1)) || composed(c.slice(1)));
  });
writeFileSync(join(out, 'bloom.css'), kept.join('\n'));
writeFileSync(
  join(out, 'index.html'),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body,#root{height:100%;margin:0}</style>
<link rel="stylesheet" href="bloom.css"><script type="module" src="entry.js"></script></head><body><div id="root"></div></body></html>`,
);
console.log(`dom: ${out}`);
