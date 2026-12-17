---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `m$onTap(view, point => …)`, `.onTap { point in … }` on the DOM: a pointer's click on the view (`detail` above 0) given its offset in
  the view's box (`[x, y]`, px from the top left corner); a click the keyboard makes and a click on a control inside the view are not
  taps, and the view takes no role or tab stop.
