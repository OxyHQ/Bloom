---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- An app's native module object (`Native/<Name>/compose/**/*.kt`, its `object <Name> : <Name>Spec`
  and what it uses) is emitted with the program, under `natives/<Name>/`. It goes into both the
  pure Compose project (`--android-project`) and a React Native app's `:bloom-islands` source set
  (`--out`), so neither host wires it by hand.
