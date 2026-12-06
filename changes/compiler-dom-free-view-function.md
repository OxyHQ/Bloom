---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM, a function that returns a view and is declared outside any view (`func mark(…) -> View { Avatar(…) }`) draws its nodes with the runtime's, as a view's body does. It imported the React kit's names from the language's `/core` entry, which the DOM answers with its token table, so the module did not link and the page did not load.
