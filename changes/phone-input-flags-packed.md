---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---

- **The phone-input flag table is half the size in native bundles.** Metro inlines every module
  on native, so every app that links `@oxy.so/bloom/phone-input` (Services' language and phone
  screens do) carried 145 KB of flag path text in its Hermes bundle. Native bundles now carry it
  packed with a text LZ77 that stays ASCII (`flags.native.ts`), unpacked once on the first flag
  drawn: 146 KB → 77 KB of Hermes bytecode, about 3 ms to unpack on a desktop Hermes. The web keeps
  the plain table, which HTTP compression already shrinks further. The flags are the same: the
  packed table unpacks to exactly the plain one, flag for flag.
