---
package: "@oxy.so/bloom"
bump: minor
section: Added
---

- Export `getInitials(name)` from `@oxy.so/bloom/avatar` so native contact cards and
  chat attachments can share the initials shown by `ContactMessage`. Initials beginning
  with a character outside the Basic Multilingual Plane now keep the complete code point. (Its code already shipped in 24.5.0, whose notes left it out.)
- `createDOMContactAction(paint)` from `@oxy.so/bloom/message-media` creates a native HTML
  button with the same hover, focus ring, and surface colors as a contact card action. (Its code already shipped in 24.5.0, whose notes left it out.)
