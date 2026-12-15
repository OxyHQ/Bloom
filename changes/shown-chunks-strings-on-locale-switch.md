---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- A chunk shown while a language's strings were on their way kept its English: the language's catalog loaded the strings of the chunks
  shown when it was asked for and applied itself, so a lazily loaded screen or dialog that began loading in between had no part in
  the new language and drew its words in the old one. Every chunk shown has its strings in the new language before it is applied.
