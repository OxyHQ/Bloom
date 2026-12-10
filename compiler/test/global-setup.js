// Writes each test package's standard library (`<package>/.bloom/std/Bloom`) once, before Jest starts its workers. Each worker
// writes it on its first compile, and a fresh checkout has only part of it committed: a worker could type-check `runtime.ts` while
// another was still writing the `text.ts` it imports, and the suite failed to run (seen on a clean tree, CI's every run).
const fs = require('node:fs');
const path = require('node:path');

module.exports = async () => {
  const native = require('../js/native');
  const packages = path.join(__dirname, 'packages');
  for (const name of fs.readdirSync(packages)) {
    const sources = path.join(packages, name, 'Sources');
    if (!fs.existsSync(sources)) continue;
    const file = fs
      .readdirSync(sources, { recursive: true })
      .map((f) => path.join(sources, String(f)))
      .find((f) => f.endsWith('.bloom'));
    // Compiling one file of the package writes its standard library (`stdlib::ensure`); its diagnostics are the tests' to read.
    if (file) native.compileBloom(fs.readFileSync(file, 'utf8'), file, {});
  }
};
