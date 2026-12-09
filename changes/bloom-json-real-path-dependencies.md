---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `path:` dependency resolves as Node and Cargo resolve one: from the real directory of the package that names it, symlinks followed. A package reached through a symlink (`Mention/.worktrees/oxy -> ~/OxyHQ/oxy`) finds its own relative dependencies (`"BloomUI": { "path": "../../../Bloom/ui" }`) beside where it really is, not beside the link, and the same package reached two ways (directly and through another package, or through two links) is one package.
