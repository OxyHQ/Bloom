// node --test test/module-manifest-cache.test.cjs: a package whose modules are declared beside
// their files (`.modules(in: "Sources")`, `Sources/<Name>/Module.bloom`). A `.bloom` module's
// cached transform follows every `Module.bloom`: Jest's cache key and Metro's dependency
// manifest (`compileBloomModule(…).dependencies`) hold each one's content.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createTransformer } = require('../js/jest');
const { compileBloomModule } = require('../js/compile');

const PACKAGE = `let package = Package(
  name: "Demo",
  targets: [
    .app("Demo", path: "App", dependencies: .everyModule),
    .modules(in: "Sources"),
  ]
)
`;
const FIRST = `import Posts

public func first(_ posts: [Post]) -> String {
  posts.first?.title ?? ""
}
`;

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bloom-module-manifests-'));
  const files = {
    'tsconfig.json': '{ "compilerOptions": { "strict": true } }\n',
    'Package.bloom': PACKAGE,
    'Sources/Posts/Module.bloom': 'let module = Module()\n',
    'Sources/Posts/Post.bloom': 'public struct Post {\n  public let title: String\n}\n',
    'Sources/Feed/Module.bloom': 'let module = Module(dependencies: ["Posts"])\n',
    'Sources/Feed/First.bloom': FIRST,
  };
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  return dir;
}

test("a module's cache key changes with every Module.bloom of its package", (t) => {
  const dir = project();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const transformer = createTransformer({
    upstream: [require.resolve('./support/echo-transformer.cjs'), {}],
  });
  const first = path.join(dir, 'Sources/Feed/First.bloom');
  const options = { config: { rootDir: dir } };
  const key = () => transformer.getCacheKey(FIRST, first, options);
  const before = key();
  assert.equal(key(), before, 'nothing changed');
  fs.writeFileSync(
    path.join(dir, 'Sources/Posts/Module.bloom'),
    'let module = Module(native: .island)\n',
  );
  const posts = key();
  assert.notEqual(posts, before, "another module's Module.bloom changed");
  fs.writeFileSync(
    path.join(dir, 'Sources/Feed/Module.bloom'),
    'let module = Module(dependencies: ["Posts"], native: .island)\n',
  );
  assert.notEqual(key(), posts, 'its own Module.bloom changed');
});

test("Metro's dependency manifest holds every Module.bloom", (t) => {
  const dir = project();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const first = path.join(dir, 'Sources/Feed/First.bloom');
  const { dependencies } = compileBloomModule(FIRST, first, { root: dir });
  const read = dependencies.map((file) => path.relative(dir, path.resolve(file)));
  for (const file of ['Package.bloom', 'Sources/Feed/Module.bloom', 'Sources/Posts/Module.bloom']) {
    assert.ok(read.includes(file), `${file}: ${read.join(', ')}`);
  }
});
