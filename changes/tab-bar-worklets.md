---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Keep `TabBar` tap and press-in gestures on the UI thread. Folded tabs share one accessibility update when the bar crosses its collapse threshold. React Compiler no longer reads animation progress during button renders.
