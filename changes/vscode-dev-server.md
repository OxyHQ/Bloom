---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The VS Code extension runs `bloom dev web` for the workspace's app (**Bloom: Start Dev Server**), shows its address
  in the status bar (its menu opens the page, the preview, the output, BloomGO, stop), puts the page's compile problems
  (from `/@dev/events`) and the page errors the server forwards (`bloom dev: page error: …`, placed at the view their
  stack names) in the Problems panel, and runs `bloom run go` in a terminal for the BloomGO QR code.
