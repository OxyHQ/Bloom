/**
 * Swift's operator functions: `a + b`, `a - b`, `a * k`, `-a`, `+=` (through `+`) and `<` call the
 * type's `static func`s.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type Point = { x: number; y: number };

const m = require('./packages/format-app/Sources/App/Operators.bloom') as {
  operatorsWalk: (steps: Point[]) => [Point, Point, boolean];
};

it("calls a type's operator functions", () => {
  const [at, mirrored, past] = m.operatorsWalk([
    { x: 1, y: 2 },
    { x: 3, y: -1 },
  ]);
  expect(at).toEqual({ x: 4, y: 1 });
  expect(mirrored).toEqual({ x: -9, y: -2 });
  expect(past).toBe(true);
});
