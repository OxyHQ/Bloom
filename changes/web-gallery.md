---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Gallery` draws on the DOM, presented by `.fullScreenCover($open, Gallery(items))`: the kit's `ZoomableMediaGallery`. Its pictures (`GalleryMedia`, now in the standard library: `uri`, `previewUri`, `alt`, `aspectRatio`, `shareUrl`) page sideways at 0.9 of the window and their `.mediaCorner`; a tap or a drag past 0.15 of the window's height closes it, two fingers zoom it to 3 and one pans it while zoomed; the "2 / 5" pill with the dots (or `.pageIndicator(.thumbnails)`'s strip), the alt text over them, the arrows, Escape and the arrow keys, and Share where the browser shares. `.page($index)` is where it opens and follows each turn, and `.style(.page)` paints it on the theme's background. A press closes it and then clears the binding. Android does not draw it yet.
