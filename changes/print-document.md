---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'printDocument(html:title:)'
---

- `printDocument(html:title:)` (Documents): prints an HTML document through the system's print dialog, the web from a hidden
  sandboxed frame that may not run script, Android from a `WebView` with JavaScript off through `PrintManager`. A mail client prints
  a message with it (Inbosh's Print) without its markup ever running as the app.
