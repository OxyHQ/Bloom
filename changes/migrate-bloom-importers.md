---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `bloomc migrate` takes up a module that imports a `.bloom` module (a route drawing its screen as
  JSX, `import { WelcomeScreen } from '@/components/WelcomeScreen.bloom'`), as it does one that
  imports `@oxy.so/bloom-language`. Such a route was skipped without a line in the report.
