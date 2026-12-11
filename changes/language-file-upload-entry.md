---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The language's `FileUpload` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec with
  its own `.file`, `.uploadProgress`, `.onFileSelected`, `.onUploadComplete`, `.onReject`, `.picker`, `.allowedExtensions`,
  `.maxBytes` and `.fileIcon`: the name is BloomUI's `FileUpload` module's view (`import FileUpload`).
