---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- `bloom build web` puts each route's screen of an app with file routes in a chunk of its own (`$lazyView`, `route-views.ts`): the entry loads the views of the routes the page's address draws with the string catalog and mounts once both are there (the first frame is the screen, as before), the other screens load once the page is idle, and a chunk a newer deploy took away reloads the page once. The page asks for the chunks its entry imports, and the root route's, with the entry (`<link rel="modulepreload">`), so none waits for the file that imports it. `bloom dev web` is unchanged.
