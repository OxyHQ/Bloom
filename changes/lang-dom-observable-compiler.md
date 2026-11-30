---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws a view that reads an `@Observable` model (this was B0961). This
  covers a model held in `@State`, given as a prop, or held in a member, and Bloom Data's
  `Mutation`.
  - Each such model is read through `$observed` with the fields the view reads, so a `$set` of
    one of them redraws what reads it, and nothing else.
  - A model class compiled for the DOM extends `Observable` from `/dom`.
  - A model bound in the body is B0960 for now.
- `bench/noreact` gains an `Observed` screen. Parity is 0, light and dark. Presses (Add, Add,
  Reset, Add) give the same texts on both paths. Initial JS is 9.1 KiB min on the DOM, against
  2,494 KiB on React.
