---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Keep solid action colours paired with their foregrounds on web and native. Neutral controls use the local scheme, and hover now updates the button face inside its outline.
- `FollowButton` uses solid support for Follow and the neutral surface for Following. The shared Button supplies the ink during the transition and keeps the accessibility state separate from the pressed paint.
