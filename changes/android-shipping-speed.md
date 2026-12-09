---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a build to try (`bloom build android`, `bloom run android`) is shrunk and optimized by R8 as the store's is: Mention's APK goes from 21.6 MB to 9.8 MB and its dex from 44 MB to 9.5 MB, and Compose runs without its source-information and trace calls. It is profileable from the shell (Perfetto, simpleperf).
- Android: every app carries a baseline profile of Bloom's runtime and its own code (`app/src/main/baseline-prof.txt`), so ART compiles them ahead of time at install instead of interpreting a screen's composables and compiling them while it scrolls. `bloom run android` hands it to ART after `adb install` (which compiles nothing) through profileinstaller and `cmd package compile -m speed-profile`.
- Kotlin: a class's `private var` that owns its array or dictionary (copy-on-write's owned fields) is mutable storage written in place: `self.dark[i] = v` is one store, not `dark = dark.replacing(i, v)`, a copy of the whole list per write. Drawing a QR code (Oxy's sign-in falls back to one) froze the app for 6 s and churned 230 MB; a read that escapes still copies.
- Android: the app's string catalogs are read when a lookup first asks for their locale, the reader's language and English off the main thread as the activity starts (all sixteen of Mention's, 4 MB of JSON, were parsed on the main thread before the first frame).
- Android: an HTTP reply's JSON body is parsed on the IO thread it was read on, and its decode reads that document instead of parsing the text again on the screen's coroutine.
- Android: the image cache holds a fifth of the heap, as Coil's, instead of 24 MB (five pictures at a phone's width), so a scroll back up finds its pictures decoded.
