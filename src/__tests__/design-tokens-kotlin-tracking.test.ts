import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderBloomThemeKotlin } from '../../scripts/native-theme-kotlin';

const SPEC = join(__dirname, '..', '..', 'packages', 'bloom-language', 'spec', 'language.json');

describe("the native runtime's `.tracking()` tokens", () => {
  const kotlin = renderBloomThemeKotlin();
  const tracking: Record<string, number> = JSON.parse(readFileSync(SPEC, 'utf8')).scales.tracking;
  const object = kotlin.slice(kotlin.indexOf('object Tracking {'));
  const body = object.slice(0, object.indexOf('\n}'));

  it('carries every step of the spec, in em of the text size', () => {
    expect(body).toContain('val tight: TextUnit = (-0.025).em');
    expect(body).toContain('val wide: TextUnit = 0.025.em');
    // The Kotlin names the emitter writes (`token_name`): "-0.02em" is `_0_02em`.
    for (const [key, value] of Object.entries(tracking)) {
      if (key.startsWith('$')) continue;
      const name = key
        .replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase())
        .replace(/\./g, '_');
      const kotlinName = /^[0-9]/.test(name) ? `_${name}` : name;
      const em = value < 0 ? `(${value})` : `${value}`;
      expect(body).toContain(`val ${kotlinName}: TextUnit = ${em}.em`);
    }
  });

  it('gives every step a Kotlin name of its own', () => {
    const names = [...body.matchAll(/val (\w+): TextUnit/g)].map((m) => m[1]);
    expect(new Set(names).size).toBe(names.length);
  });
});
