---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The native backend's JVM scripts (`data-`, `math-`, `color-` and `image-sources-conformance.sh`,
  `jvm-programs.sh`, `compile-goldens.sh`) and the theme engine's `kotlin-golden.sh` find Gradle's
  cache in `GRADLE_USER_HOME_DIR`, else `GRADLE_USER_HOME`, else `~/.gradle`, instead of a
  retired machine-local Gradle home. CI sets `GRADLE_USER_HOME_DIR` and is unchanged.
