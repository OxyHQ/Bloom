---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A function's declaration (`.d.ts`) declares a parameter with a default that comes before a required one as taking `undefined` (`apiURL: string | undefined, clock: () => number`), as tsc does. It was optional (`apiURL?: string`), which TypeScript refuses ("A required parameter cannot follow an optional parameter"), so `--lib` stopped at the standard library's `HTTP.d.ts` (`HTTPClient.stream`) and at oxy's `OxyWebHost.init`.
