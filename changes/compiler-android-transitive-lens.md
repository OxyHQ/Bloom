---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android islands use the Lens engine selected by Expo autolinking, including when Bloom installs it
  as a nested dependency. Standalone builds and apps that exclude Lens retain their compiled engine.
