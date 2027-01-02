---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Fast Refresh reuses native views for Android Back, icons, avatars, and composer effects. Updating their components no longer asks React Native to register a view name twice.
