// node --test test/state-refresh-react-compiler.test.cjs: a `@State` instance's callbacks given
// again on each render (`crate::refresh`) keep the React Compiler's memoization. Written as a
// plain write of a field of the value `useState` returned, the compiler gives up on the
// component; through the runtime's `useLatest(state, { … })` (a hook given the state and the
// closures) it compiles. bloomc writes the latter, and its own output passes the compiler (Expo
// runs it on every file) with no error.
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const babel = require('@babel/core');

const { compileBloomModule } = require('../js/compile');

/** What the React Compiler did with each function: `ok` or the reason it gave up. */
function reactCompiled(source, filename) {
  const outcomes = [];
  babel.transformSync(source, {
    filename,
    babelrc: false,
    configFile: false,
    presets: [[require.resolve('@babel/preset-typescript'), { isTSX: true, allExtensions: true }]],
    plugins: [
      [
        require.resolve('babel-plugin-react-compiler'),
        {
          target: '19',
          logger: {
            logEvent(_file, event) {
              if (event.kind === 'CompileSuccess') outcomes.push('ok');
              else if (event.kind === 'CompileError') outcomes.push(event.detail.reason);
            },
          },
        },
      ],
    ],
  });
  return outcomes;
}

const IMPORTS = `import { useState } from 'react';
import { Button, toElement, useLatest } from '@oxy.so/bloom-language';
import { Mutation$$init, Mutation$start } from './Data.bloom';
`;

/** A like button whose mutation reports with the current label (mc8's hazard). */
const component = (refresh) => `${IMPORTS}
export function Like({ id, label, toast }) {
  const [like] = useState(() => Mutation$$init([], undefined, () => toast(label), undefined, undefined, (i) => i));
  ${refresh}
  return toElement(Button(label).onPress(() => Mutation$start(like, id)));
}
`;

test("a field written in render on useState's value costs the component its memoization", () => {
  const outcomes = reactCompiled(component('like.onSuccess = () => toast(label);'), 'like.tsx');
  assert.deepEqual(outcomes, ['This value cannot be modified']);
});

test('the same refresh through useLatest compiles', () => {
  const outcomes = reactCompiled(
    component('useLatest(like, { onSuccess: () => toast(label) });'),
    'like.tsx',
  );
  assert.deepEqual(outcomes, ['ok']);
});

const LIKE = `func toast(_ s: String) {}

public struct LikeButton: View {
  let id: String
  let label: String
  @State private var like = Mutation(key: ["like"], onSuccess: { _, _ in toast(label) }) { (id: String) in
    id.count > 0
  }
  var body: some View {
    Button(label) { like.start(id) }
  }
}
`;

test("bloomc's view with a refreshed @State passes the React Compiler with no error", () => {
  const root = path.join(__dirname, 'packages', 'state-refresh');
  const filename = path.join(root, 'Sources', 'App', 'Like.bloom');
  const { code } = compileBloomModule(LIKE, filename, { root });
  assert.match(code, /useLatest\(like, \{ onSuccess: /);
  const outcomes = reactCompiled(code, `${filename}.ts`);
  assert.ok(
    outcomes.every((o) => o === 'ok'),
    outcomes.join('\n'),
  );
});
