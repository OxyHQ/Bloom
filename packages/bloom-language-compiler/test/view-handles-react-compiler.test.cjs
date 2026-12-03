// node --test test/view-handles-react-compiler.test.cjs: a view's handle (its `public func`s, or a
// ref it forwards) is React's `forwardRef` + `useImperativeHandle` on TS (`handleView`). The
// React Compiler (babel-plugin-react-compiler 1.0.0, what Expo runs on every file) compiles that
// shape, written by hand or by bloomc, with no error: the handle is filled in an effect, and a
// forwarded ref is only passed on, never read while drawing.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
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

const IMPORTS = `import { useImperativeHandle, useState } from 'react';
import { Text, TextField, VStack, handleView } from '@oxy.so/bloom-language';
`;

/**
 * The shape bloomc emits, written by hand with the compiler's directive opting each body in. (A
 * caller whose chain takes a ref is `react-compiler.test.cjs`'s case: bloomc's own `Form` below.)
 */
const WRITTEN = `${IMPORTS}
export const Field = handleView(function Field(props, $ref) {
  "use memo";
  const [text, setText] = useState('');
  const clear = () => setText('');
  useImperativeHandle($ref, () => ({ clear }), [clear]);
  return TextField([text, setText], props.label);
});
export const LabeledField = handleView(function LabeledField(props, $ref) {
  "use memo";
  const field = $ref;
  return VStack(Text(props.label), Field({ label: props.label }).ref(field));
});
`;

test('a handle view and a forwarding view compile, as written', () => {
  assert.deepEqual(reactCompiled(WRITTEN, 'handles.tsx'), ['ok', 'ok']);
});

const APP = path.join(__dirname, 'packages', 'view-handles');

for (const file of ['Field', 'LabeledField', 'Form']) {
  test(`bloomc's ${file} passes the React Compiler with no error`, () => {
    const filename = path.join(APP, 'Sources', 'App', `${file}.bloom`);
    const { code } = compileBloomModule(fs.readFileSync(filename, 'utf8'), filename, { root: APP });
    if (file === 'Field')
      assert.match(code, /useImperativeHandle\(\$ref, \(\) => \(\{ clear, reveal \}\)/);
    if (file === 'LabeledField') assert.match(code, /const field = \$ref;/);
    const outcomes = reactCompiled(code, `${filename}.ts`);
    assert.ok(
      outcomes.every((o) => o === 'ok'),
      outcomes.join('\n'),
    );
  });
}
