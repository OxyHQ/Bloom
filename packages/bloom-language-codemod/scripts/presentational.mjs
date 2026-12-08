#!/usr/bin/env node
// Which .tsx files of an app are presentational: props and styles only, no data, state or navigation.
//
//   node scripts/presentational.mjs <app dir> [--out list.txt] [--json classes.json]
//
// A file is presentational when (mechanically, from its syntax tree):
//   - it declares and renders JSX in at least one component (a function or arrow named in capitals);
//   - the only hooks it calls are the view's own (theme, translation, layout measures, memo/callback
//     hooks and React's `useId`/`useRef`/`useMemo`/`useCallback`): never `useState`, `useReducer`,
//     `useEffect`, `useLayoutEffect`, a query or mutation, a store, a context other than the theme,
//     or navigation;
//   - it imports no router, navigation, query, store or network module;
//   - it is no route (`app/`), hook file, test, story, style module or type declaration.
// Each file is written with the components it declares, the owner names the parity gate attributes
// elements by.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { parse } = require('@babel/parser');

const argv = process.argv.slice(2);
const app = resolve(argv[0] ?? '.');
const opt = (n) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};

/** Hooks a presentational view may call. */
const ALLOWED_HOOKS = new Set([
  'useTranslation',
  'useTheme',
  'useBloomTheme',
  'useColorScheme',
  'useWindowDimensions',
  'useSafeAreaInsets',
  'useMemo',
  'useCallback',
  'useRef',
  'useId',
  'useTheme',
  'useIsRTL',
  'useReducedMotion',
  'useLayoutDirection',
  'useBreakpoint',
  'useMediaQuery',
  'useHoverState',
  'useInteractionState',
]);
/** Modules that mean data, state or navigation. */
const IMPURE_IMPORT =
  /^(expo-router|@react-navigation\/|react-navigation|@tanstack\/|react-query|zustand|jotai|recoil|redux|react-redux|@oxy\.so\/services|@oxy\.so\/core|swr|axios|socket\.io|@\/(stores|services|hooks\/use(?!Theme|Translation))|\.\.?\/(stores|services)\/)/;
const IGNORED =
  /(\.stories\.|__tests__|__mocks__|\.test\.|\.spec\.|\/test\/|node_modules|\.d\.ts$|\.styles\.|\/\.)/;

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (IGNORED.test(relative(app, path)) || name.startsWith('.')) continue;
    if (statSync(path).isDirectory()) out.push(...files(path));
    else if (path.endsWith('.tsx')) out.push(path);
  }
  return out.sort();
}

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue;
    const v = node[key];
    if (Array.isArray(v)) for (const c of v) walk(c, visit);
    else if (v && typeof v.type === 'string') walk(v, visit);
  }
}

const isComponentName = (n) => /^[A-Z]/.test(n ?? '');

function classify(path) {
  const rel = relative(app, path);
  const source = readFileSync(path, 'utf8');
  const result = {
    file: rel,
    presentational: false,
    why: [],
    components: [],
    hooks: [],
    lines: source.split('\n').length,
  };
  if (/^app\//.test(rel)) result.why.push('route');
  if (/(^|\/)use[A-Z][^/]*\.tsx$/.test(rel)) result.why.push('hook file');
  let ast;
  try {
    ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
  } catch (e) {
    result.why.push(`unparsable: ${e.message.split('\n')[0]}`);
    return result;
  }
  const hooks = new Set();
  let jsx = false;
  const impure = [];
  const names = new Set();
  walk(ast.program, (node) => {
    if (node.type === 'ImportDeclaration' && IMPURE_IMPORT.test(node.source.value))
      impure.push(node.source.value);
    if (node.type === 'JSXElement' || node.type === 'JSXFragment') jsx = true;
    if (node.type === 'CallExpression') {
      const callee = node.callee.type === 'MemberExpression' ? node.callee.property : node.callee;
      if (callee.type === 'Identifier' && /^use[A-Z0-9]/.test(callee.name)) hooks.add(callee.name);
    }
    if (node.type === 'FunctionDeclaration' && isComponentName(node.id?.name))
      names.add(node.id.name);
    if (
      node.type === 'VariableDeclarator' &&
      node.id.type === 'Identifier' &&
      isComponentName(node.id.name)
    ) {
      const init = node.init;
      const fn =
        init &&
        (/Function/.test(init.type) ||
          (init.type === 'CallExpression' && init.arguments.some((a) => /Function/.test(a.type))));
      if (fn) names.add(node.id.name);
    }
    if (node.type === 'FunctionExpression' && isComponentName(node.id?.name))
      names.add(node.id.name);
  });
  result.components = [...names];
  result.hooks = [...hooks].sort();
  if (!jsx) result.why.push('no JSX');
  if (names.size === 0) result.why.push('no component');
  const bad = result.hooks.filter((h) => !ALLOWED_HOOKS.has(h));
  if (bad.length) result.why.push(`hooks: ${bad.join(', ')}`);
  if (impure.length) result.why.push(`imports: ${[...new Set(impure)].join(', ')}`);
  result.presentational = result.why.length === 0;
  return result;
}

const classes = files(app).map(classify);
const presentational = classes.filter((c) => c.presentational);
const out = opt('--out');
if (out) writeFileSync(out, `${presentational.map((c) => c.file).join('\n')}\n`);
if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify(classes, null, 1));
const why = new Map();
for (const c of classes)
  for (const w of c.why) {
    const k = w.split(':')[0];
    why.set(k, (why.get(k) ?? 0) + 1);
  }
console.log(
  `${classes.length} .tsx files, ${presentational.length} presentational (${((100 * presentational.length) / classes.length).toFixed(1)}%)`,
);
console.log(
  [...why]
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `  not presentational: ${k} ${n}`)
    .join('\n'),
);
