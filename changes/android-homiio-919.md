---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android compiles four things `bloom check --platform android` already passed and kotlinc refused (Homiio#919), each drawn as
  the DOM draws it: a view as a list row's title (`ListItem(Text(t).weight(.bold).lines(1))`, the runtime's new `titleView`), an
  accent tone's `default` tint (`GroupedSectionIcon(g).tint(.default)`, the primary), `date + seconds` / `date - seconds` (a new
  `Date`), and a dialog button's colour chosen by a condition (`color: reject ? "destructive" : "default"`, each branch's spec string).
