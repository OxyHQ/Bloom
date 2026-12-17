// node --test scripts/test-ship.mjs: scripts/ship.sh runs under any locale. It crashed with `upstream…: unbound variable` when it had to rebase:
// under a locale that is not UTF-8 bash reads the bytes of `…` after a bare `$upstream` as part of the name. Every shell script of the repository
// braces a variable that text follows, and ship.sh takes a UTF-8 locale itself.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = join(import.meta.dirname, '..');
const scripts = execFileSync('git', ['ls-files', '*.sh'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

test('no shell script has a bare variable followed by non-ASCII text', () => {
  const bad = [];
  for (const file of scripts) {
    readFileSync(join(root, file), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (/\$[A-Za-z_][A-Za-z0-9_]*[^\p{ASCII}]/u.test(line))
          bad.push(`${file}:${i + 1}: ${line.trim()}`);
      });
  }
  assert.deepEqual(bad, []);
});

test('ship.sh takes a UTF-8 locale and parses under a Latin-1 one', () => {
  const ship = join(root, 'scripts/ship.sh');
  assert.match(readFileSync(ship, 'utf8'), /export LC_ALL="\$utf8"/);
  const parsed = spawnSync('bash', ['-n', ship], {
    env: { ...process.env, LC_ALL: 'en_US.ISO8859-1' },
  });
  assert.equal(parsed.status, 0, String(parsed.stderr));
  const help = spawnSync('bash', [ship, '--help'], {
    env: { ...process.env, LC_ALL: 'en_US.ISO8859-1' },
    encoding: 'utf8',
  });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /merge queue/);
});

test("ship.sh names no repository: it is one file for every repository that ships this way (the remote's owner/name)", () => {
  const code = readFileSync(join(root, 'scripts/ship.sh'), 'utf8')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'));
  assert.deepEqual(
    code.filter((line) => /OxyHQ\//.test(line)),
    [],
  );
  const derive = spawnSync(
    'bash',
    [
      '-c',
      `sed -n '/^origin_repo=/p' "${join(root, 'scripts/ship.sh')}" | sed 's/^origin_repo=//' > /dev/null; for url in https://github.com/OxyHQ/Mention.git git@github.com:OxyHQ/Allo.git; do origin_url="$url"; eval "$(sed -n '/^origin_repo=/p' "${join(root, 'scripts/ship.sh')}")"; echo "$origin_repo"; done`,
    ],
    { encoding: 'utf8' },
  );
  assert.equal(derive.stdout, 'OxyHQ/Mention\nOxyHQ/Allo\n', derive.stderr);
});

// GitHub's proxy answers 504 now and then: a transient failure is retried (at most five times), any other fails at once, and
// `--wait` exits 0 only on a merge. A run once exited 0 after a "Gateway Timeout" with its pull request still open.
const retryBlock = () => {
  const text = readFileSync(join(root, 'scripts/ship.sh'), 'utf8');
  const block = /# --- retry[^\n]*\n([\s\S]*?)# --- end retry ---/.exec(text)?.[1];
  assert.ok(block, 'ship.sh keeps its retry block between the markers');
  return block;
};
const runRetry = (fake) =>
  spawnSync(
    'bash',
    [
      '-c',
      `set -euo pipefail; say() { echo "ship: $*" >&2; }; ${retryBlock()}
count_file=$(mktemp); echo 0 >"$count_file"
fake() { n=$(($(cat "$count_file") + 1)); echo "$n" >"$count_file"; ${fake}; }
status=0; retry fake || status=$?; echo "calls=$(cat "$count_file") status=$status"`,
    ],
    { encoding: 'utf8', env: { ...process.env, SHIP_RETRY_SECONDS: '0' } },
  );

test('a transient GitHub failure is retried, then succeeds', () => {
  const r = runRetry(
    'if [ "$n" -lt 3 ]; then echo "Post https://api.github.com/graphql: Gateway Timeout" >&2; return 1; fi; echo ok',
  );
  assert.match(r.stdout, /ok\ncalls=3 status=0/, r.stderr);
});

test('a transient failure that does not end fails after five tries', () => {
  const r = runRetry(
    'echo "fatal: unable to access: CONNECT tunnel failed, response 504" >&2; return 1',
  );
  assert.match(r.stdout, /calls=5 status=1/, r.stderr);
});

test('any other failure fails at once (a red pre-push hook is never pushed again)', () => {
  const r = runRetry(
    'echo "pre-push: 1 check(s) failed, nothing was pushed: Rust lint (timed out after 30 min)" >&2; return 1',
  );
  assert.match(r.stdout, /calls=1 status=1/, r.stderr);
});

test('--wait exits 0 only after a merge; a state it cannot read is exit 3', () => {
  const text = readFileSync(join(root, 'scripts/ship.sh'), 'utf8');
  const loop = text.slice(text.indexOf('deadline=$((SECONDS'));
  const exits = [...loop.matchAll(/exit (\d)/g)].map((m) => m[1]);
  assert.deepEqual(
    exits,
    ['3', '0', '1', '1', '2'],
    'the wait loop: unreadable state, merged, closed, dequeued, timeout',
  );
  assert.match(loop, /MERGED\)\s*\n\s*say[^\n]*\n[^\n]*\n\s*exit 0/);
});
