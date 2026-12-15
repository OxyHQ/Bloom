---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- An app with `bloom.json` now resolves the modules of packages installed in its own `node_modules` using each package's manifest. Components such as `Sidebar` can use declarations from their sibling files when the app installs Bloom with Bun.
- On Windows the web bundler now resolves the DOM navigator and the app's baked palette when Bun reports paths with backslashes.
