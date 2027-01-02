---
package: '@oxy.so/bloom-lens'
bump: patch
section: Fixed
---

- Android controls refresh their own lens immediately on changes to tint, shape or color scheme. Enabling Send while typing no longer requires touching the button to see its active color. Rebuild the native client to pick up the fix.
