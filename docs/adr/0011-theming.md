# ADR 0011: Theming on the DOM and in the language: one recipe, a page that remembers it, a shell that follows the screen

- **Status:** accepted. Built: the colour recipe (`.secondarySeed`, `.tertiarySeed`, `.colorVariant`, `.contrast`) on the DOM, Android and iOS, the page's saved colour and prepaint, `theme-color`,
  the screen's claim reaching the whole shell, the nearest scope winning, `App(colorPreset:)`, `Appearance`, the `page` colour and the `*Subtle` roles. Not built: see the end.
- **Resumen (es):** el tema de la web ya es el del kit (mismo motor, mismos tokens medidos); lo que fallaba era el reparto: el color de una pantalla no llegaba al
  shell entero (la vista raíz de la app tapaba el del cuerpo con su propio ámbito), la página pintaba el tema por defecto antes de que corriera nada, y la receta
  de color del kit (acentos fijados, variante, contraste) no estaba en el lenguaje. Esta ADR fija el modelo, lo implementado y lo pendiente.
- **Builds on:** [ADR 0003](0003-native-backends.md) (the colour engine is written once in Bloom), [ADR 0004](0004-leaving-react.md) (the DOM renderer).
- **Audit:** the capability matrix and the measurements are in the pull request that introduced this ADR.

## Context

The original kit's theming is `BloomThemeProvider` (mode, preset, seed, secondary and tertiary seeds, variant, contrast, persistence, the OS accessibility settings,
the prepaint of the document) plus `BloomColorScope` (a subtree in its own preset, seed, mode or exact tokens, inheriting what it does not name). The DOM runtime
solved colour with the very engine of the kit (a bundle of it then, `runtime/web/src/paint-engine` now), so the **tokens and the baked paints are byte-identical**: measured on Mention in light and
dark, in the default `blue` and on a profile in `amethyst-current`, all 28 canonical tokens agree and the real elements (page, sidebar pill, buttons, tab
underline, banner, links) are within the rounding of a material (at most 7 of 255 on a glass fill). What differed was how a colour is *given* and *kept*.

## Decision

1. **A colour is a recipe.** `theme.ts` keeps one `Recipe` (`preset`, `seed`, `secondary`, `tertiary`, `variant`, `contrast`) per view and solves it with the engine. A seed rides
   over a preset; the other four tune whichever is there. A preset that is tuned is its seed's recipe (`APP_COLOR_PRESETS[p].hex`, its variant and accents), so a preset whose
   tokens are authored by hand (`oxy`) takes the engine's roles there. A view that names neither a preset nor a seed and only tunes (`.contrast(1)`) tunes the colour in
   scope: it is drawn again whenever that colour changes (`data-bloom-tunes`). A value is checked where it is given (`#rrggbb`, one of the six variants, -1 to 1).
   The language names them as modifiers like `.seed`: `.secondarySeed`, `.tertiarySeed`, `.colorVariant`, `.contrast`; the Android `ColorScope` takes the same parameters and
   its `seedPaletteColors` the contrast level the engine already had. They are claimed by a screen with its colour.
2. **A screen's colour reaches the whole shell.** The claim of `colorPreset`/`seed` (and now the rest) is laid on the screen's panel and, outside a Deck, on the page *and on the
   app's root view*, which owns the shell's scope (`.colorPreset(.blue)` on the app): without it the page took the screen's colour and everything the shell draws kept
   the app's. In a Deck only the panel takes it. It ends with the screen. Measured on Mention: a profile in `amethyst-current` gives the original's pixels for the page,
   the New Post and Create account buttons, the rail and the banner, in light and dark.
3. **The page remembers its own colour and paints it first.** The recipe the app root view names (never a screen's claim) and the scheme it chose are saved in
   `localStorage` (`bloom.page-theme`) with the page's background and text in both schemes. The entry `<head>` paints them as `#bloom-prepaint` before any script runs; the
   runtime removes it when the app's first frame is drawn, and an app that names no page colour forgets an old save. `<meta name="theme-color">` is written
   with a `media` query per system scheme (a system switch follows with no script), or for the scheme the app chose.
4. **What is not decided here.** The first visit of a browser has nothing saved, so the stylesheet's default (`oxy`) shows until the app runs. The page's colour is known at
   build time for an app whose root names a literal; the options are `App(colorPreset:)` in the manifest (also useful to the native splash, which has `splash:` today) or reading
   the entry's root modifiers. Owner's decision.

## Done after the audit (follow-up pull requests)

- **The first visit.** `App(colorPreset: .blue)` in `Package.bloom` is the app's own colour where the page and the launch screen can paint it before the app runs: the entry `<head>`
  paints it on a browser that has saved nothing (the same JSON the runtime saves, so a later visit's saved colour wins), `theme-color` and the manifest are the preset's, and the Android
  splash is its page background with night resources. The preset pages are the engine's, generated into `preset_pages.generated.rs`.
- **iOS.** The audit said iOS dropped the colour modifiers; it emitted `.bloomColorPreset(…)` and the rest, which BloomUI never defined, so a generated app did not compile. The Swift backend
  now writes the seven colour modifiers as one `.bloomColorScope(…)` (the recipe and the scheme, whatever order they are written in) and BloomUI draws it from the recipe in scope.
- **The person's appearance.** `Appearance` in the standard library (`Appearance.shared.scheme` is what `.colorScope` takes), kept in a `KeyValueStore`, one source for every platform
  (BloomUI has its own copy for SwiftUI, which names `Tokens.ColorScopeMode`). The accent stays the app's: persisting it needs a name turned into a token.
- **The original's dark page.** The `page` colour (`.screenBackground(.page)`): background in the light scheme, card in the dark one, the rule Android's `Colors.page` already applied.
- **Translucent roles.** `.opacity` over a translucent colour multiplies its alpha on the React host as on the DOM; `primarySubtle` and the other `*Subtle` tints are language colours.

- **A picture's colour** (2026-12-13). `.imageSeed(url)` is the seed the engine finds in a picture (an avatar, a banner, a post's media): its
  opaque pixels read at 64 across, quantized (Wu, 128), each colour given to its nearest representative and the best ranked
  (`seedsFromImagePixels`), on the DOM (`image-seed.ts`, the solver's chunk), Android (`ColorScope`'s `imageSeed`, the image pipeline) and
  iOS (`bloomColorScope(imageSeed:)`), held to the same goldens (`native-ambient-golden.jsonl`). The whole theme is then that seed's, so a
  picture is a colour like any other: a palette a server solved for it is cached and sent by that seed (`recipeOfColor`), and a server can
  seed from an uploaded picture with `seedsFromRgbBytes` (`@oxy.so/bloom-language/paint-engine`). A seed found is kept by the picture's address
  (the page's storage on the web), so a view drawn again has its colour on its first frame. Presets are only named seeds: nothing in the
  recipe asks for one.

## Not done, and why

- **`tokens` overrides** of a scope (`BloomColorScope tokens`), the platform's adaptive colours (Material You), `surfaces: neutral` (desktop greys), `followSystemAccent`, the kit's `adaptive`
  mode and the ambient store have no language surface.
- **Charts** (`--chart-1…9`) are left out of the page's variables and have no language colours.
- **The OS accessibility settings** (`prefers-contrast`, `prefers-reduced-transparency`, `forced-colors`) are in the stylesheet per node; the kit's global attributes are not.
- **An app's preset that is not a literal.** `App(colorPreset:)` is a manifest value; an app whose colour comes from the account paints the default until it knows it (the runtime saves it for the next visit).
