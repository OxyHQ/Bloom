---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a swipe that moved the tab pager presses nothing under the finger. A swipe right on a video post opened the camera page and also pressed the post (Clips opened under the camera, and Back from the story editor landed there); the lift after a pager drag is consumed before the pages see it, as Android's views get ACTION_CANCEL once their parent intercepts. A tap still reaches what it lands on.
