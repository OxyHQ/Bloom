---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A TS type that names a `.bloom` module's own type is now that Bloom type, not `Foreign`. This covers a TS hook that imports `type ZzMenuActions` from `./Menu.bloom` through its `.d.bloom.ts`. The hook's `(title: string) => ZzMenuActions` then fits a Bloom parameter `((String) -> ZzMenuActions)?`. Mention: useTrendItemMenu's `WidgetItemMenuActions` handed to TrendItemRow.
