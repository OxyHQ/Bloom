---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `FileUpload` (BloomUI's `FileUpload` module): a file's drop zone. A press opens the platform's picker, a file dragged in drops onto
  it on the web; a file is checked (extension, size) and handed to the screen (`onFileSelected`), a refused one's message shown and
  told (`onReject`); the box shows the screen's upload (`file`, `progress`: the file's glyph, name, "Uploading 2.4 MB..." and the
  percentage, then "Uploaded successfully!"). One `.bloom` source the web and Android draw.
- `.borderStyle(.dashed | .dotted)` is drawn on the web (Android drew it already): the line of the view's `.border`.
