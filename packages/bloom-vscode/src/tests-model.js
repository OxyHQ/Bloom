// The tests of a package (`test("name") { … }` in its `*.test.bloom` files) and what `bloom test`
// (Bun underneath) says of a run, apart from VS Code so Node can test it.

/** The tests a file declares: `[{ name, line }]` (0-based line of `test(`). */
function discoverTests(text) {
  const out = [];
  const pattern = /(^|\n)([ \t]*)test\(\s*"((?:[^"\\]|\\.)*)"/g;
  for (let found = pattern.exec(text); found; found = pattern.exec(text)) {
    const at = found.index + found[1].length;
    const line = text.slice(0, at).split('\n').length - 1;
    out.push({ name: JSON.parse(`"${found[3]}"`), line });
  }
  return out;
}

/** A name as Bun's `--test-name-pattern` (a regular expression) takes it: that test alone. */
function testFilter(name) {
  return `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
}

/**
 * What a run printed: each failed test's message (the `error:` and the lines up to its `(fail)`
 * line), each test Bun reports passed, the counts, and whether the package failed to check before
 * any test ran (`checked … (N errors`).
 */
function parseRun(output) {
  const lines = output.replace(/\r/g, '').split('\n');
  const failed = new Map();
  const passed = new Set();
  const durations = new Map();
  let block = [];
  for (const line of lines) {
    const result = /^\((pass|fail|skip|todo)\) (.*?)(?: \[([\d.]+)ms\])?$/.exec(line);
    if (result) {
      const [, kind, fullName, ms] = result;
      // Bun names a test inside a `describe` `group > name`: the test is the last.
      const name = fullName.split(' > ').at(-1);
      if (ms) durations.set(name, Number(ms));
      if (kind === 'fail') {
        const from = block.findIndex((l) => /^\s*error:/.test(l));
        failed.set(name, (from >= 0 ? block.slice(from) : block).join('\n').trim());
      } else if (kind === 'pass') passed.add(name);
      block = [];
      continue;
    }
    block.push(line);
  }
  const count = (word) => Number(new RegExp(`^\\s*(\\d+) ${word}$`, 'm').exec(output)?.[1] ?? 0);
  const checked = /checked .* \((\d+) errors?/.exec(output);
  return {
    failed,
    passed,
    durations,
    pass: count('pass'),
    fail: count('fail'),
    checkFailed: checked ? Number(checked[1]) > 0 : false,
  };
}

module.exports = { discoverTests, parseRun, testFilter };
