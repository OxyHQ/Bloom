// Installed-package smoke test. Run inside the empty consumer used by the platform matrix.
// Its only dependencies are the two tarballs installed with lifecycle scripts disabled.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const compiler = '@oxy.so/bloom-language-compiler';
const [platform, sdk, native] = process.argv.slice(2);
if (!platform || !sdk || !native || existsSync('package.json'))
  throw new Error(
    'run verify-sdk.mjs <platform> <compiler.tgz> <platform.tgz> in an empty directory',
  );
// A direct dependency on the platform tarball would still allow Bun to resolve
// the compiler's own optional dependency from the registry at this same version.
writeFileSync(
  'package.json',
  JSON.stringify({
    name: 'sdk-consumer',
    private: true,
    dependencies: { [compiler]: sdk },
    overrides: { [`${compiler}-${platform}`]: native },
  }),
);
execFileSync('bun', ['install', '--ignore-scripts'], { stdio: 'inherit' });
const installed = createRequire(resolve('package.json'));
assert.equal(
  installed(`${compiler}/package.json`).version,
  installed(`${compiler}-${platform}/package.json`).version,
);
assert.equal(
  execFileSync('bun', ['run', 'bloom', '--version'], { encoding: 'utf8' }).trim(),
  `bloom ${installed(`${compiler}/package.json`).version}`,
);
assert.ok(installed(`${compiler}/compatibility.json`).releases);
for (const path of ['ui', 'ui/social'])
  assert.ok(existsSync(installed.resolve(`${compiler}/${path}/Package.bloom`)));

mkdirSync('Sources/Reader', { recursive: true });
writeFileSync(
  'Package.bloom',
  `let package = Package(
  name: "Reader",
  platforms: [.android(26), .web],
  dependencies: [
    .package("BloomUI", path: "node_modules/@oxy.so/bloom-language-compiler/ui"),
    .package("BloomSocial", path: "node_modules/@oxy.so/bloom-language-compiler/ui/social"),
  ],
  targets: [.app("Reader", dependencies: ["BloomUI", "BloomSocial"])]
)
`,
);
writeFileSync(
  'Sources/Reader/App.bloom',
  `import MediaParts
import PostParts

public struct App: View {
  var body: some View {
    MediaStrip(inset: THREAD_LINE_WIDTH) { Text("Bloom SDK") }
  }
}
`,
);
const bloom = (...args) => execFileSync('bun', ['run', 'bloom', ...args], { stdio: 'inherit' });
bloom('check', '--platform', 'web,android');
bloom('build', 'web');
assert.match(readFileSync('.bloom/dist/web/index.html', 'utf8'), /entry\.js/);
bloom('build', 'android', '--generate');
assert.ok(existsSync('.bloom/native/android/app/src/main/kotlin/so/oxy/bloom/ui/Views.kt'));
