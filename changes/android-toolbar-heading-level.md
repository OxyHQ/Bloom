---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android takes a top toolbar's `.headingLevel(n)` (a film page's bar, its title a level below the page's own heading) instead of
  refusing to compile it: the bar's title is a TalkBack heading already, and TalkBack has no levels.
