# Auditoria de valor nativo de ramas y PRs, 2026-12-05

Pregunta del dueño: de todas las ramas y PRs, hay cosas nativas que debamos poner en el nuevo Bloom? Linea de comparacion: `claude/toolbar-rename` @ `631037bec` (avanza; la auditoria debe repetirse con el hash final del integrador). Recuperacion: bundle `/Users/nate/Developer/OxyHQ/.android-build/backups/bloom-all-20261205.bundle` y `refs/pull/N/head` en GitHub.

## Metodo y limites (leer antes de fiarse)

- `git cherry` y cobertura por contenido (ver `branch-triage-2026-12.md`).
- `merge-tree`: fusion en seco de cada rama sobre toolbar-rename; `conflictos` = archivos que ambas lineas cambiaron (nuestra linea rehizo la zona), no es dificultad semantica.
- `ident a/b`: de los identificadores nuevos de la rama (fn, fun, function, tests, const) cuantos existen en toolbar-rename. Es una heuristica de presencia: **no se ha probado en dispositivo ni con `cargo test -p bloom_native`** para esta auditoria. Un `ya esta` significa que el codigo con esos nombres esta, no que se haya verificado el comportamiento.
- No se ha portado nada todavia: la regla era esperar a que el integrador cierre sus fusiones y a que avise del hash final.

## Resumen

