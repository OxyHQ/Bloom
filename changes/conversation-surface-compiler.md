---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: keep shared conversations, sheet backgrounds and sidebar gestures consistent across apps'
---

- Android keeps attachment previews, suggestions and recording controls when
  an app imports `ChatComposer`. A keyboard moving the insertion point into view
  no longer pulls a sheet, opens a drawer or triggers a refresh.
- When a conversation drops a line, it also drops that line from the selection.
