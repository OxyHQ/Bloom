import ts from 'typescript';

const { compileBloomModule } = require('../js/compile') as {
  compileBloomModule(source: string, filename: string, options: { dev: boolean }): { code: string };
};

const SOURCE = `
public func edited(_ alternate: Bool) -> [[Int]] {
  let fixed = [8]
  var rows: [Int] = []
  rows.append(1)
  let before = rows
  rows = alternate ? [2] : fixed + [3]
  rows.append(4)
  var nested = [[5]]
  nested.append(rows)
  return [fixed, before] + nested
}

final class Store {
  private var rows: [Int] = []
  func edited() -> [Int] {
    rows.append(6)
    rows = [7] + rows
    rows.append(8)
    return rows
  }
}
public func stored() -> [Int] { Store().edited() }
`;

it.each([true, false])('uses writable storage for in-place writes (dev = %s)', (dev) => {
  const { code } = compileBloomModule(SOURCE, 'owned-arrays.bloom', { dev });
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const api = {} as { edited(alternate: boolean): number[][]; stored(): number[] };
  new Function('exports', js)(api);

  const rows = api.edited(true);
  expect(rows).toEqual([[8], [1], [5], [2, 4]]);
  expect(api.edited(false)).toEqual([[8], [1], [5], [8, 3, 4]]);
  expect(api.stored()).toEqual([7, 6, 8]);
  // An ordinary let, a nested literal and the returned concatenation keep their dev guards.
  for (const value of [rows[0], rows[2], rows]) expect(Object.isFrozen(value)).toBe(dev);
});
