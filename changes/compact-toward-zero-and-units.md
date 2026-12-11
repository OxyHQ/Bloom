---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `compact(rounding: .towardZero)` on `Int` and `Double` never rounds a count up to a figure it has not reached (`9,999` is "9.9K", not
  "10K"), and `FloatingPointRoundingRule` names the rule (Swift's own on iOS). `Duration.unitsText` writes a length's two largest units
  ("1h 5m", "5m 3s", "42s"), as a timer or a live room says how long.
- `Mutation(success:failure:)`: what a call tells the person when it succeeds or fails, as a toast (a cancelled call says nothing), so a
  save is the mutation and its button's `.loading(save.isPending)`.
- `Button(icon: .close, label: "Close")`: the one Button configured as Bloom's own icon buttons are (icon-only, neutral, plain, a circle,
  compact), named by its label; a modifier after it replaces the default it names.
