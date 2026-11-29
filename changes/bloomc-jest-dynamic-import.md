---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Jest transformer runs `import(x)` under `babel-jest`: where Jest's CommonJS runtime cannot run
  `import()`, a module's `import(x)` (a `.bloom` module's `lazy { import("./Screen") }`, or a TS
  module's `React.lazy(() => import(…))`) becomes `Promise.resolve().then(() => require(x))`, as
  Babel's CommonJS transform writes it, whatever the Babel preset leaves for its bundler
  (`babel-preset-expo` leaves `import()` to Metro). `{ dynamicImport: false }` turns it off.
