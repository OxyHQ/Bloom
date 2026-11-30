---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `DocumentPicker.pick(_ types: [UTType], allowsMultiple:)` in the standard library: the system's
  document picker as Bloom's own platform API, with no Expo module. Android opens the Storage
  Access Framework (`ACTION_OPEN_DOCUMENT`) through Bloom's native module `BloomDocuments`, iOS
  `UIDocumentPickerViewController`, and the web a hidden `<input type="file">`. Each pick is a
  `PickedDocument` (`url`, `name`, `size`, `mimeType`). During a port, an app on React Native
  without Bloom's native layer hands its own picker to `DocumentPicker.install(picker)`.
