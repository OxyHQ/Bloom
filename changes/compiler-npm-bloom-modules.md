---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `import OxyCore` of `.package("OxyCore", npm: "@oxy.so/core", from: …)`: a Bloom module an npm
  package ships (its `bloom/Package.bloom`, found in `node_modules` as Node finds the package) is
  checked from its sources and imported from the package's compiled entry (`@oxy.so/core/bloom`),
  never compiled into the app. A package without the module is B0801. React Native and web only.
