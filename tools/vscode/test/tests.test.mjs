// node --test test/: the tests the Test Explorer finds and what it reads of a `bloom test` run
// (src/tests-model.js), and, with BLOOMC (a built `bloom`) and Bun, a real run.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { discoverTests, parseRun, testFilter } = require('../src/tests-model.js');

const TESTS = `import Greeting

test("greets by name") {
  #expect(greeting(name: "Ada") == "Hello, Ada!")
}

test("fails \\"on purpose\\"") {
  #expect(greeting(name: "A") == "Hi")
}
`;

test('a file’s tests, by name and line', () => {
  assert.deepEqual(discoverTests(TESTS), [
    { name: 'greets by name', line: 2 },
    { name: 'fails "on purpose"', line: 6 },
  ]);
  assert.equal(testFilter('a (b) c?'), '^a \\(b\\) c\\?$');
});

const RUN = `bloom: checked 3 of 3 files in 2 of 2 modules (0 errors, 0 warnings) in 2146 ms
bun test v1.4.3 (c6da4a4d3)

package.test.ts:
12 |     throw new Error(...);
                   ^
error: #expect(greeting(name: "A") == "Hi") failed: 'Hello, A!' is not 'Hi'
      at __test1 (/p/.bloom/test/1/lib/greeting/Greeting.test.bloom.ts:11:11)
(fail) fails "on purpose" [1.04ms]

 1 pass
 1 fail
Ran 2 tests across 1 file. [5.00ms]
`;

test('a run’s failures, with their messages, and its counts', () => {
  const result = parseRun(RUN);
  assert.deepEqual([...result.failed.keys()], ['fails "on purpose"']);
  assert.match(result.failed.get('fails "on purpose"'), /^error: #expect\(greeting/);
  assert.equal(result.durations.get('fails "on purpose"'), 1.04);
  assert.deepEqual([result.pass, result.fail, result.checkFailed], [1, 1, false]);
  assert.equal(parseRun('bloom: checked 3 of 3 files (2 errors, 0 warnings)').checkFailed, true);
});

const bun = spawnSync('bun', ['--version']).status === 0;

test('bloom test: a real run is read as its tests passed and failed', {
  skip: (!process.env.BLOOMC && 'BLOOMC is not set') || (!bun && 'no bun'),
  timeout: 180_000,
}, (t) => {
  const root = mkdtempSync(join(tmpdir(), 'bloom-vscode-tests-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'lib', 'greeting'), { recursive: true });
  writeFileSync(join(root, 'bloom.json'), '{ "name": "Lib" }\n');
  writeFileSync(
    join(root, 'lib', 'greeting', 'Greeting.bloom'),
    'public func greeting(name: String) -> String {\n  "Hello, \\(name)!"\n}\n',
  );
  writeFileSync(join(root, 'lib', 'greeting', 'Greeting.test.bloom'), TESTS);
  const all = spawnSync(process.env.BLOOMC, ['test'], { cwd: root, encoding: 'utf8' });
  const result = parseRun(all.stdout + all.stderr);
  assert.notEqual(all.status, 0);
  assert.deepEqual([...result.failed.keys()], ['fails "on purpose"'], all.stdout + all.stderr);
  assert.deepEqual([result.pass, result.fail], [1, 1]);
  // One test, by its name.
  const one = spawnSync(process.env.BLOOMC, ['test', testFilter('greets by name')], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(one.status, 0, one.stdout + one.stderr);
  assert.equal(parseRun(one.stdout + one.stderr).fail, 0);
});
