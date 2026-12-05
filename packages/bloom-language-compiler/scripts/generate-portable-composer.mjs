// Compile shared Bloom controls into the three standalone SDKs.
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const runtime = 'packages/bloom-language-compiler/crates/native/runtime';
const stage = await mkdtemp(join(tmpdir(), 'bloom-portable-composer-'));
const output = join(stage, 'emit');
const check = process.argv.includes('--check');
async function install(file, contents) {
  contents = contents.trimEnd() + '\n';
  if (check) {
    if ((await readFile(join(root, file), 'utf8')) !== contents)
      throw new Error(`Regenerate ${file}`);
  } else {
    await writeFile(join(root, file), contents);
  }
}
/**
 * Compile `source` as the module `Composer` and install its Kotlin, Swift and DOM TypeScript. `shared`
 * are the files of the same module it reads names from (`ComposerBar.bloom`'s sizes): each is installed
 * for the three backends too, beside it, as `{ source, file, stem }`.
 */
async function generate(source, file, stem, shared = []) {
  const banner = `// Generated from ${source} by generate-portable-composer.mjs.\n`;
  const module = join(stage, 'Sources/Composer');
  await mkdir(module, { recursive: true });
  await writeFile(join(module, `${file}.bloom`), await readFile(join(root, source)));
  for (const other of shared)
    await writeFile(join(module, `${other.file}.bloom`), await readFile(join(root, other.source)));
  await writeFile(
    join(stage, 'Package.bloom'),
    'let package = Package(name: "Portable", platforms: [.iOS(17), .android(26), .web], targets: [.module("Composer")])\n',
  );
  execFileSync(process.env.BLOOMC ?? 'bloomc', [
    'build',
    stage,
    '--lib',
    '--emit',
    'ts',
    '--renderer',
    'dom',
    '--platform',
    'web',
    '--out',
    output,
  ]);
  // A shared file's own generated copy, which the view's imports of it name.
  const siblings = (text) =>
    shared.reduce(
      (out, other) => out.replaceAll(`"./${other.file}.js"`, `"./${other.stem}.generated"`),
      text,
    );
  const dom = (text) =>
    siblings(text)
      .replaceAll('"@oxy.so/bloom-language/dom"', '"./index"')
      .replaceAll('"@oxy.so/bloom-language/dom/glyphs"', '"./glyphs.generated"');
  for (const [name, from, to] of [
    [file, source, stem],
    ...shared.map((o) => [o.file, o.source, o.stem]),
  ]) {
    const text = await readFile(join(output, `Sources/Composer/${name}.ts`), 'utf8');
    await install(
      `packages/bloom-language/src/dom/${to}.generated.ts`,
      `// Generated from ${from} by generate-portable-composer.mjs.\n` + dom(text),
    );
  }
  for (const target of ['kotlin-compose', 'swiftui']) {
    execFileSync(process.env.BLOOM_NATIVE ?? 'bloom-native', [
      'emit',
      stage,
      '--target',
      target,
      '--module',
      'Composer',
      '--library',
      '--out',
      output,
    ]);
  }
  for (const [name, from] of [[file, source], ...shared.map((o) => [o.file, o.source])]) {
    const header = `// Generated from ${from} by generate-portable-composer.mjs.\n`;
    const kotlin = await readFile(join(output, `bloom/portable/composer/${name}.kt`), 'utf8');
    await install(
      `${runtime}/android/so/oxy/bloom/ui/${name}.generated.kt`,
      header + kotlin.replace('package bloom.portable.composer', 'package so.oxy.bloom.ui'),
    );
    const swift = await readFile(join(output, `Sources/Composer/${name}.swift`), 'utf8');
    await install(
      `${runtime}/ios/Sources/BloomUI/Nodes/${name}.generated.swift`,
      header + swift.replace('import BloomUI\n', ''),
    );
  }
  await rm(module, { recursive: true });
}
try {
  await generate(
    'packages/bloom-ui/Sources/ChatComposer/PortableComposer.bloom',
    'PortableComposer',
    'portable-composer',
    [
      {
        source: 'packages/bloom-ui/Sources/ChatComposer/ComposerBar.bloom',
        file: 'ComposerBar',
        stem: 'composer-bar',
      },
    ],
  );
  await generate(
    'packages/bloom-ui/Sources/PowerSelector/PowerSelector.bloom',
    'PowerSelector',
    'power-selector',
  );
} finally {
  await rm(stage, { recursive: true, force: true });
}
