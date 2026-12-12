---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: every view a Bloom app compiles, and every composable of the Android runtime, names its applier
  (`@Composable @UiComposable`; a home-screen widget's views, drawn by Glance, are left to inference). Compose's applier
  inference otherwise walked the whole composable call graph from each unannotated function, and a release compile of a
  whole app (Mention) overflowed the Kotlin compiler's stack (`StackOverflowError` in `compileReleaseKotlin`) on Linux's
  1 MB default; with the targets named it compiles in a third of that. `ui_composable_targets.rs` fails on a
  runtime or emitted composable that names no applier.
