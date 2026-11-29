---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Hybrid mode (`bloom init --adopt`, `adopt: Expo(…)`): the default entry `index.js` (what
  adoption writes for a `package.json` with no `main`) is the app's own file, as Node reads it,
  not a package named `index.js`; an app with no `metro.config.js` bundles over Expo's default
  Metro config; a debug build asks Metro for the app's entry (`expo-router/entry`), named from the workspace root
  Metro serves (Expo's), not `index`; a `metro.config.mjs` or `.json` is read, and a
  `metro.config.ts` is an error rather than silently replaced;
  a tsconfig alias tries each of its targets in order; and the debug build's cleartext
  attributes merge with an override manifest that sets `usesCleartextTraffic` or
  `tools:replace` itself, instead of writing them twice (an invalid manifest).
- `bloom init --adopt` never writes over an existing `Native/android/` (the app's own
  overrides), and keeps an app config's removal of the network permission.
