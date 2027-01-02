---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- Link web `HoverCard` triggers with `groupId`. Moving between targets keeps one preview, its actions and its data mounted, including during a change of direction.
- Wrap deferred previews in `HoverCardPresence` to keep them through the surface exit and release their subscriptions on dismissal.
- `UserHoverCard` supports full-width cover placeholders, rich biographies and interactive inline counts with a larger portrait and account markers beside the name.
