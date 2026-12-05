// `bloom run`'s server (crates/bloomc/src/dom/serve.js): an address with no file behind it is the app's page, whatever it ends with. A handle with a
// dot (`/@john.doe`) is one; a page load of it gets index.html, and a missing asset a script asks for is still a 404.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const hasBun = spawnSync('bun', ['--version']).status === 0;

test('the app answers an address that ends like a file name', { skip: !hasBun }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bloom-serve-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(join(dir, 'app.js'), 'console.log(1)');
  const source = readFileSync(
    new URL('../crates/bloomc/src/dom/serve.js', import.meta.url),
    'utf8',
  );
  const port = 20000 + Math.floor(Math.random() * 20000);
  const server = spawn('bun', ['-e', source], {
    cwd: dir,
    env: { ...process.env, PORT: String(port) },
  });
  try {
    await new Promise((ready, fail) => {
      const timer = setTimeout(() => fail(new Error('the server did not start')), 15000);
      server.stdout.on('data', (d) => {
        if (String(d).includes('running')) {
          clearTimeout(timer);
          ready();
        }
      });
      server.on('error', fail);
    });
    const get = (path, accept = 'text/html') =>
      fetch(`http://127.0.0.1:${port}${path}`, { headers: { accept } });
    for (const path of [
      '/',
      '/@pepe',
      '/@john.doe',
      '/%40john.doe/details',
      '/c/42',
      '/user.name',
    ]) {
      const r = await get(path);
      assert.equal(r.status, 200, path);
      assert.match(await r.text(), /<title>app<\/title>/, path);
    }
    // A real file is itself; a script's missing asset is a 404.
    assert.equal(await (await get('/app.js', '*/*')).text(), 'console.log(1)');
    assert.equal((await get('/missing.js', '*/*')).status, 404);
    assert.equal((await get('/missing.png', 'image/*')).status, 404);
  } finally {
    server.kill();
  }
});
