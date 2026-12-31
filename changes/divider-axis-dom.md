---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: a labelled Divider in an HStack stands upright on every platform, as the docs say (TV fixes)'
---

- On the web a `Divider(Text("OR"))` in an `HStack`, or with `.axis(.vertical)`, draws its label centred on a vertical line, the line above and below it, instead of squeezing the label into a 1 px wide row.
