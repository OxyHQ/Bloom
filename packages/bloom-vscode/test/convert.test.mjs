// node --test test/: Convert to Bloom (src/convert-model.js): the module the codemod reads, the
// codemod found, `bloom migrate`'s answer, and, with BLOOMC, Bun and this checkout's codemod, a
// real conversion of NativeWind JSX to `.bloom`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  codemodCommand,
  convertInput,
  languageDir,
  migrateOutput,
} = require('../src/convert-model.js');

const FILE = `import { Pressable, Text } from 'react-native';
import { useState } from 'react';

export function Card({ title, count, open }: { title: string; count: number; open: () => void }) {
  return (
    <Pressable onPress={open} className="flex-row items-center gap-3 px-4 py-3">
      <Text className="text-sm text-muted-foreground">{count} likes</Text>
      <Text className="font-semibold">{title}</Text>
    </Pressable>
  );
}
`;

test('a selection is converted with the file’s imports; JSX alone becomes a component', () => {
  const jsx = '<Text className="font-semibold">Hi</Text>';
  const module = convertInput(FILE, jsx);
  assert.match(
    module,
    /^import \{ Pressable, Text \} from 'react-native';\nimport \{ useState \} from 'react';/,
  );
  assert.match(module, /export function Converted\(\) \{\n {2}return \(\n<Text/);
  const component = FILE.slice(FILE.indexOf('export function'));
  assert.ok(convertInput(FILE, component).includes(component.trim()));
  assert.equal(convertInput(FILE, ''), FILE);
});

test('the codemod is the setting’s, the workspace’s install, or a checkout’s', () => {
  assert.deepEqual(codemodCommand({ setting: '/c/lib/cli.js', folders: [] }), {
    command: 'node',
    args: ['/c/lib/cli.js'],
  });
  const checkout = '/w/Bloom/packages/bloom-language-codemod/src/cli.ts';
  assert.deepEqual(
    codemodCommand({ folders: ['/w/Bloom/apps/x'], exists: (f) => f === checkout }),
    {
      command: 'bun',
      args: [checkout],
    },
  );
  assert.equal(codemodCommand({ folders: ['/nowhere'], exists: () => false }), undefined);
});

test('bloom migrate’s answer: the Bloom, its status and why', () => {
  const migrated = migrateOutput(
    '// ===== app/Card.tsx (migrated)\npublic struct Card: View {\n}\n\napp/Card.tsx: migrated\n',
  );
  assert.deepEqual(migrated, {
    bloom: 'public struct Card: View {\n}\n',
    status: 'migrated',
    reason: 'migrated',
  });
  const refused = migrateOutput(
    '// ===== app/X.tsx (refused)\ndraft\napp/X.tsx: refused: a try/catch around two awaits\n',
  );
  assert.equal(refused.status, 'refused');
  assert.equal(refused.reason, 'refused: a try/catch around two awaits');
});

const CODEMOD = join(import.meta.dirname, '..', '..', 'bloom-language-codemod', 'src', 'cli.ts');
const bun = spawnSync('bun', ['--version']).status === 0;

test('NativeWind JSX becomes Bloom through the codemod and bloom migrate', {
  skip:
    (!process.env.BLOOMC && 'BLOOMC is not set') ||
    (!bun && 'no bun') ||
    (!existsSync(CODEMOD) && 'no codemod checkout'),
  timeout: 120_000,
}, (t) => {
  const work = mkdtempSync(join(tmpdir(), 'bloom-vscode-convert-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  mkdirSync(join(work, 'app'));
  writeFileSync(join(work, 'app', 'Converted.tsx'), convertInput(FILE, ''));
  const language = languageDir([CODEMOD]);
  assert.ok(language, 'the language beside the codemod');
  mkdirSync(join(work, 'node_modules', '@oxy.so'), { recursive: true });
  symlinkSync(language, join(work, 'node_modules', '@oxy.so', 'bloom-language'), 'dir');
  let codemod = spawnSync('bun', [CODEMOD, work, '--out', join(work, 'out')], { encoding: 'utf8' });
  // A checkout whose language moved past the codemod's pin: as the extension does, convert anyway.
  if (codemod.status !== 0 && codemod.stderr.includes('speaks another vocabulary'))
    codemod = spawnSync(
      'bun',
      [CODEMOD, work, '--out', join(work, 'out'), '--allow-vocabulary-mismatch'],
      {
        encoding: 'utf8',
      },
    );
  assert.equal(codemod.status, 0, codemod.stderr);
  const converted = join(work, 'out', 'files', 'app', 'Converted.tsx');
  const migrate = spawnSync(process.env.BLOOMC, ['migrate', '--print', converted], {
    encoding: 'utf8',
  });
  const result = migrateOutput(migrate.stdout + migrate.stderr);
  assert.equal(result.status, 'migrated', migrate.stdout + migrate.stderr);
  assert.match(result.bloom, /public struct Card: View \{/);
  assert.match(result.bloom, /\.padding\(\.horizontal, \.lg\)/);
});
