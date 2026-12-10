---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `String.localizedStandardContains(_:)` (Foundation's): whether a string holds another, ignoring case and accents, how a search box matches what was typed («reunion» finds «Reunión»); nothing typed is in no string. The web folds with `normalize('NFD')` and the page's lower case, Android with `java.text.Normalizer` and the device's.
