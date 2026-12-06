---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Every tab glyph of the Android set that has a filled twin in Bloom's icon sources selects as it (the bar swaps a tab's outline for its fill): `chat3`, `camera`, `gift`, `mapPin`, `megaphone`, `music2`, `pushpin`, `search`, `time` and `user` had no `*Fill` glyph in the set and drew the same outline selected; a test holds the rule.
