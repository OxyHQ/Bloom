---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- The Cargo dev profile is optimized (the compiler's crates at opt-level 2, their dependencies at 3): the `bloom` of `cargo build` checks Gemies cold in 19 s instead of 73 and builds Mention's web page in 14 s instead of 55; `bloom dev web` starts Gemies in 9 s. An edit of the compiler still relinks in about 3 s.
