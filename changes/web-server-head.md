---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The head a server wrote for the page's first address (tags marked `data-bloom-head="server"`, ADR 0013) is the page's while it is at that address: a view's `.documentTitle`, `.documentMeta`, `.documentLink` or `.documentStructuredData` of the same thing waits, and shows once the page is at another address, where the server's tags are removed.
