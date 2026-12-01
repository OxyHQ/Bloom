---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a file now imports the packages of the modules it imports, not every module's. Before,
  every file star-imported every app module. Two modules declaring the same name (Mention's
  FeedIsland and MentionPost each have `renderURL`, and MentionProfile and MentionTypes each had
  `PostUser`) made any use in a file that saw both ambiguous to kotlinc. A file that imports no
  app module still sees them all, as before (an island's host).
