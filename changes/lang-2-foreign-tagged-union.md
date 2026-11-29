---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `Foreign<"…">` alias of a TS discriminated union that names no other type (`{ kind: 'lane'; id: string } | { kind: 'sources'; sources: string[] }`) is now the TS type it is, as the same union in a `.ts` file is. A `switch` on its tag narrows it, and each member's fields are typed (`rows.sources.enumerated()`). Before, B0601 refused matching a `Foreign` value. Any other `Foreign<"…">` stays TS's to check. Repro from lang-mention-18 (Mention's `PostMenuSubmenuRows`).
