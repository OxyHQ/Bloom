---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- The Kotlin backend writes no `progressiveTopToolbar` and `ScreenChrome` takes none: the toolbars' edges are plain gradients of the
  surface (ADR 0015) and read no backdrop, so a screen records its content for the islands' glass alone (Android 13+), never for an
  edge on Android 12.
