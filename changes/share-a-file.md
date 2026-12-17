---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'FileBytes.share(_:name:mimeType:title:)'
---

- `FileBytes.share(_:name:mimeType:title:)`: hands a file of the app's (a `FileWriter`'s, `FileBytes.fetch`'s, a picked document's)
  to the system's share sheet as a file, not a link (expo-sharing's `shareAsync`): Android's `ACTION_SEND` of the file in the chooser,
  read by the receiving app through the app's file provider (`${applicationId}.bloom-files`, now also serving `cacheDir/bloom-files`
  in an app that uses `Documents`) with a read grant for that share only; the web's `navigator.share({ files })`. A browser that shares
  no files shows the file in a new tab, else downloads it, so the person always gets it. `FileShareOutcome` says which (`shared`,
  `dismissed`, `opened`, `saved`, `failed`).
