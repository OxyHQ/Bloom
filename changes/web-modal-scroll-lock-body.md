---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A modal on the DOM (the media viewer of `.fullScreenCover`, a sheet, a dialog) holds the page still by hiding the document root's
  overflow, and the body's only when the body has an overflow of its own. Hiding a body that is no scroller clipped the page to the
  body's box: under a body of `height: 100%` the document's scroll range shrank to the window, so a picture pressed in a feed took the
  page to its top and it stayed there once the viewer closed.
