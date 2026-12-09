---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- At the end of a page whose panel has a bottom toolbar (the sign-in banner) the last post is no longer under the fade. The room the scroller keeps clear of the bar is the length of the bar's own fade (72, from the token, it was 16), and in the document layout the content no longer carries a foot mask: the bar is in the flow after the content, so nothing runs under it at the end, and the mask erased the last 146 of the page.
