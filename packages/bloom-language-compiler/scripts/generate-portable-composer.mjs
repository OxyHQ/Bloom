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
async function generate(source, file, stem) {
  const banner = `// Generated from ${source} by generate-portable-composer.mjs.\n`;
  const module = join(stage, 'Sources/Composer');
  await mkdir(module, { recursive: true });
  await writeFile(join(module, `${file}.bloom`), await readFile(join(root, source)));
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
  const ts = await readFile(join(output, `Sources/Composer/${file}.ts`), 'utf8');
  await install(
    `packages/bloom-language/src/dom/${stem}.generated.ts`,
    banner +
      ts
        .replaceAll('"@oxy.so/bloom-language/dom"', '"./index"')
        .replaceAll('"@oxy.so/bloom-language/dom/glyphs"', '"./glyphs.generated"'),
  );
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
  const kotlin = await readFile(
    join(output, `bloom/portable/composer/${file}.kt`),
    'utf8',
  );
  await install(
    `${runtime}/android/so/oxy/bloom/ui/${file}.generated.kt`,
    banner + kotlin.replace('package bloom.portable.composer', 'package so.oxy.bloom.ui'),
  );
  const swift = await readFile(join(output, `Sources/Composer/${file}.swift`), 'utf8');
  await install(
    `${runtime}/ios/Sources/BloomUI/Nodes/${file}.generated.swift`,
    banner + swift.replace('import BloomUI\n', ''),
  );
  await rm(module, { recursive: true });
}
try {
  await generate('packages/bloom-ui/Sources/ChatComposer/PortableComposer.bloom', 'PortableComposer', 'portable-composer');
  await generate('packages/bloom-ui/Sources/PowerSelector/PowerSelector.bloom', 'PowerSelector', 'power-selector');
} finally {
  await rm(stage, { recursive: true, force: true });
}
