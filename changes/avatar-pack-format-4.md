---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---

- **The avatar catalog is 60 % smaller: 6.3 MiB less in every native bundle.** Pack format 4 stores
  each column of a vector payload as the steps between its numbers and compresses them with a
  byte-level LZ77 that decodes with a copy loop: the 855 payloads went from 10.46 to 4.14 MiB
  (brotli 4.55 to 2.78 MiB). Metro inlines every `import()` on native, so every app that draws an
  avatar shipped the whole catalog: the Metro bundle of `Avatar` went from 13.86 to 7.55 MiB, the
  default web export from 12.76 to 6.46 MiB of JavaScript (gzip 5.91 to 3.59 MiB). In Mention's
  Android release the catalog was 10.9 MB of the 37.7 MB Hermes bundle. The data reads back
  identical (every asset strictly equal to format 3, every compared path vertex for vertex), and the
  first draw costs the same: Alia's on an Android emulator, 213 ms against 219 ms (medians of 15).
