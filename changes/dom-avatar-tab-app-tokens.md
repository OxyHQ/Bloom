---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `--renderer dom` draws the `"avatar"` tab icon (Mention's Profile tab: the reader's avatar in the glyph's place) as
  Android does until there is a picture, a disc that is the primary when selected, instead of failing the build with
  "not an icon of Bloom's set".
- A DOM build resolves `@oxy.so/bloom-language/core` (`defineTokens`) to the runtime's own table of values, so a
  package that declares app tokens (`defineTokens({ avatarSize: { member: 28 } })`) bundles.
