---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Added
---

- React Native's `ScrollView` outside a Screen (a sheet's content) is the language's `ScrollView`.
  It carries `keyboardShouldPersistTaps`, the scroll indicators, `contentContainerStyle`/`ClassName`
  (as `.contentMargins`/`.contentView`) and `testID`. Parity folds its `contentContainerStyle` as a
  style.
- A padding, margin or gap class on Tailwind's spacing scale that the className table has no row
  for (`m-6`, `gap-x-1.5`) maps to its space token when its points are one
  (`.padding('all', '2xl')`).
