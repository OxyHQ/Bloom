---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- An enum with payloads is now TS's own discriminated union, both ways, tagged by `kind`: `enum Rows { case lane(post: Post); case empty }` is `{ kind: "lane"; post: Post } | { kind: "empty" }`. Before, it was `{ tag: "lane"; … } | "empty"`. TS code builds and reads such values as it does its own unions, and a `switch` matches a value TS built. `@jsTag("type")` before the enum picks another tag field, and a payload label equal to the tag is B0217. An enum of plain cases stays a string union, and no `Codable` format changes (payload enums are not `Codable` yet). Main's ruling, for Mention's object unions (lang-mention-18). **IR:** `Def.js_tag`.
