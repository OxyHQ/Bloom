---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- iOS dialogs size short content to fit and scroll overflow once. A detached panel without a navigation stack can display its own top toolbar. Transparent fills preserve their alpha, and local gallery URLs resolve to bundled images.
- On iPad each in-page toolbar stays in its pane. A fill-width pane respects its size limits, and a fixed-height action that fills the sidebar keeps its full hit area.
- Android gives a screen inside a scrollable dialog a finite viewport and keeps a single scroll owner. It uses the same resource lookup for a gallery thumbnail and its full image. On the web, closing an overlay can restore focus to a uniquely identified replacement for its opener.
- A search field in the panel toolbar and its list keep separate space when the keyboard opens. An expanded sidebar action keeps its label and collapses to one button in a rail.
- On the web a slot can report its size and available toolbar space. A photo caption can use that measurement across changes in width.
- An iOS app can play a local MP4 named by a literal public path. Building the app skips imports used only by modules outside its dependency graph.
