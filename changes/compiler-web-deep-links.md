---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- `bloom build web --renderer dom`: the page's `index.html` loads its stylesheet and entry from the base (`<base href>` and absolute
  `/bloom.css`, `/entry.js`), so reloading on a deep route (`/agents/p2`) no longer asks for `/agents/bloom.css` and gets the page back as
  the script (a blank page). `--base /path/` (`/` by default) serves the whole app, its routes, fonts and pictures, under a subpath.
- An address the app has no route for draws a "Page not found" screen (with a link to the start) and keeps the address.
- A page whose entry fails to load or throws before anything is drawn shows a message, and the `#bloom-connection` live region says so,
  where it was blank. `bloom run web` serves the page for any address that is not a file.
