---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom check` warns on three more shapes Bloom's bases replace: a press on a bare `Icon` or on a `Text` drawn as something to
  press (the accent's ink, an underline, `.role(.link)`) that is no `.link(…)` ("See more" in the accent: `Button(…).style(.plain)`;
  a rich text's runs, drawn per item of a `.map`, are content); a name, handle, title or address in an `HStack` row (or in a column
  of it) with no `.lines(…)`, which wraps the row or overflows its card; and an empty stack or a `Spacer()` given a size, a gap made
  by hand where the stack's spacing or a padding belongs.
