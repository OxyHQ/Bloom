---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `Segmented` draws the options a function of the program builds (`Segmented($mode, modeOption(.all, …), …)`): the DOM read only options written in place, and a function's option came as a getter it skipped, leaving an empty track.
