---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- The DOM runtime's generated stylesheets (`styles.generated.ts`, `structure.generated.ts`) are written a top-level rule per line instead of one minified line: two changes to different rules of `nodes.css` no longer conflict on the whole file. The CSS is the same but for the newlines between rules (about 2 KB more in `bloom.css` before compression).
