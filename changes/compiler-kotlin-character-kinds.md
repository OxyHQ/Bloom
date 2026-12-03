---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- Kotlin: `Character`'s `isLetter`, `isNumber`, `isWhitespace`, `isUppercase`, `isLowercase` and
  `isPunctuation` read the code points' general categories instead of matching a regex on every
  call. They give the same answers: a new JVM check compares them with the regexes for every
  Unicode scalar. Code that tests text one character at a time, such as a feed row's linkify,
  no longer runs a regex match per character.
