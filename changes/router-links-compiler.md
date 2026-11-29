---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Bloom router: a cold deep link to a sheet (`demo://about`) stays open on Android. The tab
  pager reports the page it starts on as selected, which closed the sheet over it; a page that
  is already the tab in front no longer selects it again.
- The Bloom router: a deep link with a malformed `%`-escape (`demo://post/%E0%A4%A`) opens nothing
  instead of throwing `URIError` out of the link listener.
