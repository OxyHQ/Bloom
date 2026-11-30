// The environment a view hands what is inside it (`env.ts`).
import { deriveEnv, ROOT_ENV } from '../env';
import { VStack } from '../index';

describe('deriveEnv', () => {
  test('a stack hands down the value of its .disabled(), whichever was derived first', () => {
    const on = deriveEnv(ROOT_ENV, VStack().disabled(true).modifiers);
    const off = deriveEnv(ROOT_ENV, VStack().disabled(false).modifiers);
    expect(on.values.get('disabled')).toBe(true);
    expect(off.values.get('disabled')).toBe(false);
    // Interned: the same value again is the same environment.
    expect(deriveEnv(ROOT_ENV, VStack().disabled(true).modifiers)).toBe(on);
  });
});
