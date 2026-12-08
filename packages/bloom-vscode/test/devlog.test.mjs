// node --test test/: what the extension reads of `bloom dev web` (src/devlog.js).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  Events,
  PageErrors,
  pageAddress,
  pageErrorPlace,
  problemDiagnostics,
} = require('../src/devlog.js');

test('the page’s address is read from the server’s ready line', () => {
  assert.equal(
    pageAddress(
      'bloom dev: the page is at http://localhost:8082/  (Alt+Shift+I: inspector, Alt+click: open the source)',
    ),
    'http://localhost:8082/',
  );
  assert.equal(pageAddress('bloom dev: compiling Demo for the web...'), undefined);
});

test('a page error is its line and the stack under it, until the next line of the server’s', () => {
  const seen = [];
  const errors = new PageErrors((kind, text) => seen.push([kind, text]));
  errors.push(
    'bloom dev: page error: x is not a function\n    at Chat (http://localhost:8081/@m/components/chat/Chat.bloom?v=3:12:9)\n',
  );
  errors.push('bloom dev: 1 module(s) to update, compiled in 4 ms\n');
  errors.push('bloom dev: page console.error: half a line');
  errors.push(' and the rest\n');
  assert.deepEqual(seen, [
    [
      'error',
      'x is not a function\n    at Chat (http://localhost:8081/@m/components/chat/Chat.bloom?v=3:12:9)',
    ],
    ['console.error', 'half a line and the rest'],
  ]);
});

test('the live channel’s events and their problems, at their files', () => {
  const seen = [];
  const events = new Events((event) => seen.push(event));
  events.push('data: {"type":"hello","rev":1,"problems":[]}\n\n: ping\n\ndata: {"type":"err');
  events.push(
    'or","rev":2,"problems":[{"file":"app/index.bloom","line":3,"column":5,"code":"B0202","message":"no `x`"}]}\n\n',
  );
  assert.deepEqual(
    seen.map((e) => e.type),
    ['hello', 'error'],
  );
  assert.deepEqual(problemDiagnostics('/p', seen[1].problems, '/p/bloom.json'), [
    {
      file: '/p/app/index.bloom',
      range: { start: { line: 2, character: 4 }, end: { line: 2, character: 5 } },
      code: 'B0202',
      message: 'no `x`',
    },
  ]);
  assert.equal(
    problemDiagnostics('/p', [{ file: '', message: 'manifest' }], '/p/bloom.json')[0].file,
    '/p/bloom.json',
  );
});

test('a page error is placed at the declaration of the function its stack names', () => {
  const sources = {
    '/p/components/chat/Chat.bloom':
      'import Kit\n\nstruct Chat: View {\n  var body: some View { Text("a") }\n}\n',
  };
  const read = (file) => {
    if (!(file in sources)) throw new Error('no file');
    return sources[file];
  };
  const stack =
    'TypeError: x is undefined\n    at $devView (http://localhost:8081/@m/@dev/dev.ts?v=1:3:1)\n    at Chat$dom (http://localhost:8081/@m/components/chat/Chat.bloom?v=3:40:12)';
  assert.deepEqual(pageErrorPlace('/p', stack, read), {
    file: '/p/components/chat/Chat.bloom',
    line: 2,
  });
  assert.equal(pageErrorPlace('/p', 'no stack', read), undefined);
});
