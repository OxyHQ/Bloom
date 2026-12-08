// Slice 3 (the colour policy, chart colours, a seed's canonical tokens and the JS theme's colours)
// of the colour engine written in Bloom, compiled to TypeScript by bloomc, held to
// goldens/seed-tokens-golden.txt (written by the TypeScript engine).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { seedThemeColors, seedTokens } from '../Sources/ColorEngine/SeedTheme.bloom';

const GOLDENS = join(__dirname, 'goldens');

type Options = Parameters<typeof seedTokens>[0];

function seedGolden() {
  const [tokenHeader, colorHeader, ...rest] = readFileSync(
    join(GOLDENS, 'seed-tokens-golden.txt'),
    'utf8',
  )
    .split('\n')
    .filter((line) => line.trim() !== '');
  const tokenNames = (tokenHeader as string).split('\t').slice(1);
  const colorNames = (colorHeader as string).split('\t').slice(1);
  const lines = rest.map((line) => {
    const f = line.split('\t');
    const options = {
      seed: f[0],
      isDark: f[1] === 'dark',
      contrastLevel: Number(f[3]),
      ...(f[2] !== '-' ? { variant: f[2] } : {}),
      ...(f[4] !== '-' ? { secondarySeed: f[4] } : {}),
      ...(f[5] !== '-' ? { tertiarySeed: f[5] } : {}),
    } as unknown as Options;
    return {
      key: f.slice(0, 6).join(' '),
      options,
      tokens: f.slice(6, 6 + tokenNames.length),
      colors: f.slice(6 + tokenNames.length),
    };
  });
  return { tokenNames, colorNames, lines };
}

describe('the colour engine in Bloom, slice 3, on the TypeScript backend', () => {
  const { tokenNames, colorNames, lines } = seedGolden();

  test('every token and theme colour of the seed golden', () => {
    let checked = 0;
    const differences: string[] = [];
    for (const line of lines) {
      const tokens = seedTokens(line.options);
      expect(Object.keys(tokens)).toEqual(tokenNames);
      tokenNames.forEach((name, i) => {
        checked++;
        if (tokens[name] !== line.tokens[i])
          differences.push(`${line.key} ${name}: golden ${line.tokens[i]}, Bloom ${tokens[name]}`);
      });
      const colors = seedThemeColors(line.options);
      expect(colors.map(([name]) => name)).toEqual(colorNames);
      colors.forEach(([name, value], i) => {
        checked++;
        if (value !== line.colors[i])
          differences.push(`${line.key} colors.${name}: golden ${line.colors[i]}, Bloom ${value}`);
      });
    }
    console.log(
      `slice 3 (TS backend): ${lines.length} seeds, ${checked - differences.length} of ${checked} tokens and colours identical`,
    );
    expect(differences.slice(0, 20)).toEqual([]);
    expect(checked).toBe(lines.length * (tokenNames.length + colorNames.length));
  });

});
