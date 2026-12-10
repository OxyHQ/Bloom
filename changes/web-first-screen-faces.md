---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A production web build preloads the display face again: the head read the display family from the font rules alone, where `--bloom-font-display` is not, so only Inter was preloaded. It now preloads Inter and the display face's cuts the first screen draws (a top toolbar's title, the regular cut; its large title, the bold one), judged from the entry and the chunks preloaded with it, each file once; `bloom dev web` preloads every cut.
