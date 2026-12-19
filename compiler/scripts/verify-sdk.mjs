// Installed-package smoke test. Run inside the empty consumer used by the platform matrix.
// Its only dependencies are the two tarballs installed with lifecycle scripts disabled.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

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
// BloomUI's test targets declare themselves in Tests/<Name>/Module.bloom: its manifest reads that directory.
assert.ok(existsSync(join(dirname(installed.resolve(`${compiler}/ui/Package.bloom`)), 'Tests')));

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

// A folder-based application's target is the project root. It must not own the
// installed Sidebar sources, whose alignment and modes live in a sibling file.
unlinkSync('Package.bloom');
unlinkSync('Sources/Reader/App.bloom');
mkdirSync('app');
writeFileSync(
  'bloom.json',
  JSON.stringify({
    name: 'Reader',
    app: { id: 'so.example.reader', platforms: { web: true, android: 26 } },
    dependencies: { BloomUI: { path: 'node_modules/@oxy.so/bloom-language-compiler/ui' } },
  }),
);
writeFileSync(
  'app/index.bloom',
  `import Sidebar

struct HomeScreen: View {
  var body: some View {
    Sidebar(state: SidebarState(), contentAlignment: .top, modesPresentation: .toggle)
  }
}
`,
);
bloom('check', '--platform', 'web');
bloom('build', 'web', '--renderer', 'dom');
bloom('build', 'android', '--generate');
