# PRs abiertas de la linea nueva, por tema (2026-12-05)

Estas PRs se **dejan abiertas**: no se han cerrado ni se cerraran con la consolidacion. Son trabajo de la linea nueva (renderer DOM, Kotlin nativo, lenguaje) que `git cherry` no encuentra en `claude/toolbar-rename`, mas 6 de Codex con valor posible (#1632, #1656, #1660, #1661, #1664, #1674) y la de dependabot #1085. Servir para portar por temas, web DOM primero.

Como leer `ident a/b`: de los identificadores nuevos del diff (fn, fun, function, tests, const, class) cuantos aparecen ya en `claude/toolbar-rename` (`77e80d3ff` rebasado). Es una heuristica de presencia, no una prueba de comportamiento: `5/25` = casi todo falta; `22/25` = probablemente ya esta por otra via. `cherry+/unicos` = commits cuyo parche no esta / commits unicos frente a la linea. Cada PR conserva su contenido en `refs/pull/N/head`.

## Web DOM: modificadores y correcciones del renderer (21)

PRs con menos de la mitad de sus identificadores en la linea: 17.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1314 | `feat/bloom-dom-border-style` | feat(lang): the DOM renderer draws .borderStyle (dashed, dotted) | 0/1 | 1/1 |
| #1315 | `fix/bloom-dom-font-ramp` | fix(lang): the DOM draws a font of Bloom's type ramp, .font(.headline), as Bloom | 1/7 | 1/1 |
| #1316 | `feat/bloom-dom-text-align` | feat(lang): the DOM renderer draws .textAlign | 0/1 | 1/1 |
| #1317 | `feat/bloom-dom-cursor` | feat(lang): the DOM renderer draws .cursor | 0/1 | 1/1 |
| #1318 | `feat/bloom-dom-press-fade` | feat(lang): the DOM renderer draws .pressFade, TouchableOpacity's fade | 0/2 | 1/1 |
| #1319 | `feat/bloom-dom-banner` | feat(lang): the DOM draws Button .inverted() and .safeAreaPadding, and a plain b | 1/9 | 2/2 |
| #1328 | `feat/bloom-dom-content-margins` | feat(lang): the DOM renderer draws ScrollArea (axis, spacing, contentMargins) | 2/4 | 1/1 |
| #1329 | `fix/bloom-dom-corner-no-clip` | fix(lang): on the DOM, .corner rounds without clipping, as on React | 0/1 | 1/1 |
| #1346 | `fix/bloom-dom-function-view-modifiers` | fix(lang): on the DOM a top-level function that builds or takes a view draws wit | 1/2 | 1/1 |
| #1347 | `fix/bloom-dom-branch-task` | fix(lang): a .task in a branch runs on the DOM, with the view it is on | 0/2 | 1/1 |
| #1348 | `fix/bloom-dom-digits-opacity-menu` | feat(lang): the DOM draws .monospacedDigit, takes .hitSlop and a role at an opac | 0/3 | 4/4 |
| #1350 | `fix/bloom-dom-icon-box` | fix(lang): a DOM Icon's padding is around its glyph, and a pressed Icon is not a | 0/3 | 2/2 |
| #1360 | `fix/lang-role-opacity-oklab` | fix(lang): a role at an opacity mixes in oklab on the web, as Tailwind v4's opac | 0/4 | 4/4 |
| #1363 | `fix/bloom-dom-social-glyphs` | fix(lang): the DOM draws Bloom's own glyphs (bookmark, repost, share, menu), and | 2/4 | 2/2 |
| #1376 | `fix/bloom-dom-button-live` | fix(lang): the DOM's Button paints as Bloom's (live, its states), and a node's o | 14/25 | 8/8 |
| #1404 | `fix/bloom-dom-default-props` | fix(lang): a DOM view with only defaulted props, called with none, draws | 0/1 | 1/1 |
| #1432 | `feat/bloom-dom-offset` | feat(lang): the DOM renderer draws .offset, a ZStack's .alignment and .textAlign | 11/25 | 16/16 |
| #1439 | `fix/bloom-press-role` | feat(lang): a pressable is a button only while it holds no control, with Bloom's | 0/9 | 1/1 |
| #1445 | `fix/lang-video-autoplay-web` | fix(lang): Video(url:).autoplay() plays on the web once its view has mounted the | 1/6 | 1/1 |
| #1452 | `fix/bloom-dom-view-ternary` | fix(lang): a DOM ternary of two views switches when its test changes | 0/2 | 2/2 |
| #1456 | `feat/bloom-dom-tracking-clipped` | wip(lang): the DOM renderer draws .tracking and .clipped (paused) | 5/25 | 19/19 |

## Web DOM: componentes y estructura (shell, sidebar, Image, Video, Sparkline...) (19)

PRs con menos de la mitad de sus identificadores en la linea: 10.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1270 | `feat/bloom-dom-skeleton` | feat(lang): the DOM renderer draws skeletons (SkeletonGroup, Skeleton) | 3/8 | 1/1 |
| #1271 | `feat/bloom-dom-localized` | feat(lang): the DOM renderer draws translated text, the view's locale observed w | 8/11 | 1/1 |
| #1273 | `feat/bloom-dom-empty-state` | feat(lang): the DOM renderer draws EmptyState | 4/14 | 2/2 |
| #1285 | `feat/bloom-dom-screen` | feat(lang): the DOM renderer draws a page as a screen, with its floating header | 12/25 | 1/1 |
| #1308 | `feat/bloom-dom-shell` | feat(lang): the DOM renderer draws a shell view, AppShell without React | 13/25 | 5/5 |
| #1325 | `feat/bloom-dom-shell-nav` | wip(lang): the DOM draws the shell's navigation (sidebar, rail, drawer, bottom b | 17/25 | 4/4 |
| #1327 | `feat/bloom-dom-avatar` | feat(lang): the DOM renderer draws Avatar, and an app's tokens without React | 9/25 | 2/2 |
| #1330 | `feat/bloom-dom-avatar-group` | feat(lang): the DOM renderer draws AvatarGroup | 3/25 | 3/3 |
| #1332 | `feat/bloom-dom-sparkline` | feat(lang): Sparkline's line in a colour role, and the DOM renderer draws Sparkl | 3/25 | 4/4 |
| #1334 | `feat/bloom-dom-app-theme` | feat(lang): the DOM renderer draws the app's own theme, App(theme:) in Package.b | 5/14 | 1/1 |
| #1336 | `feat/bloom-dom-catalog-split` | perf(lang): a DOM page loads only its reader's catalog, holding only the keys it | 8/16 | 3/3 |
| #1355 | `feat/bloom-dom-text-field` | feat(lang): the DOM renderer draws TextField, SecureField and Search | 14/25 | 5/5 |
| #1366 | `feat/bloom-dom-navigation-sidebar` | feat(lang): the DOM renderer draws a shell's sidebar from its destinations, open | 17/25 | 11/11 |
| #1389 | `feat/bloom-dom-list-item` | feat(lang): the DOM renderer draws ListItem | 13/25 | 9/9 |
| #1396 | `feat/bloom-dom-field` | feat(lang): the DOM renderer draws Field | 13/25 | 10/10 |
| #1410 | `feat/bloom-dom-trust-badge` | feat(lang): TrustBadge(score) as a node, drawn by the React path and the DOM | 14/25 | 11/11 |
| #1427 | `feat/bloom-dom-action-bar` | feat(lang): the DOM renderer draws ActionBar and Action | 12/25 | 13/13 |
| #1435 | `feat/bloom-dom-image` | feat(lang): the DOM renderer draws Image | 9/25 | 17/17 |
| #1442 | `feat/bloom-dom-video` | feat(lang): the DOM renderer draws Video and VideoPlayback | 5/25 | 18/18 |

## Android/Kotlin: componentes y modificadores (23)

PRs con menos de la mitad de sus identificadores en la linea: 3.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1209 | `perf/bloom-native-paging-reverse` | perf(native): a paging list composes the page two away the other way once it has | 0/0 | 2/2 |
| #1283 | `feat/bloom-lang-extern-native-kotlin` | feat(native): an app's extern native module on Kotlin, a spec its object impleme | 4/6 | 2/2 |
| #1299 | `feat/native-extern-host` | feat(native): an app's native module object is emitted with the program (natives | 18/21 | 5/6 |
| #1324 | `feat/native-chip-empty-state` | feat(native): Chip, ChipRow and EmptyState on Kotlin, drawn as React Native's | 22/25 | 5/5 |
| #1345 | `feat/native-sparkline` | feat(native): Sparkline on Kotlin, drawn as React Native's | 22/25 | 8/8 |
| #1359 | `feat/native-skeleton` | feat(native): Skeleton and SkeletonGroup on Kotlin, drawn as React Native's | 6/13 | 1/1 |
| #1415 | `feat/native-trust-badge` | feat(native): TrustBadge(score) on Kotlin, drawn as React Native's | 15/25 | 12/12 |
| #1433 | `feat/native-hit-slop` | feat(native): .hitSlop and .allowsHitTesting on Kotlin, as React Native's hitSlo | 4/5 | 5/5 |
| #1437 | `feat/kotlin-screen-seed` | feat(native): a view's own colours on Kotlin, .colorPreset and .seed through Blo | 25/25 | 21/21 |
| #1464 | `feat/native-avatar-placeholder-color` | feat(native): an avatar's placeholderColor on Kotlin, the app's own fill for its | 13/14 | 4/4 |
| #1468 | `feat/native-stat-bar` | feat(native): StatBar on Kotlin, as Bloom's progress stat bar | 1/3 | 2/2 |
| #1469 | `fix/native-menu-trigger-hit-slop` | fix(native): .hitSlop on a menu's trigger widens the menu's press on Kotlin | 4/6 | 6/6 |
| #1471 | `fix/native-button-shape` | fix(native): a Button's .shape(.circle), .pill and .fit on Kotlin | 3/3 | 5/5 |
| #1486 | `feat/native-capped-chip-row` | feat(native): CappedChipRow on Kotlin, drawn as React Native's | 23/25 | 7/7 |
| #1487 | `fix/native-when-text-align` | fix(native): a text's .textAlign in a .when on Kotlin; a written edge in a .when | 4/4 | 4/4 |
| #1490 | `feat/native-settings-value` | feat(native): SettingsValue on Kotlin, drawn as React Native's | 2/2 | 2/2 |
| #1495 | `fix/native-empty-state-action-func` | fix(native): an EmptyState's action from the view's own func compiles on Kotlin | 22/25 | 8/8 |
| #1500 | `feat/native-badge` | feat(native): Badge on Kotlin; a badge's .icon(.group) names a glyph | 21/25 | 7/7 |
| #1504 | `feat/native-sheet-modifier` | feat(native): .sheet(open, { view }) presents Bloom's sheet on Kotlin | 5/5 | 2/2 |
| #1517 | `fix/native-disabled-no-fade` | fix(native): .disabled() on a view takes no input without fading it, as on React | 1/1 | 1/1 |
| #1529 | `feat/native-npm-bloom-modules` | feat(native): a Bloom module an npm package ships compiles into the app on Kotli | 11/17 | 2/2 |
| #1558 | `feat/native-http-okhttp` | feat(native): one OkHttp client for the app, with the anonymous mode OxyCore's A | 5/11 | 2/2 |
| #1656 | `codex/chat-native-typing-wave-trial` | Trial a native Android writing wave with one vector timeline | 19/25 | 3/4 |

## Android/Chat: lens, composer y drawer (3)

PRs con menos de la mitad de sus identificadores en la linea: 1.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1661 | `fix/ai-chat-header-safe-insets` | Extend chat surfaces behind system bars while protecting header controls | 3/6 | 1/1 |
| #1664 | `codex/android-drawer-reveal-motion` | Keep Android chat drawer navigation on the compositor | 7/9 | 1/1 |
| #1674 | `fix/composer-lens-material` | Use the shared Lens material for the composer backplate | 0/1 | 1/1 |

## Lenguaje y compilador (9)

PRs con menos de la mitad de sus identificadores en la linea: 4.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #970 | `fix/parity-web-image-tint-ids` | fix(language): the web parity harness counts an image's tint filter ids by their | 0/1 | 1/1 |
| #974 | `feat/language-list-entry-slots` | perf(language): a list entry's slots take nodes, drawn in the list's own tree | 2/8 | 1/2 |
| #1007 | `feat/bloom-lang-migrate-2` | feat(lang): bloom migrate targets Bloom 2.0 (phase D) | n/a | 286/288 |
| #1055 | `docs/bloom-lang-phase-f-hybrid` | docs(adr): Mention on bloom build android in hybrid mode, measured (section 7) | 0/0 | 4/4 |
| #1256 | `feat/codemod-rn-scroll-view` | feat(codemod): React Native's ScrollView outside a Screen is the language's Scro | 10/11 | 4/4 |
| #1320 | `perf/bloom-lang-modifier-chains` | perf(lang): a compiled chain of modifiers is one node, its constant runs built o | 2/18 | 6/6 |
| #1449 | `feat/lang-token-raw-init` | feat(lang): ColorPreset(rawValue:) reads a token from text; .colorPreset takes n | 0/4 | 1/1 |
| #1457 | `perf/lang-sparkline-alone` | perf(lang): Sparkline imports Bloom's sparkline alone, from /stat-bar | 1/2 | 1/1 |
| #1510 | `feat/lang-trust-badge-react` | feat(lang): TrustBadge(score) as a node, drawn by the React path | 1/1 | 1/1 |

## Rutas: @path y navigate (5)

PRs con menos de la mitad de sus identificadores en la linea: 0.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1349 | `feat/native-navigate` | feat(native): navigate and AppLayout on Kotlin, Mention's reveal drawer, @Enviro | 17/25 | 10/10 |
| #1381 | `feat/lang-route-path-attr` | feat(lang): @path on a Routable case, mention.org's /@username links | 15/25 | 26/26 |
| #1386 | `feat/native-route-path` | feat(native): @path on Kotlin, the route table filled and matched by template, r | 15/25 | 29/29 |
| #1511 | `fix/lang-navigate-string-href` | fix(lang): navigate pushes the path itself when its params fill the route's segm | 23/25 | 10/10 |
| #1660 | `fix/lens-submenu-accessibility` | Navigate native Lens submenus with Back and TalkBack | 18/25 | 1/1 |

## Datos: @Model/@Query en Kotlin y web (5)

PRs con menos de la mitad de sus identificadores en la linea: 1.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1290 | `feat/bloom-native-data-hooks` | feat(native): Data.bloom's view hooks on Compose | 25/25 | 9/9 |
| #1293 | `feat/bloom-native-data-sqlite` | feat(native): @Model records persist on Android through its own SQLite, held to  | 25/25 | 8/8 |
| #1294 | `fix/bloom-native-data-kotlin` | fix(native): Data.bloom on Kotlin: constrained extensions, overloads by label, h | 3/9 | 5/5 |
| #1302 | `feat/bloom-native-data-codec` | feat(native): a Codable @Model's records persist on Kotlin, written and read by  | 25/25 | 7/7 |
| #1356 | `perf/bloom-data-web-no-sqlite` | perf(lang): a web bundle with @Query or @Model carries no SQLite | 6/8 | 2/2 |

## Libreria React (se retira o se queda como runtime legado) (5)

PRs con menos de la mitad de sus identificadores en la linea: 1.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #807 | `feat/663-rating-stepper-public-scope` | fix(appearance): make rating size follow scope | 7/8 | 1/1 |
| #808 | `feat/663-segmented-control-public-scope` | test(appearance): verify segmented control size scope | 2/2 | 1/1 |
| #809 | `feat/663-select-public-scope` | test(public-parts): classify component size scopes | n/a | 60/62 |
| #1311 | `fix/date-chip-digits` | fix(date-picker): a date can be typed on a phone's number pad, on React Native a | 21/25 | 6/6 |
| #1689 | `perf/boot-interaction-modules` | perf(toast, date-picker): interaction-only parts load when first needed, not at  | 7/25 | 2/2 |

## VM de Bloom en ART (experimental) (1)

PRs con menos de la mitad de sus identificadores en la linea: 0.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1193 | `feat/bloom-vm-android` | feat(vm): the Bloom VM on ART, patchable store builds and views under Compose (A | n/a | 203/222 |

## iOS/SwiftUI (despues) (1)

PRs con menos de la mitad de sus identificadores en la linea: 0.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1076 | `feat/bloom-native-swiftui` | feat(lang): the Swift backend, .bloom to Swift + SwiftUI, the iOS runtime and th | n/a | 115/115 |

## CI y repositorio (3)

PRs con menos de la mitad de sus identificadores en la linea: 1.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1232 | `ci/reduce-runner-load` | ci: drafts run no suite; language-only PRs skip Jest and host Android variants | 3/12 | 1/1 |
| #1257 | `ci/rerun-orphaned-merge-group` | ci: re-run a merge-group run force-cancelled on attempt 1 that left its queue en | 4/6 | 1/1 |
| #1516 | `chore/oxy-platforms-copyright` | chore(legal): update copyright holder to Oxy Platforms, Inc. | 0/0 | 1/1 |

## Docs y VS Code (1)

PRs con menos de la mitad de sus identificadores en la linea: 0.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1425 | `feat/vscode-bloom-file-icon` | feat(vscode): show the Bloom mark as the file icon of .bloom files (0.1.1) | 1/2 | 1/1 |

## Otros (2)

PRs con menos de la mitad de sus identificadores en la linea: 0.

| PR | rama | titulo | ident | cherry+/unicos |
|---|---|---|---|---|
| #1085 | `dependabot/npm_and_yarn/packages/highlightjs-bloom/esbuild-0.28.1` | chore(deps-dev): Bump esbuild from 0.27.7 to 0.28.1 in /packages/highlightjs-blo | 0/0 | 1/1 |
| #1632 | `codex/dom-css-minifier` | fix(dom): preserve CSS selector and calc whitespace | 1/2 | 1/3 |

## Orden sugerido para portar

1. Web DOM, modificadores y correcciones (`.borderStyle` #1314, `.textAlign` #1316, `.cursor` #1317, `.pressFade` #1318, corner #1329, role opacity #1360, press role #1439...): son de 1 commit cada una y casi sin identificadores presentes.
2. Web DOM, componentes (Image #1435, Video #1442, ActionBar #1427, Sparkline #1332, TrustBadge #1410, Avatar/AvatarGroup #1327/#1330, ListItem #1389, Field #1396) y estructura (shell #1308, sidebar #1366, screen #1285).
3. Android/Kotlin: StatBar #1468, hitSlop de menu #1469, okhttp #1558, navegacion #1349/#1386.
4. Datos y rutas (@Model #1290/#1293/#1302, @path #1381/#1386) y lenguaje (#1007 migrate, #1334 tema de la app).
5. iOS, VM en ART y las demas, cuando toque.

Antes de portar cada una: cherry-pick sobre la linea final, `cargo test --workspace`, jest de `bloom-language`, generadores en limpio y build Android+web.