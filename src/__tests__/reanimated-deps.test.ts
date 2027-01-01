import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Every Reanimated worklet hook names its dependencies.
 *
 * Without the worklets Babel plugin — Storybook's Vite build, and any web
 * consumer that doesn't run it — Reanimated has no closure to read: a
 * `useAnimatedStyle` with no array THROWS in dev ("was used without a dependency
 * array or Babel plugin"), and a shared value missing from ANY hook's array never
 * updates on web (the style freezes at its first frame). Native and jest both run
 * the plugin, so neither can see it.
 *
 * `scripts/reanimated-deps.mjs` computes each call's captured locals; this runs it
 * in check mode over `src`. Fix with `node scripts/reanimated-deps.mjs --write`.
 */
const ROOT = join(__dirname, '..', '..');

describe('reanimated dependency arrays', () => {
  it('keeps the web captures checked and the native dependency slot empty after an automatic fix', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bloom-mapper-'));
    const shared = join(dir, 'Card.ts');
    const web = join(dir, 'Card.web.ts');
    const source = (deps: string) =>
      `function useSlide(x, limit) { return useAnimatedStyle(() => ({ left: x.value * limit }), ${deps}); }`;
    const run = (action: '--check' | '--write', file: string) =>
      execFileSync('node', ['scripts/reanimated-deps.mjs', action, file], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: 'pipe',
      });
    try {
      writeFileSync(shared, source('[x, limit]'));
      expect(() => run('--check', shared)).toThrow();
      run('--write', shared);
      const guarded = readFileSync(shared, 'utf8');
      expect(guarded).toContain('import { IS_WEB }');
      expect(guarded).toContain('IS_WEB ? [x, limit] : undefined');
      expect(run('--check', shared)).toContain('0 problem(s)');
      expect(run('--write', shared)).toContain('fixed 0 call(s)');
      expect(readFileSync(shared, 'utf8')).toBe(guarded);

      writeFileSync(shared, guarded.replace('[x, limit]', '[x]'));
      expect(() => run('--check', shared)).toThrow();
      run('--write', shared);
      expect(readFileSync(shared, 'utf8')).toBe(guarded);
      writeFileSync(shared, guarded.replace(': undefined', ': [x, limit]'));
      expect(() => run('--check', shared)).toThrow();

      writeFileSync(web, source('[x]'));
      run('--write', web);
      expect(readFileSync(web, 'utf8')).toBe(source('[x, limit]'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('every worklet hook lists everything it captures', () => {
    let output = '';
    let failed = false;
    try {
      output = execFileSync('node', ['scripts/reanimated-deps.mjs', '--check', 'src'], {
        cwd: ROOT,
        encoding: 'utf8',
      });
    } catch (error) {
      failed = true;
      output = String((error as { stdout?: string }).stdout ?? error);
    }
    expect({ failed, output: failed ? output : '' }).toEqual({ failed: false, output: '' });
    // Vacuity floor: the checker ran and scanned something.
    expect(output).toMatch(/0 problem\(s\)/);
  });
});
