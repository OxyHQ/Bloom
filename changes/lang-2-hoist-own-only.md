---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A static tree is hoisted to a module constant only when every view or constant it names is the file's own and declared above it. A tree calling an imported view (`DetailSkeleton().ownScreen()`) is built where it is drawn. The import may not be there yet when the module loads, in an import cycle or under a `jest.mock` that leaves it out. Mention: SupervisedFeatureGate (privacyShowLikes).
