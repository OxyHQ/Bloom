---
package: '@oxy.so/bloom-language'
bump: major
section: Breaking
---

- The package is Bloom's web runtime only: `./dom`, `./dom/glyphs` and `./text`, published from source. The React runtime (the root entry, the families, `./router`, `./screen-host`) and the React interop host (`./dom/react`, `$react`, `$slot`, `$hooked`, `$dom`) are removed. It lives in `runtime/web/` of the repository.
