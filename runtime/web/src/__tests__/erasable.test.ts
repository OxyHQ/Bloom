// The DOM runtime is served as it is by `bloom dev web`, through an eraser of types that has no parameter properties (`constructor(private x)`: TypeScript's
// `erasableSyntaxOnly`): a runtime file that has one breaks the dev server and not the build. This is the guard.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(__dirname, '..');

test('no file of the DOM runtime has a constructor parameter property', () => {
  const offenders = readdirSync(dir)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.generated.ts'))
    .filter((name) =>
      /constructor\s*\([^)]*\b(private|public|protected|readonly)\s+\w+\s*[:?,)]/s.test(
        readFileSync(join(dir, name), 'utf8'),
      ),
    );
  expect(offenders).toEqual([]);
});
