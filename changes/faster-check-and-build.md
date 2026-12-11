---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- `bloom check` and `bloom build web` do much less repeated work per file: a package's translation catalogs are read once per run
  (each file's lowering read, converted and hashed all of them again), a target's files are filtered once per walk of the package,
  the files a check read are a hashed set (each import inserted hundreds of paths into an ordered set), imported types are matched by a
  borrowed key instead of a formatted string, each offered name is taken apart once, and import resolution asks the disk once per run
  whether a candidate file is there and what a dependency's real directory is. Mention's cold check went from 85 s to 26 s of CPU
  (53 s to 16 s on the clock) and its web build from 70 s to 30 s of CPU.
