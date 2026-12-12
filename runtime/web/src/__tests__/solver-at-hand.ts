// The runtime's tests draw a colour at once: the engine's solving is handed in, as a host that has it at hand does (`theme.ts`'
// `__bloomPaintSolver`). A test of how a page waits for it takes it away (`theme-solver.test.ts`).
(
  globalThis as { __bloomPaintSolver?: unknown }
).__bloomPaintSolver = require('../paint-engine/solve');
