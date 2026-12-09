---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Removed what nothing used: the Android runtime's old `so.oxy.bloom.color` engine (`Hct.kt`, packed into every app; the theme engine's own is `bloom.bloomthemeengine`) with its broken conformance script, the DOM's empty list of React-only views, a stale `AppShell.bloom.bak`, `GEMINI.md`, the unreferenced `route-override-web.mjs`, `suggestion-deck-chrome.mjs`, `lsp-latency.py` and `bench40.sh`, and the example's React-era `Package.resolved`. The pre-push hook moved beside the pre-commit guard (`scripts/git-hooks`). Tests copy their fixture packages under `target/` before loading them, so a fixture gets no `.bloom/`.
