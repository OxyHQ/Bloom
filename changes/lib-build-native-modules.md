---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloomc build --lib` builds a whole package that holds an Android or iOS `extern native` module (`modules/<Name>/`, oxy's OxyCore with `OxyPlatform`): the module's bridge is a stub in the TypeScript library (`isAvailable()` false, every call throws or rejects naming the module), where the build stopped at `cannot find the module ./Native<Name>Bridge`. A native bridge's import no longer warns B0602: the `extern native` block types its names.
- `--lib --platform` takes one file of a module's alternatives: the platform's (`AccountBackend.native.bloom` on Android) replaces the default `AccountBackend.bloom`, also where the compiler names the default file. Both were built, and the default's web-only imports stopped the Android build.
- An enum's case declaration (`case confirm(String)`) is no use of a name: a module whose only `confirm` was its case imported the standard library's `confirm` (the web's dialogs, which bring `@oxy.so/bloom`) into a library.
