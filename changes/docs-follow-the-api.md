---
package: '@oxy.so/bloom-language'
bump: patch
section: Documented
---

- BloomUI's `MediaParts` has a page (`docs/media-parts.mdx`): `MediaCard`, the one media tile, and the shelf, the duration badge,
  the resume bar, the mute button, one player per video, the heart burst, the camera's shutter and the times a text names.
- The Swift runtime's `AccountScope`, `QueryCache` and `Mutation` are in the stores page, the native runtime's table and iOS's status,
  and ADR 0016 says why a public async function of the main actor is written `@MainActor` and how an `Int` passed
  for a `Double` is converted.
- The docs site publishes every page the index links: the index itself, BloomGO, the spacing scale, Stories, the sidebar's tree,
  releasing and MediaParts were missing from `docsInclude`.
- CI's `Docs follow the public API` (`scripts/check-docs.mjs`): a change to a public declaration of the standard library or BloomUI,
  to the spec or to `bloom.json`'s keys changes `docs/` too, or says it needs none (the label `no-docs-needed`, or `Docs: none (why)`
  in the pull request's description); and every `docs/` page is in `docsInclude`.
