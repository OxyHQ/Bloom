---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The media viewer on the DOM (`.fullScreenCover($open, Gallery(items))`) grows out of the picture that was pressed and shrinks back into it, as the kit's `ZoomableMediaGallery` did with `measureThumb` and `hiddenThumbIndex`: the view the cover is chained on is searched for the page's thumbnail (an `Image` of its `previewUri`, else of its `uri`), measured once as the flight starts, and the viewer's picture, laid out where it lands, is moved and scaled onto it (transform only) and clipped to it as the thumbnail crops it (`cover`), at the gallery's corner (`.mediaCorner(.full)` a circle all the way), then grows uncropped to its place over 300 ms on a cubic ease-out while the backdrop fades in. The thumbnail is hidden while the viewer stands in for it. Every close (a tap, a drag, Escape, the binding) flies over 280 ms on a cubic ease-in to where the current page's thumbnail is then (another after a swipe, or moved), or shrinks and fades at the centre with none on screen; a drag follows the finger and the close starts where it leaves it. Under `prefers-reduced-motion` it only fades (200 ms). Nothing changes in an app: a `Gallery` presented from its thumbnails (a post's pictures, a profile's avatar) flies from them.
