---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- The DOM renderer's document no longer stretches at the end of its scroll (`html, body { overscroll-behavior: none }`: no macOS rubber band, no phone glow, no pull-to-refresh). A panel's own scroller still bounces natively (`overscroll-behavior: auto`); the sidebar, the menu and listbox lists and the dialog body keep their scroll to themselves (`contain`).
