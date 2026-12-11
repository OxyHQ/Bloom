---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A screen's `.documentTitle` shows over the server's title of a page served with a document origin (ADR 0013) from the
  first frame, and the title follows the screen in front on every navigation; the server's title stays while no screen says
  one, the app's own (`App(title:)`) at another address. The other claims the server's head says stay held at its address.
