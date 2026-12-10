---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `bloom dev web`'s problems panel starts with the pill alone on every load: a reload keeps the filters and the pause, never whether the list was open (a sheet left open on a phone took the page's taps after each reload). A new error never opens it on a phone width (the pill pulses; a wider window still opens it when the app could not start), and a press outside the panel puts it away, as Esc does.
