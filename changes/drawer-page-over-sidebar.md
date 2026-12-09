---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The reveal drawer's page stays over the sidebar while it opens and closes in the document (Mention's and Gemies' narrow window): the document's sidebar no longer takes `z-index: 3` over the page's `1`, so the sidebar's Home pill and New Post no longer paint over the page and its toolbar mid-slide. The sidebar is under the page by their order, as in a bounded window, and the page is one layer (`isolation: isolate`) that holds its own chrome.
