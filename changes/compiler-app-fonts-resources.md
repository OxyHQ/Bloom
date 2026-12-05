---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `App(fonts: [...], resources: [...])` packs the app's own files: fonts (`.ttf`, `.otf`) go to the Android project's
  assets as `fonts/<file name>`, where the runtime reads Bloom's faces (`InterVariable.ttf` or `Inter.ttf`, and
  `BlomusModernus-Regular.ttf` with `-Bold.ttf` for the display steps), and images (`.png`, `.jpg`, `.webp`) as
  `resources/<file name>`, which `Image("name")` draws by their name without the extension, before the app's image
  resolver is asked. A file the package names that is not there stops the build by its path.
