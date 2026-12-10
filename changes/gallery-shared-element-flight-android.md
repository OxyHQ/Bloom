---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The media viewer on Android grows out of the picture that was pressed and shrinks back into it, as on the DOM: the view `.fullScreenCover($open, Gallery(items))` is chained on is drawn in the scope of its pictures (`GallerySourceScope`, `rememberGallerySources()`), every `Image` in it records where it was placed, and `GalleryCover` moves and scales the viewer onto the page's thumbnail (its `previewUri`, else its `uri`) and clips it to it at the gallery's corner (`GalleryFlight.kt`, held to the DOM's frames by `GalleryFlightConformance.kt`), on the kit's native springs, the thumbnail hidden while it stands in for it. Every close flies to where the current page's thumbnail is then, or fades at the centre; the predictive Back gesture shrinks the picture as it is drawn. With the system's animations off it only fades.
