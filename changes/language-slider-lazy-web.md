---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- On the web, `Slider` and `RangeSlider` load `@oxy.so/bloom/slider` with the first slider drawn,
  not with the page, so an app's boot chunk no longer carries Bloom's slider (about 15 KB minified)
  for a settings page that may never open. Until the chunk is in, a slider draws its box at its
  size (its label, its track's room) so nothing moves when it arrives; once it is in, every slider
  draws at once. An app that draws Bloom's `Slider` itself shares the chunk by loading it with
  `import('@oxy.so/bloom/slider')`. A chunk that fails to load is not kept: the slider keeps its
  box and the next one drawn loads it again. Native is unchanged.
