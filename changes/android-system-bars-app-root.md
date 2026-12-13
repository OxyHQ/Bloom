---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android's system bars take the scheme of the app's colour scope wherever the app sets it: on `App`'s root, or on the view that is all
  of it (`App` is a layout whose body is a root view, Mention's `MentionRoot`), as the web's page takes the colour of the view that is
  all there is of it. Only a view named `App` set them, so on a cold start Mention's status bar kept the device's dark icons on its
  dark theme, and a screen's colour claimed no root scope.
