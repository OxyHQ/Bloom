---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom test` never loads an installed React or React Native: Bun's preload (`bunfig.toml`, written beside the test's build) stands the page's stand-in module in for React, React DOM, React Native, their entries a package imports by path and the language's React root, whoever imports them. The build's own aliases reached only its own files, so a package from `node_modules` that named React Native (`@oxy.so/bloom/theme`) loaded the installed one and Mention's tests failed before the first. A test of the CLI builds such a package and fails if the installed one loads. The stand-in also names `jsx`, `jsxs`, `jsxDEV` and `Fragment`.
- The standard library's React-era files are gone: `router.ts` and `routing-expo.ts` (the React Native and Expo navigators, which no build installs since the DOM and the Kotlin runtime draw navigation) and the Expo fork of `native-storage.ts` (the one left requires no native module). `locale-hook.ts` reads the preferred locale with no React (the DOM draws the read as an observation). A test keeps the standard library's web path free of React, React Native and Expo imports.
