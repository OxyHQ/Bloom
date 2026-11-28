---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- A Bloom app's start-up warm-up (the WebView cookie store and OkHttp's call path, #1036) starts once React Native's first instance is up, at background priority, instead of in `Application.onCreate`, where it ran beside React Native's own start. On Mention's hybrid build (medians of 12 cold starts, before the splash hold), it reached JS `main` at 560 against 585 ms, the first feed row at 1,132 against 1,296 ms and the first feed image at 1,444 against 1,963 ms.
