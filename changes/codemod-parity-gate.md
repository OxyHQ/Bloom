---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Added
---

- `bloom-parity` (`web-parity/parity.mjs`): the converted app against the original, element by element. It renders both web builds in the states of `cases.json` (routes, widths, themes, hover) from the same recorded network with a frozen clock, and fails when an element moves more than 1 px or changes a computed style. It writes a report per state, per component and per file, and the original beside the converted page with each deviating element framed. Elements the original does not draw twice the same are reported apart. A regression test (`node --test web-parity/__tests__/`) holds the pilot's three components in 15 states at 100%.
- `scripts/presentational.mjs` (which `.tsx` files are props-and-styles only, from the syntax tree), `scripts/conversion-manifest.mjs` (source, method and parity per file) and `scripts/stage2-causes.mjs` (why `bloom migrate` refuses, by lines).

### Fixed

- A file the codemod cannot read no longer stops the class pre-pass of the run; a `const` read of an inset with no initialiser no longer throws.
