---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- On the web, a dialog or sheet that replaces the focused control between steps keeps the keyboard inside the active panel. Focus moves to the visible heading when one is available, including when a nested dialog closes after its opener has gone.
- A disabled initial action leaves focus inside the dialog. Escape can only close the layer that received it, even when a child handles dismissal itself.
- A cached view waiting to mount no longer opens a duplicate dialog over the active view. Initially visible dialogs and sheets still open when their host mounts.
- Side panels respect `.frame(maxWidth:)` and slide from the correct edge in right-to-left layouts. Without an explicit width or limit, they retain the 460 px default and the existing window gutter.
