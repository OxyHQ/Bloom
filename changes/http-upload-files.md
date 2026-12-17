---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`HTTPClient.uploadFiles(_:_:files:fields:)`, `HTTPUploadFile`"
---

- `HTTPClient.uploadFiles(_:_:files:fields:query:cancellation:onProgress:)`: several files as one `multipart/form-data` request, the
  text fields first and then each `HTTPUploadFile` (its file, its part's field name, its file name and type) as its own part, in order, as a form
  with several file parts sends them (`<input multiple>`, an API's `upload-multiple`). Each file is streamed, not held whole, and
  `onProgress` hears the share sent, on the web, Android and iOS. `upload` is unchanged: on the web and Android it is now the same
  request with one file.
