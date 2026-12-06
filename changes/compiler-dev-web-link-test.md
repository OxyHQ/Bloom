---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom dev web`'s modules are linked by a test: a named import a served module does not export (the break that stops a whole page in a browser) fails `crates/bloomc/tests/dev_web_links.rs`, with the importer, the name and the target.
