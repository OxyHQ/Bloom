---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `App(shareTarget: ShareTarget(path:types:))` (`"shareTarget"` in `bloom.json`): the app is offered in the system's share menu.
  On Android the manifest takes `ACTION_SEND` of its types and `ACTION_SEND_MULTIPLE` of its file types, and the activity opens the
  route at `path` with the share as its query (`text`, `title`, `files`, the shared files' `content:` addresses one per line, and `fileTypes`, their MIME types),
  at a cold start and while the app runs (`BloomShareTarget`). The web manifest's `share_target` sends `title`, `text` and `url` to
  the same route.
