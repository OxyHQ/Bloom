---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A screen the stack keeps under the one in front (or a tab kept out of sight) claims nothing of the document's head on the DOM: its `.documentTitle`, `.documentMeta`, `.documentLink` and `.documentStructuredData` are let go while it is covered and claimed again in front. Before, a post pushed over a profile showed the profile's canonical, description and structured data, and every screen after a video kept its description.
