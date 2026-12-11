import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The paint engine is the runtime's own file, bundled once from the React kit and edited in place. It carried a copy of React (22 KB) and
// the kit's contexts, which nothing of the DOM read, on every page; the build fails a bundle that holds one (`dom.rs`' REACT_ELEMENT).
it('the paint engine carries no React', () => {
  // Its code, not its comments (which say why it has none).
  const engine = readFileSync(join(__dirname, '../paint-engine.generated.js'), 'utf8').replace(
    /^\s*\/\/.*$/gm,
    '',
  );
  expect(engine).not.toMatch(/react/i);
  expect(engine).not.toContain('createContext');
});
