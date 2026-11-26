---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- An `InlineMarkdown` reads only what it takes where its tree starts, as a RawText does: Bloom's InlineMarkdown paints its own runs, a `.suffix()` reads what its runs take, and the runs its functions make (`.plainRun()`, `.linkView()`, which Bloom calls as it renders) read the environment or the theme where they are drawn when they take one the tree did not read (`lateRuns`). Mention's post body as one RawText root reads the theme alone, as its JSX does (it read the environment too: one context read more on every post).
