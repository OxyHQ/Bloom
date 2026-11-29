---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The migration mode in a build (ADR 0002 section 4), for an app part-way through its port: `withBloomLanguage(config, { allowTsImports: true })` passes it to Metro, `@oxy.so/bloom-language-compiler/jest` takes `{ allowTsImports: true }`, and `bloom-lang-dts --allow-ts-imports` writes the declarations. In an app with a `Package.bloom`, a `.bloom` module may then import TS modules by path, as `bloom migrate --allow-ts-imports` checks its output, where it was B0806. Off by default; Metro's and Jest's cache keys carry it, so a transform cached in one mode is never read in the other.
