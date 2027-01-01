/**
 * @jest-environment node
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { transformSync, traverse } from '@babel/core';

// The Jest gesture mock runs any function. Real Gesture Handler checks the
// worklet marker. React Compiler can also turn a shared read in an event
// handler into a render-time cache key. Exercise the generated component.
const root = join(__dirname, '../..');
const filename = join(root, 'src/tab-bar/TabBarBase.tsx');
const { plugins } = require(join(root, 'babel.build.cjs')) as { plugins: [string, object][] };

it('keeps shared reads outside render and compiles both conditional tap callbacks for the UI thread', () => {
  const compiled = transformSync(readFileSync(filename, 'utf8'), {
    cwd: root,
    filename,
    configFile: false,
    babelrc: false,
    ast: true,
    presets: [['@babel/preset-typescript', { isTSX: true, allExtensions: true }]],
    plugins: [...plugins, 'react-native-worklets/plugin'],
  });
  expect(compiled?.code).toContain('react/compiler-runtime');
  if (!compiled?.ast) throw new Error('TabBar did not compile');

  const components: string[] = [];
  const renderReads: string[] = [];
  const taps: Record<string, boolean> = {};
  traverse(compiled.ast, {
    FunctionDeclaration(fn) {
      const name = fn.node.id?.name;
      if (name !== 'TabBarBody' && name !== 'TabBarButtonBody') return;
      components.push(name);
      fn.traverse({
        // A worklet or event handler can read the current frame when invoked.
        Function(inner) {
          inner.skip();
        },
        MemberExpression(member) {
          if (member.get('property').isIdentifier({ name: 'value' })) {
            renderReads.push(member.toString());
          }
        },
      });
    },
    CallExpression(call) {
      const { callee } = call.node;
      if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') return;
      const method = callee.property.name;
      if (method === 'onBegin' || method === 'onEnd') {
        taps[method] = call.get('arguments')[0]?.toString().includes('__workletHash') ?? false;
      }
    },
  });
  expect(components.sort()).toEqual(['TabBarBody', 'TabBarButtonBody']);
  expect(renderReads).toEqual([]);
  expect(taps).toEqual({ onBegin: true, onEnd: true });
});
