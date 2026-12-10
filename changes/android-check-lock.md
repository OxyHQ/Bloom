---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `compile-apps.sh` on the owner's machine runs one Android compile at a time: it takes the machine's lock (`.android-build/android-check.lock`, shared with Gemies' and Mention's `check-bloom-against-origin.sh --android`; a dead holder is reaped, a wait longer than `ANDROID_CHECK_LOCK_WAIT` minutes fails with who holds it), keeps its apps in `.android-build/android-check/Bloom-apps` so Gradle compiles incrementally, and uses one warm Gradle daemon with a fixed heap (`ANDROID_CHECK_GRADLE_HEAP` 4g, `ANDROID_CHECK_KOTLIN_HEAP` 6g). Concurrent pushes compiled at once in one shared Kotlin daemon and died with `GC overhead limit exceeded`. CI keeps a temporary folder and no daemon.
