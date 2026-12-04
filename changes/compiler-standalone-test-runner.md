---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Standalone packages run `bloom test` using Bun and the embedded DOM compiler. Test discovery, name filters and assertion diagnostics work without installing host packages. Adopted Expo applications continue to use their Jest adapter.
