---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The standalone page's root keeps `page.css`'s minimum height (the window's): the reset that lets it shrink inside the status line's grid applies only while the status line shows. Before, every page's root could be shorter than the window, so a short screen or a full-height one (Mention's Clips) stopped halfway.
