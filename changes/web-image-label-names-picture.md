---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The web names an `Image` given `.label(text)` as it names one given its `alt`: an image role on its box with the label as its
  name, and the label as its `<img>`'s alt. The label alone on the box (no role, a generic element) was not read, and the picture
  stayed `alt=""`, decorative: a labelled logo that was a page's heading gave that heading no name.