| Grupo | Estado | Valor | Esfuerzo | Riesgo | Recomendacion |
|---|---|---|---|---|---|
| 1. Android/Compose: runtime compilado (crates/native Kotlin) | ya esta | alto (ya aportado) | - | - | Descartar la rama: la capacidad ya vive en la linea. |
| 2. Android: lens/blur/modal/scroll (android/lens-*, bloom-lens) | ya esta | alto (ya aportado) | - | - | Descartar (A: parches ya en toolbar-rename). |
| 3. Android: lens en la libreria React (fix/*lens*, header insets, floating composer, screen blur) | mayormente cubierto; obsoleto con la limpieza React | bajo | bajo | bajo | Descartar: tocan `src/` (libreria React vieja, que se retira) o ya estan (ident 17-24/25). |
| 4. Android: drawer reveal, typing wave, mic meter (Compose y React) | parcial; solo libreria React + android/src | medio | medio | medio | Portar despues si se quiere en el lenguaje (el motion nativo del drawer y la onda de escritura): hoy viven como codigo de `src/` + android/src del modulo viejo; en el lenguaje ya hay 7/9 y 17-25/25 identificadores. |
| 5. Suggestion stack / deck (nativo) | ya esta (perf/native-suggestion-stack fusionada) ; parity y scrollable: solo libreria React | bajo | - | - | Descartar `feat/scrollable-suggestion-stack` y `fix/native-suggestion-stack-parity` (src/ React, ident 22-24/25 ya presentes). |
| 6. Web/DOM: runtime y render del lenguaje (bloom-language/src/dom) | casi todo ya esta; FALTA el tema de la app | medio-alto | medio | medio | `codex/dom-host-theme` (App(theme:) en Package. |
| 7. Compilador: standalone apps y release | ya esta (excepto insets de composer) | medio | bajo | bajo | `feat/standalone-native-build-targets`, `standalone-bloom-app-defaults`, `standalone-chat-sidebar`: ya (ident 14/14, 21/21, 24/25). |
| 8. iOS/SwiftUI/Apple (crates/native Swift, BloomUI iOS) | falta (iOS no esta en la linea) | alto para OxyOS/iOS despues; cero para Android/web ahora | alto (ramas de 14 a 115 commits, 45-157 archivos en conflicto) | alto | NO portar ahora (el dueño: Android y web primero). |

Unica capacidad de Android/web que falta en la linea (valor medio-alto): **`codex/dom-host-theme`** (`b2f9efc34`, solo bundle), el tema de la app en `Package.bloom` para el DOM. Se probo el cherry-pick y no cierra limpio, asi que queda como «portar despues» con la rama archivada. Todo lo demas de Android/web ya esta o es de la libreria React que se retira.

## 1. Android/Compose: runtime compilado (crates/native Kotlin)

- Estado: ya esta. Valor: alto (ya aportado). Esfuerzo: -. Riesgo: -.
- Recomendacion: Descartar la rama: la capacidad ya vive en la linea. Borrar local.
- Evidencia: Los identificadores nuevos de cada rama (fn/fun/tests) aparecen casi todos en toolbar-rename (21-25 de 25); los conflictos de merge-tree son los mismos archivos rehechos en nuestra linea (Views.kt, Settings.kt, kotlin.rs). `android-scaled-type` no cambia el arbol al fusionar.
- Ramas:
  - `codex/android-bloom-button-shape` `49f8547cd` (refs/pull/1614 ; origin/codex/android-bloom-button-shape, #1614O) [ident 2/2, merge-tree: 3 conflictos]
  - `codex/android-measured-islands` `b9c61be1f` (refs/pull/1619 ; origin/codex/android-measured-islands, #1619O) [ident 9/10, merge-tree: 4 conflictos]
  - `codex/android-hosted-slots` `1ecae5048` (refs/pull/1627 ; origin/codex/android-hosted-slots, #1627O) [ident 21/22, merge-tree: 5 conflictos]
  - `codex/android-hosted-settings-select` `eef590f49` (refs/pull/1637 ; origin/codex/android-hosted-settings-select, #1637O) [ident 24/25, merge-tree: 8 conflictos]
  - `codex/android-grouped-section-separator` `a120fa512` (refs/pull/1639 ; origin/codex/android-grouped-section-separator, #1639O) [ident 24/25, merge-tree: 6 conflictos]
  - `codex/android-settings-select` `69c4e1d03` (solo bundle) [ident 3/3, merge-tree: 4 conflictos]
  - `codex/android-scaled-type` `9ba911916` (refs/pull/1612 ; origin/codex/android-scaled-type, #1612O) [ident 0/0, merge-tree: 0 conflictos]
  - `codex/native-call-glyphs` `fe54b646e` (refs/pull/1616 ; origin/codex/native-call-glyphs, #1616O) [ident 3/3, merge-tree: 6 conflictos]
  - `codex/native-text-test-semantic` `1c6e3ab1c` (refs/pull/1629 ; origin/codex/native-text-test-semantic, #1629O) [ident 2/2, merge-tree: 2 conflictos]

## 2. Android: lens/blur/modal/scroll (android/lens-*, bloom-lens)

- Estado: ya esta. Valor: alto (ya aportado). Esfuerzo: -. Riesgo: -.
- Recomendacion: Descartar (A: parches ya en toolbar-rename). Borrar local.
- Evidencia: `git cherry` marca todos sus parches como presentes en toolbar-rename.
- Ramas:
  - `perf/android-modal-backdrop` `7560b9ef5` (solo bundle) [merge-tree: 3 conflictos]
  - `perf/android-glass-frame-work` `c57e31671` (solo bundle) [merge-tree: 1 conflictos]
  - `fix/native-progressive-mask` `06ba71793` (solo bundle) [merge-tree: 8 conflictos]
  - `fix/android-neutral-in-place-lens` `51fb12107` (solo bundle) [merge-tree: 13 conflictos]
  - `fix/android-scroll-linked-view` `7aa3d03dd` (refs/pull/1676 ; origin/fix/android-scroll-linked-view, #1676O) [merge-tree: 1 conflictos]
  - `fix/matched-sheet-exterior-light` `cd0a6e0c0` (solo bundle) [merge-tree: 0 conflictos]
  - `feat/lens-matched-sheet-engine` `719611ad3` (solo bundle) [merge-tree: 8 conflictos]
  - `feat/matched-sheet-predictive-host` `2f9f6be46` (solo bundle) [merge-tree: 1 conflictos]

## 3. Android: lens en la libreria React (fix/*lens*, header insets, floating composer, screen blur)

- Estado: mayormente cubierto; obsoleto con la limpieza React. Valor: bajo. Esfuerzo: bajo. Riesgo: bajo.
- Recomendacion: Descartar: tocan `src/` (libreria React vieja, que se retira) o ya estan (ident 17-24/25). Excepcion: `fix/android-screen-blur-on-demand` toca android/lens-* (3/3 ya presentes).
- Evidencia: Evidencia de directorios: casi todo en `src/` (React) y `bloom-lens`. Lo que no aparece en la linea (composer-lens-material 0/1, page-footer 0/3, header-insets 3/6) es codigo de la libreria React, no del lenguaje.
- Ramas:
  - `fix/android-screen-blur-on-demand` `91d2df1cd` (solo bundle) [ident 3/3, merge-tree: 5 conflictos]
  - `fix/lens-submenu-accessibility` `4790b0e40` (refs/pull/1660 ; origin/fix/lens-submenu-accessibility, #1660O) [ident 18/25, merge-tree: 4 conflictos]
  - `fix/composer-attachment-lens` `1b80c81cf` (refs/pull/1670 ; origin/fix/composer-attachment-lens, #1670O) [ident 7/8, merge-tree: 4 conflictos]
  - `fix/composer-lens-material` `7fc376cfd` (refs/pull/1674 ; origin/fix/composer-lens-material, #1674O) [ident 0/1, merge-tree: 2 conflictos]
  - `fix/floating-chat-composer` `a4d7743a0` (refs/pull/1678 ; origin/fix/floating-chat-composer, #1678O) [ident 1/1, merge-tree: 1 conflictos]
  - `fix/ai-chat-header-safe-insets` `e9887f237` (refs/pull/1661 ; origin/fix/ai-chat-header-safe-insets, #1661O) [ident 3/6, merge-tree: 8 conflictos]
  - `fix/bloom-includes-android-lens` `fc69121bb` (refs/pull/1658 ; origin/fix/bloom-includes-android-lens, #1658O) [ident 0/0, merge-tree: 6 conflictos]
  - `fix/menu-anchor-clearance` `a7ff5199a` (solo bundle) [ident 1/1, merge-tree: 3 conflictos]
  - `fix/conversation-sidebar-tool-buttons` `dec7a3030` (solo bundle) [ident 17/18, merge-tree: 7 conflictos]
  - `feat/android-keyboard-content` `f4f4e127d` (solo bundle) [ident 25/25, merge-tree: 7 conflictos]
  - `feat/lens-native-surfaces` `6dce9013e` (solo bundle) [ident 21/25, merge-tree: 33 conflictos]
  - `codex/page-footer-inline-no-elevation` `09464dc3f` (solo bundle) [ident 0/3, merge-tree: 2 conflictos]
  - `codex/message-controls-accessibility` `fc3a54f27` (refs/pull/1651 ; origin/codex/message-controls-accessibility, #1651O) [ident 3/3, merge-tree: 0 conflictos]

## 4. Android: drawer reveal, typing wave, mic meter (Compose y React)

- Estado: parcial; solo libreria React + android/src. Valor: medio. Esfuerzo: medio. Riesgo: medio.
- Recomendacion: Portar despues si se quiere en el lenguaje (el motion nativo del drawer y la onda de escritura): hoy viven como codigo de `src/` + android/src del modulo viejo; en el lenguaje ya hay 7/9 y 17-25/25 identificadores. Conservar archive.
- Evidencia: Los cambios son en `src/` y `android/src` (modulo Expo viejo). No hay equivalente compilado probado en dispositivo.
- Ramas:
  - `codex/android-drawer-reveal-motion` `11d70c308` (refs/pull/1664 ; origin/codex/android-drawer-reveal-motion, #1664O) [ident 7/9, merge-tree: 2 conflictos]
  - `codex/chat-native-typing-wave-trial` `c5ad267aa` (refs/pull/1656 ; origin/codex/chat-native-typing-wave-trial, #1656O) [ident 19/25, merge-tree: 10 conflictos]
  - `codex/chat-typing-wave` `53613e8f1` (solo bundle) [ident 18/25, merge-tree: 15 conflictos]
  - `codex/chat-web-typing-wave` `c7869b8fb` (refs/pull/1655 ; origin/codex/chat-web-typing-wave, #1655O) [ident 17/17, merge-tree: 8 conflictos]
  - `codex/chat-composer-mic-meter` `0224af27b` (refs/pull/1650 ; origin/codex/chat-composer-mic-meter, #1650O) [ident 25/25, merge-tree: 10 conflictos]

## 5. Suggestion stack / deck (nativo)

- Estado: ya esta (perf/native-suggestion-stack fusionada) ; parity y scrollable: solo libreria React. Valor: bajo. Esfuerzo: -. Riesgo: -.
- Recomendacion: Descartar `feat/scrollable-suggestion-stack` y `fix/native-suggestion-stack-parity` (src/ React, ident 22-24/25 ya presentes). La linea deck-snap (claude/*) es la vigente.
- Ramas:
  - `perf/native-suggestion-stack` `b6c0e21dc` (refs/pull/1677, #1677M) [merge-tree: 8 conflictos]
  - `feat/scrollable-suggestion-stack` `6057deb97` (refs/pull/1675 ; origin/feat/scrollable-suggestion-stack, #1675O) [ident 22/25, merge-tree: 9 conflictos]
  - `fix/native-suggestion-stack-parity` `bc35d443d` (solo bundle) [ident 24/25, merge-tree: 9 conflictos]
  - `fix/welcome-message-material` `80fd11068` (solo bundle) [ident 22/25, merge-tree: 22 conflictos]

## 6. Web/DOM: runtime y render del lenguaje (bloom-language/src/dom)

- Estado: casi todo ya esta; FALTA el tema de la app. Valor: medio-alto. Esfuerzo: medio. Riesgo: medio.
- Recomendacion: `codex/dom-host-theme` (App(theme:) en Package.bloom: el DOM dibuja el tema propio de la app; faltan theme_sheets, preset_sheet, SHEET_WAIT_MS): NO se porto: se probo `git cherry-pick f132568ed` sobre toolbar-rename y no cierra limpio (8 archivos con conflicto de contenido: bloomc dom.rs, lang package.rs y dom_runtime.rs, generate.ts, styles.generated.ts, index.ts, y add/add en `src/dom/theme.ts` y su test, porque la linea ya tiene otro `theme.ts` distinto: los scopes de color por vista `5e8975f74`). Portar despues, a mano: anadir `App(theme:, themeStorageKey:)` en `Package.bloom` y hornear bloom.css por preset, reutilizando el motor de la linea; conservar la rama archivada. `dom-css-minifier` (1/2, minificar CSS con parser): parcial, valor bajo, portar despues. El resto (grouped separators, scope paints, semantic text, text field, glass presentation, menu tonal, button decoration, connection notice): ya esta (ident 21-25/25).
- Evidencia: `dom-host-theme` no esta en GitHub: solo en el bundle (y su worktree con 16 archivos sin commitear, parche en bloom-wip-patches).
- Ramas:
  - `codex/dom-host-theme` `b2f9efc34` (solo bundle) [ident 12/24, merge-tree: 13 conflictos]
  - `codex/dom-css-minifier` `1cbdb3351` (refs/pull/1632 ; origin/codex/dom-css-minifier, #1632O) [ident 1/2, merge-tree: 2 conflictos]
  - `codex/dom-grouped-separators` `684635a6d` (refs/pull/1649 ; origin/codex/dom-grouped-separators, #1649O) [ident 25/25, merge-tree: 13 conflictos]
  - `codex/dom-scope-paints` `9ed9c0e77` (refs/pull/1611 ; origin/codex/dom-scope-paints, #1611O) [ident 25/25, merge-tree: 14 conflictos]
  - `codex/dom-semantic-text` `f38b8a52d` (refs/pull/1631 ; origin/codex/dom-semantic-text, #1631O) [ident 9/9, merge-tree: 3 conflictos]
  - `feat/dom-text-field` `86ef420bb` (refs/pull/1671 ; origin/feat/dom-text-field, #1671O) [ident 25/25, merge-tree: 12 conflictos]
  - `fix/compiled-dom-glass-presentation` `66bb21976` (solo bundle) [ident 21/21, merge-tree: 6 conflictos]
  - `feat/standalone-menu-tonal` `67b6d6f7b` (solo bundle) [ident 7/7, merge-tree: 2 conflictos]
  - `feat/language-button-decoration` `bd6735778` (solo bundle) [ident 7/7, merge-tree: 6 conflictos]
  - `feat/default-connection-notice` `5e185478d` (refs/pull/1665 ; origin/feat/default-connection-notice, #1665O) [ident 13/14, merge-tree: 9 conflictos]
  - `codex/compiled-message-link` `f1fd8e577` (refs/pull/1642 ; origin/codex/compiled-message-link, #1642O) [ident 9/9, merge-tree: 0 conflictos]

## 7. Compilador: standalone apps y release

- Estado: ya esta (excepto insets de composer). Valor: medio. Esfuerzo: bajo. Riesgo: bajo.
- Recomendacion: `feat/standalone-native-build-targets`, `standalone-bloom-app-defaults`, `standalone-chat-sidebar`: ya (ident 14/14, 21/21, 24/25). `standalone-composer-insets`, `fix/standalone-system-header`, `compiled-screen-lens`: tocan Kotlin/Swift ya rehechos (conflictos Chrome.kt/Navigation.kt); la parte Android esta en la linea (compiled-screen-lens 12/15). Las ramas `release-*` son bumps de version ya superados: descartar.
- Evidencia: `standalone-composer-insets` (0/1) y `system-header` son sobre todo Swift; revisar el lado Kotlin cuando se haga el trabajo de insets de composer en Android.
- Ramas:
  - `feat/standalone-native-build-targets` `295c93115` (solo bundle) [ident 14/14, merge-tree: 6 conflictos]
  - `feat/standalone-bloom-app-defaults` `936937165` (solo bundle) [ident 21/21, merge-tree: 17 conflictos]
  - `feat/standalone-chat-sidebar` `4aef9ad88` (solo bundle) [ident 24/25, merge-tree: 18 conflictos]
  - `feat/standalone-composer-insets` `d24cfc751` (solo bundle) [ident 0/1, merge-tree: 6 conflictos]
  - `fix/standalone-system-header` `d85b53606` (solo bundle) [ident 0/0, merge-tree: 1 conflictos]
  - `fix/compiled-screen-lens` `1af263468` (solo bundle) [ident 12/15, merge-tree: 10 conflictos]
  - `codex/release-bloom-24-4` `43271bd4c` (solo bundle) [merge-tree: 7 conflictos]
  - `codex/release-bloom-compiler-1-23` `19def3292` (solo bundle) [merge-tree: 4 conflictos]
  - `codex/release-gemies-ui` `21dc72b49` (solo bundle) [merge-tree: 54 conflictos]
  - `codex/local-media-hold-sdk-candidate` `c415f2e1b` (solo bundle) [merge-tree: 6 conflictos]
  - `codex/local-attachment-dom-integration` `6d2e8eada` (solo bundle) [merge-tree: 24 conflictos]
  - `codex/local-message-link-integration` `3313c4c74` (solo bundle) [merge-tree: 27 conflictos]

## 8. iOS/SwiftUI/Apple (crates/native Swift, BloomUI iOS)

- Estado: falta (iOS no esta en la linea). Valor: alto para OxyOS/iOS despues; cero para Android/web ahora. Esfuerzo: alto (ramas de 14 a 115 commits, 45-157 archivos en conflicto). Riesgo: alto.
- Recomendacion: NO portar ahora (el dueño: Android y web primero). Conservar como `archive/` las puntas maximales: `codex/verified-apple-compiler-integration` (106), `codex/gemies-swift-island` (115, PR #1076), `codex/gemies-local-apple-select` (84), `codex/local-gemies-ios-runtime-check` (91), `fix/compile-swift-view-glass` (35), `codex/swiftui-intrinsic-frame` (44) y las demas del grupo estan contenidas en ellas. Mapa: ver triage (categoria E).
- Evidencia: Apple: las puntas B estan en GitHub (refs/pull); las C (`gemies-local-apple-select`, `local-gemies-ios-runtime-check`, `verified-apple-compiler-integration`, `fix/compile-swift-view-glass`) SOLO en el bundle: archivarlas.
- Ramas:
  - `codex/verified-apple-compiler-integration` `f72fca0b2` (solo bundle) [merge-tree: 152 conflictos]
  - `codex/gemies-swift-island` `1690e6fa9` (refs/pull/1076 ; origin/feat/bloom-native-swiftui, #1076O) [merge-tree: 387 conflictos]
  - `codex/gemies-local-apple-select` `28ba89975` (solo bundle) [merge-tree: 118 conflictos]
  - `codex/local-gemies-ios-runtime-check` `309edd68d` (solo bundle) [merge-tree: 120 conflictos]
  - `fix/compile-swift-view-glass` `54dd54c2c` (solo bundle) [ident 25/25, merge-tree: 51 conflictos]
  - `codex/swiftui-intrinsic-frame` `ed9cfe47a` (refs/pull/1652 ; origin/codex/swiftui-intrinsic-frame, #1652O) [merge-tree: 46 conflictos]
  - `codex/swiftui-intrinsic-island` `1b718bf8f` (refs/pull/1615 ; origin/codex/swiftui-intrinsic-island, #1615O) [merge-tree: 51 conflictos]
  - `codex/swiftui-book-controls` `6c0fc8fcb` (refs/pull/1621 ; origin/codex/swiftui-book-controls, #1621O) [merge-tree: 57 conflictos]
  - `codex/swiftui-call` `4c0a568cc` (refs/pull/1620 ; origin/codex/swiftui-call, #1620O) [merge-tree: 57 conflictos]
  - `codex/swiftui-exchange-layout` `57fe64661` (refs/pull/1613 ; origin/codex/swiftui-exchange-layout, #1613O) [merge-tree: 51 conflictos]
  - `codex/swiftui-file-private` `41f8f3474` (refs/pull/1643 ; origin/codex/swiftui-file-private, #1643O) [merge-tree: 53 conflictos]
  - `codex/swift-string-ranges` `2d93d95e4` (refs/pull/1622 ; origin/codex/swift-string-ranges, #1622O) [merge-tree: 51 conflictos]
  - `feat/swiftui-connection-frame` `b75d30087` (refs/pull/1666 ; origin/feat/swiftui-connection-frame, #1666O) [merge-tree: 57 conflictos]
  - `feat/ios-keyboard-content` `9e701c610` (solo bundle) [merge-tree: 8 conflictos]
  - `feat/standalone-apple-sidebar` `b7e5be883` (solo bundle) [ident 2/2, merge-tree: 0 conflictos]
  - `fix/swiftui-exclusive-map-press` `9185ace9a` (solo bundle) [merge-tree: 0 conflictos]
  - `codex/lean-settings-pages` `5c54f2761` (refs/pull/1628 ; origin/codex/lean-settings-pages, #1628O) [merge-tree: 53 conflictos]

## Correccion: PRs abiertas de la linea nueva que no tienen rama local (92)

La primera version de esta auditoria solo miro las ramas locales. Las PRs abiertas que existen solo en GitHub (92, del 1 de diciembre: `feat/bloom-dom-*`, `feat/native-*`, `fix/bloom-dom-*`, `perf/bloom-*`, `feat/lang-*`, mas #1007, #1055, #1076, #1193, #1209, #1232, #1256, #1257, #1425, #1516, #1558, #1689 y otras) NO estan cubiertas por `git cherry` (todas con parches ausentes en toolbar-rename) y no son de Codex. Con la misma heuristica de identificadores (ver metodo): 49 PRs con casi todo presente (probablemente aterrizaron por otra via), 74 con partes ausentes. Estado: **parcial; valor medio-alto en web (renderer DOM)**.

Ausentes con mas claridad (ident bajo): `.borderStyle` (#1314), `.textAlign` (#1316), `.cursor` (#1317), `.pressFade` (#1318), corner sin clip (#1329), `.task` en rama (#1347), digitos y opacidad (#1348), icon box (#1350), role opacity oklab (#1360), props por defecto (#1404), press role (#1439), `ColorPreset(rawValue:)` (#1449), ternario de vistas (#1452), y en el DOM: Sparkline, AvatarGroup, Avatar, Image, Video, ActionBar, TrustBadge, ListItem, Field (los PRs #1327 a #1442 tienen 5 a 17 de 25 identificadores presentes). En Kotlin: StatBar (#1468), hitSlop de menu (#1469), http okhttp (#1558).

Recomendacion: **no cerrar ni borrar** estas PRs ni sus ramas; el dueño debe decidir portar en bloque (por tema: DOM modifiers, DOM componentes, Kotlin componentes) o cerrarlas despues de comprobar cada una. Lista exacta en `bloom-github-dryrun.md`.
