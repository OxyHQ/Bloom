---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- Kotlin: a colour token at an opacity written as text (`"primary/10"`, inside a ternary too) is
  the role's colour at that alpha. Before, it was emitted as `Colors.primary/10`.
- Kotlin: a view held in a `let` in a body (`let row = HStack { … }.padding(…)`) is drawn where
  it is used, with the modifiers each use adds (`row.border(…)` in one branch, `row` in the
  other). Before, Compose held it as a value and called it (Mention's TrendItemRow).
- Kotlin: `defineTokens({ space: { … }, avatarSize: { … }, color: { … }, leading: { … } })`,
  an app's own tokens, is an object per scale, read as `sizes.space.trendW`. Lengths are `Dp`, a
  leading a `Double`, and a colour the one its text names (a hex, `rgb()`/`rgba()`, `white`,
  `black`, `transparent`). A `motion` token is reported. Before, the record was refused.
