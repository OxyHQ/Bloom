// node --test test/: src/devlog.js against a real `bloom dev web` (BLOOMC, a built `bloom`; skipped
// without one): the ready line, the page's root, a compile problem on the live channel at its file,
// and a page error the page forwards, placed at its view.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const devlog = require('../src/devlog.js');
const BLOOMC = process.env.BLOOMC;

const get = (url) =>
  new Promise((resolve, reject) =>
    http
      .get(url, (response) => {
        let body = '';
        response.on('data', (chunk) => {
          body += chunk;
        });
        response.on('end', () => resolve({ status: response.statusCode, body }));
      })
      .on('error', reject),
  );

const HOME = `struct HomeScreen: View {
  var body: some View {
    Text("Home").padding(.md)
  }
}
`;

test('bloom dev web: address, root, problems at their files, page errors at their views', {
  skip: !BLOOMC && 'BLOOMC is not set',
  timeout: 120_000,
}, async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'bloom-vscode-dev-')));
  mkdirSync(join(root, 'app'));
  writeFileSync(
    join(root, 'bloom.json'),
    '{ "name": "Dev", "app": { "id": "so.example.dev", "platforms": { "web": true } } }\n',
  );
  writeFileSync(join(root, 'app', 'index.bloom'), HOME);
  const port = 47000 + Math.floor(Math.random() * 900);
  const child = spawn(BLOOMC, ['dev', 'web', '--port', String(port)], { cwd: root });
  t.after(() => {
    child.kill();
    rmSync(root, { recursive: true, force: true });
  });
  const pageErrors = [];
  const errors = new devlog.PageErrors((kind, text) => pageErrors.push({ kind, text }));
  child.stderr.setEncoding('utf8').on('data', (chunk) => errors.push(chunk));
  const url = await new Promise((resolve, reject) => {
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      const found = chunk.split('\n').map(devlog.pageAddress).find(Boolean);
      if (found) resolve(found);
    });
    child.on('exit', (code) => reject(new Error(`bloom dev web exited ${code}`)));
  });
  assert.equal(url, `http://localhost:${port}/`);
  const info = JSON.parse((await get(new URL('/@dev/info', url))).body);
  assert.equal(info.root, root);

  // A mistake saved: the live channel's `error` carries it, at app/index.bloom's line.
  const events = [];
  let onEvent;
  const channel = new devlog.Events((event) => {
    events.push(event);
    onEvent?.();
  });
  const request = http.get(new URL('/@dev/events', url), (response) =>
    response.setEncoding('utf8').on('data', (chunk) => channel.push(chunk)),
  );
  t.after(() => request.destroy());
  const until = (type) =>
    new Promise((resolve) => {
      onEvent = () =>
        events.some((e) => e.type === type) && resolve(events.find((e) => e.type === type));
      onEvent();
    });
  await until('hello');
  writeFileSync(
    join(root, 'app', 'index.bloom'),
    HOME.replace('Text("Home")', 'Text(missingName)'),
  );
  const error = await until('error');
  const [problem] = devlog.problemDiagnostics(info.root, error.problems, join(root, 'bloom.json'));
  assert.equal(problem.file, join(root, 'app', 'index.bloom'));
  assert.equal(problem.range.start.line, 2);

  // The page's error, as the page sends it (`dom/dev/client.ts`).
  const stack = `error: boom\n    at HomeScreen (${url}@m/app/index.bloom?v=1:3:4)`;
  assert.equal((await get(new URL(`/@dev/log?${encodeURIComponent(stack)}`, url))).status, 204);
  for (let i = 0; i < 50 && pageErrors.length === 0; i++)
    await new Promise((r) => setTimeout(r, 50));
  assert.equal(pageErrors[0]?.kind, 'error');
  assert.deepEqual(devlog.pageErrorPlace(info.root, pageErrors[0].text), {
    file: join(root, 'app', 'index.bloom'),
    line: 0,
  });
});
