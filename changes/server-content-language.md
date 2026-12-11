---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A page served with its document origin's `lang` (a Spanish post's page) keeps that language on `<html>` while it is
  at that address: the Worker marks it `data-bloom-lang="server"`, and the web runtime no longer replaces it with the
  app's locale (search engines render the page and read the root's `lang`; it said the app's `en` on every page). A
  view's `.documentLanguage` is held under it like the server's other head tags, and once the page goes to another
  address the app's language (or the view's claim) is the page's again. The direction stays the app's.
