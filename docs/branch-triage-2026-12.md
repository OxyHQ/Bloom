# Triage de ramas de Bloom, 2026-12-05

Base de comparacion: `claude/toolbar-rename` @ `3c4fbce2e` (instantanea; avanza cada hora) y `origin/main` @ `ce354145c`. Copia de seguridad: `/Users/nate/Developer/OxyHQ/.android-build/backups/bloom-all-20261205.bundle` (verificado, historia completa). Parches sin commitear de worktrees: `bloom-wip-patches-20261205/`.

## Recuento por categoria

| Categoria | Ramas |
|---|---|
| A cubierta/duplicada (parche o contenido ya en toolbar-rename, o PR squash-fusionada) | 54 |
| B unica pero recuperable desde GitHub (tip en refs/pull u origin), tip maximal | 26 |
| C unica SOLO en local, tip maximal -> archive/ | 32 |
| D obsoleta: ancestro de toolbar-rename / PR cerrada sin fusionar con tip en GitHub | 8 |
| E contenida en otra rama (ancestro de un tip B/C): borrable, su historia sigue en la rama mayor | 34 |
| X ramas claude/* activas (fase B, no se borran) | 10 |
| main | 1 |

Columnas: `u_tb`/`u_om` = commits unicos frente a toolbar-rename / origin/main; `cherry` = commits cuyo parche NO esta en toolbar-rename; `cobertura` = si los archivos de esos commits son iguales en el tip de toolbar-rename; `PR` = #n con O(pen)/M(erged)/C(losed); `GitHub` = ref donde vive el tip; `wt` = worktree donde esta checked out (y archivos sin commitear).

## X ramas claude/* activas (fase B, no se borran) (10)

| rama | tip | fecha | u_tb | u_om | cherry | cobertura | PR | GitHub | wt | recomendacion |
|---|---|---|---|---|---|---|---|---|---|---|
| `claude/ambient` | 6f5ae6345 | 2026-12-05 | 0 | 271 | 0 | n/a | - | no | ~O/Bloom/.worktrees/ambient dirty=0 | Activa (otro agente): fusionar en fase B segun plan; no tocar |
| `claude/bloom-integration` | e073ba633 | 2026-12-05 | 3 | 279 | 0 | patch | - | no | ~O/Bloom/.worktrees/integration dirty=0 | Activa (otro agente): fusionar en fase B segun plan; no tocar |
| `claude/chat-nodes` | c783c9cc3 | 2026-12-05 | 0 | 267 | 0 | n/a | - | no | ~O/Bloom/.worktrees/chat-nodes dirty=0 | Activa (otro agente): fusionar en fase B segun plan; no tocar |
| `claude/composer-blur` | ab4d564ff | 2026-12-05 | 3 | 315 | 3 | no(22/22f) | - | no | ~O/Bloom/.worktrees/composer-blur dirty=0 | Activa (otro agente): fusionar en fase B segun plan; no tocar |
| `claude/deck-snap` | 63133cf66 | 2026-12-05 | 6 | 318 | 6 | no(8/8f) | - | no | ~O/Bloom/.worktrees/deck-snap dirty=1 | Activa (otro agente): fusionar en fase B segun plan; no tocar |
| `claude/deck-snap-dom` | 2c1dd6075 | 2026-12-05 | 0 | 316 | 0 | n/a | - | no | ~O/Bloom/.worktrees/deck-snap-dom dirty=6 | Activa (otro agente): fusionar en fase B segun plan; no tocar |
| `claude/dom-app` | 59986a88f | 2026-12-05 | 3 | 320 | 3 | no(17/17f) | - | no | ~O/Bloom/.worktrees/dom-app dirty=0 | Activa (otro agente): fusionar en fase B segun plan; no tocar |
| `claude/dom-web` | 3ff8a880b | 2026-12-05 | 0 | 277 | 0 | n/a | - | no | ~O/Bloom/.worktrees/dom-web dirty=0 | Activa (otro agente): fusionar en fase B segun plan; no tocar |
| `claude/menu-morph` | 4fa253cc5 | 2026-12-05 | 2 | 314 | 2 | no(8/8f) | - | no | ~O/Bloom/.worktrees/menu-morph dirty=0 | Activa (otro agente): fusionar en fase B segun plan; no tocar |
| `claude/toolbar-rename` | 1ada6522e | 2026-12-05 | 2 | 326 | 2 | no(16/16f) | - | no | ~O/Bloom/.worktrees/sheet-optical-scope dirty=16 | Activa (otro agente): fusionar en fase B segun plan; no tocar |

## C unica SOLO en local, tip maximal -> archive/ (32)

| rama | tip | fecha | u_tb | u_om | cherry | cobertura | PR | GitHub | wt | recomendacion |
|---|---|---|---|---|---|---|---|---|---|---|
| `codex/android-settings-select` | 69c4e1d03 | 2026-12-03 | 1 | 1 | 1 | no(4/6f) | - | no |  | Conservar como archive/codex/android-settings-select (solo local, tip maximal) |
| `codex/chat-typing-wave` | 53613e8f1 | 2026-12-04 | 3 | 3 | 3 | no(27/33f) | - | no |  | Conservar como archive/codex/chat-typing-wave (solo local, tip maximal) |
| `codex/dom-host-theme` | b2f9efc34 | 2026-12-03 | 3 | 3 | 2 | no(24/26f) | - | no | ~O/Bloom/.worktrees/dom-host-theme dirty=16 | Conservar como archive/codex/dom-host-theme (solo local, tip maximal) |
| `codex/gemies-local-apple-select` | 28ba89975 | 2026-12-03 | 84 | 84 | 60 | no(191/608f) | - | no | ~O/Bloom/.worktrees/gemies-combined-apple-select dirty=0 | Conservar como archive/codex/gemies-local-apple-select (solo local, tip maximal) |
| `codex/local-attachment-dom-integration` | 6d2e8eada | 2026-12-04 | 46 | 46 | 31 | no(154/373f) | - | no | ~O/Bloom/.worktrees/attachment-dom-integration dirty=0 | Conservar como archive/codex/local-attachment-dom-integration (solo local, tip maximal) |
| `codex/local-gemies-ios-runtime-check` | 309edd68d | 2026-12-04 | 91 | 91 | 63 | no(193/618f) | - | no | ~O/Bloom/.worktrees/swiftui-font-integration dirty=0 | Conservar como archive/codex/local-gemies-ios-runtime-check (solo local, tip maximal) |
| `codex/local-media-hold-sdk-candidate` | c415f2e1b | 2026-12-03 | 8 | 8 | 5 | no(17/71f) | - | no | ~O/Bloom/.worktrees/media-hold-sdk-candidate dirty=0 | Conservar como archive/codex/local-media-hold-sdk-candidate (solo local, tip maximal) |
| `codex/local-message-link-integration` | 3313c4c74 | 2026-12-03 | 45 | 45 | 32 | no(151/376f) | - | no | ~O/Bloom/.worktrees/message-link-integration dirty=0 | Conservar como archive/codex/local-message-link-integration (solo local, tip maximal) |
| `codex/page-footer-inline-no-elevation` | 09464dc3f | 2026-12-04 | 1 | 1 | 1 | no(3/3f) | - | no | ~O/Bloom/.worktrees/page-footer-inline dirty=1 | Conservar como archive/codex/page-footer-inline-no-elevation (solo local, tip maximal) |
| `codex/release-bloom-24-4` | 43271bd4c | 2026-12-03 | 2 | 2 | 2 | no(7/9f) | - | no | ~O/Bloom/.worktrees/release-bloom-24-4 dirty=0 | Conservar como archive/codex/release-bloom-24-4 (solo local, tip maximal) |
| `codex/release-bloom-compiler-1-23` | 19def3292 | 2026-12-03 | 4 | 4 | 3 | no(16/119f) | - | no | ~O/Bloom/.worktrees/release-compiler-1-23 dirty=0 | Conservar como archive/codex/release-bloom-compiler-1-23 (solo local, tip maximal) |
| `codex/release-gemies-ui` | 21dc72b49 | 2026-12-03 | 7 | 7 | 6 | no(94/258f) | - | no | ~O/Bloom/.worktrees/gemies-ui-release dirty=0 | Conservar como archive/codex/release-gemies-ui (solo local, tip maximal) |
| `codex/verified-apple-compiler-integration` | f72fca0b2 | 2026-12-04 | 106 | 106 | 70 | no(206/730f) | - | no | ~O/Bloom/.worktrees/verified-apple-compiler-integration dirty=0 | Conservar como archive/codex/verified-apple-compiler-integration (solo local, tip maximal) |
| `feat/ios-keyboard-content` | 9e701c610 | 2026-12-04 | 2 | 165 | 1 | no(10/18f) | - | no | ~O/Bloom/.worktrees/ios-keyboard-content dirty=0 | Conservar como archive/feat/ios-keyboard-content (solo local, tip maximal) |
| `feat/language-button-decoration` | bd6735778 | 2026-12-04 | 4 | 122 | 1 | no(5/6f) | - | no | ~O/Bloom/.worktrees/native-button-decoration dirty=1 | Conservar como archive/feat/language-button-decoration (solo local, tip maximal) |
| `feat/lens-native-surfaces` | 6dce9013e | 2026-12-04 | 3 | 3 | 1 | no(31/35f) | - | no | ~O/Bloom/.worktrees/lens-native-surfaces dirty=0 | Conservar como archive/feat/lens-native-surfaces (solo local, tip maximal) |
| `feat/standalone-apple-sidebar` | b7e5be883 | 2026-12-04 | 1 | 193 | 1 | no(2/7f) | - | no | ~O/Bloom/.worktrees/standalone-apple-sidebar dirty=0 | Conservar como archive/feat/standalone-apple-sidebar (solo local, tip maximal) |
| `feat/standalone-bloom-app-defaults` | 936937165 | 2026-12-04 | 5 | 17 | 1 | no(9/9f) | - | no | ~O/Bloom/.worktrees/native-app-defaults dirty=0 | Conservar como archive/feat/standalone-bloom-app-defaults (solo local, tip maximal) |
| `feat/standalone-chat-sidebar` | 4aef9ad88 | 2026-12-04 | 8 | 195 | 5 | no(11/16f) | - | no | ~O/Bloom/.worktrees/standalone-chat-sidebar dirty=0 | Conservar como archive/feat/standalone-chat-sidebar (solo local, tip maximal) |
| `feat/standalone-composer-insets` | d24cfc751 | 2026-12-04 | 4 | 191 | 1 | no(1/1f) | - | no | ~O/Bloom/.worktrees/standalone-composer-insets dirty=0 | Conservar como archive/feat/standalone-composer-insets (solo local, tip maximal) |
| `feat/standalone-menu-tonal` | 67b6d6f7b | 2026-12-04 | 1 | 83 | 1 | no(7/8f) | - | no | ~O/Bloom/.worktrees/standalone-menu-tonal dirty=1 | Conservar como archive/feat/standalone-menu-tonal (solo local, tip maximal) |
| `feat/standalone-native-build-targets` | 295c93115 | 2026-12-04 | 2 | 14 | 2 | no(9/11f) | - | no | ~O/Bloom/.worktrees/standalone-build-targets dirty=1 | Conservar como archive/feat/standalone-native-build-targets (solo local, tip maximal) |
| `fix/android-screen-blur-on-demand` | 91d2df1cd | 2026-12-04 | 3 | 187 | 1 | no(4/4f) | - | no | ~O/Bloom/.worktrees/screen-blur-on-demand dirty=12 | Conservar como archive/fix/android-screen-blur-on-demand (solo local, tip maximal) |
| `fix/compile-swift-view-glass` | 54dd54c2c | 2026-12-04 | 35 | 35 | 30 | no(62/286f) | - | no | ~O/Bloom/.worktrees/exchange-glass-swift dirty=0 | Conservar como archive/fix/compile-swift-view-glass (solo local, tip maximal) |
| `fix/compiled-dom-glass-presentation` | 66bb21976 | 2026-12-04 | 2 | 119 | 1 | no(12/13f) | - | no | ~O/Bloom/.worktrees/compiled-dom-glass-presentation dirty=1 | Conservar como archive/fix/compiled-dom-glass-presentation (solo local, tip maximal) |
| `fix/compiled-screen-lens` | 1af263468 | 2026-12-04 | 4 | 191 | 1 | no(4/4f) | - | no | ~O/Bloom/.worktrees/compiled-screen-lens dirty=0 | Conservar como archive/fix/compiled-screen-lens (solo local, tip maximal) |
| `fix/conversation-sidebar-tool-buttons` | dec7a3030 | 2026-12-04 | 3 | 3 | 2 | no(12/13f) | #1672O | no | ~O/Bloom/.worktrees/sidebar-toolbar-control dirty=1 | Conservar como archive/fix/conversation-sidebar-tool-buttons (solo local, tip maximal) |
| `fix/menu-anchor-clearance` | a7ff5199a | 2026-12-04 | 2 | 5 | 2 | no(9/13f) | - | no | ~O/Bloom/.worktrees/lens-menu-clearance dirty=0 | Conservar como archive/fix/menu-anchor-clearance (solo local, tip maximal) |
| `fix/native-suggestion-stack-parity` | bc35d443d | 2026-12-04 | 10 | 10 | 9 | no(20/20f) | - | no | ~O/Bloom/.worktrees/native-stack-parity dirty=3 | Conservar como archive/fix/native-suggestion-stack-parity (solo local, tip maximal) |
| `fix/standalone-system-header` | d85b53606 | 2026-12-04 | 2 | 181 | 1 | no(3/3f) | - | no | ~O/Bloom/.worktrees/standalone-system-header dirty=0 | Conservar como archive/fix/standalone-system-header (solo local, tip maximal) |
| `fix/swiftui-exclusive-map-press` | 9185ace9a | 2026-12-04 | 1 | 97 | 1 | no(2/4f) | - | no | ~O/Bloom/.worktrees/swiftui-exclusive-map-press dirty=0 | Conservar como archive/fix/swiftui-exclusive-map-press (solo local, tip maximal) |
| `fix/welcome-message-material` | 80fd11068 | 2026-12-04 | 10 | 10 | 9 | no(37/49f) | - | no | ~O/Bloom/.worktrees/welcome-message-material dirty=0 | Conservar como archive/fix/welcome-message-material (solo local, tip maximal) |

## B unica pero recuperable desde GitHub (tip en refs/pull u origin), tip maximal (26)

| rama | tip | fecha | u_tb | u_om | cherry | cobertura | PR | GitHub | wt | recomendacion |
|---|---|---|---|---|---|---|---|---|---|---|
| `codex/android-drawer-reveal-motion` | 11d70c308 | 2026-12-04 | 1 | 1 | 1 | no(5/5f) | #1664O | pull:1664 head:codex/android-drawer-reveal-motion | ~O/Bloom/.worktrees/native-drawer-motion dirty=0 | Borrar local; recuperable en GitHub (pull:1664 head:codex/android-drawer-reveal-motion) |
| `codex/chat-composer-mic-meter` | 0224af27b | 2026-12-03 | 2 | 2 | 2 | no(15/28f) | #1650O | pull:1650 head:codex/chat-composer-mic-meter | ~O/Bloom/.worktrees/chat-composer-mic-meter dirty=0 | Borrar local; recuperable en GitHub (pull:1650 head:codex/chat-composer-mic-meter) |
| `codex/chat-native-typing-wave-trial` | c5ad267aa | 2026-12-04 | 4 | 4 | 3 | no(22/26f) | #1656O | pull:1656 head:codex/chat-native-typing-wave-trial | ~O/Bloom/.worktrees/chat-typing-wave dirty=0 | Borrar local; recuperable en GitHub (pull:1656 head:codex/chat-native-typing-wave-trial) |
| `codex/compiled-message-link` | f1fd8e577 | 2026-12-04 | 9 | 9 | 9 | no(10/22f) | #1642O | pull:1642 head:codex/compiled-message-link | ~O/Bloom/.worktrees/compiled-message-link dirty=0 | Borrar local; recuperable en GitHub (pull:1642 head:codex/compiled-message-link) |
| `codex/dom-css-minifier` | 1cbdb3351 | 2026-12-04 | 3 | 3 | 1 | no(3/5f) | #1632O | pull:1632 head:codex/dom-css-minifier | ~O/Bloom/.worktrees/dom-stylesheet-minify dirty=0 | Borrar local; recuperable en GitHub (pull:1632 head:codex/dom-css-minifier) |
| `codex/dom-grouped-separators` | 684635a6d | 2026-12-04 | 9 | 9 | 9 | no(25/41f) | #1649O | pull:1649 head:codex/dom-grouped-separators | ~O/Bloom/.worktrees/dom-grouped-separators dirty=0 | Borrar local; recuperable en GitHub (pull:1649 head:codex/dom-grouped-separators) |
| `codex/dom-semantic-text` | f38b8a52d | 2026-12-04 | 4 | 4 | 3 | no(6/8f) | #1631O | pull:1631 head:codex/dom-semantic-text | ~O/Bloom/.worktrees/dom-semantic-typography dirty=1 | Borrar local; recuperable en GitHub (pull:1631 head:codex/dom-semantic-text) |
| `codex/gemies-swift-island` | 1690e6fa9 | 2026-11-29 | 115 | 115 | 115 | no(554/1013f) | #1076O | pull:1076 head:feat/bloom-native-swiftui |  | Borrar local; recuperable en GitHub (pull:1076 head:feat/bloom-native-swiftui) |
| `codex/lean-settings-pages` | 5c54f2761 | 2026-12-03 | 6 | 6 | 5 | no(111/249f) | #1628O | pull:1628 head:codex/lean-settings-pages | ~O/Bloom/.worktrees/settings-page-entries dirty=0 | Borrar local; recuperable en GitHub (pull:1628 head:codex/lean-settings-pages) |
| `codex/message-controls-accessibility` | fc3a54f27 | 2026-12-04 | 1 | 1 | 1 | no(1/3f) | #1651O | pull:1651 head:codex/message-controls-accessibility | ~O/Bloom/.worktrees/message-controls-accessibility dirty=0 | Borrar local; recuperable en GitHub (pull:1651 head:codex/message-controls-accessibility) |
| `codex/swift-string-ranges` | 2d93d95e4 | 2026-12-03 | 14 | 14 | 12 | no(55/233f) | #1622O | pull:1622 head:codex/swift-string-ranges | ~O/Bloom/.worktrees/swift-string-routes dirty=0 | Borrar local; recuperable en GitHub (pull:1622 head:codex/swift-string-ranges) |
| `codex/swiftui-book-controls` | 6c0fc8fcb | 2026-12-03 | 25 | 25 | 21 | no(68/273f) | #1621O | pull:1621 head:codex/swiftui-book-controls | ~O/Bloom/.worktrees/swiftui-book-controls dirty=0 | Borrar local; recuperable en GitHub (pull:1621 head:codex/swiftui-book-controls) |
| `codex/swiftui-call` | 4c0a568cc | 2026-12-03 | 24 | 24 | 20 | no(68/273f) | #1620O | pull:1620 head:codex/swiftui-call | ~O/Bloom/.worktrees/swiftui-call dirty=0 | Borrar local; recuperable en GitHub (pull:1620 head:codex/swiftui-call) |
| `codex/swiftui-exchange-layout` | 57fe64661 | 2026-12-03 | 17 | 17 | 15 | no(56/251f) | #1613O | pull:1613 head:codex/swiftui-exchange-layout | ~O/Bloom/.worktrees/swiftui-exchange dirty=0 | Borrar local; recuperable en GitHub (pull:1613 head:codex/swiftui-exchange-layout) |
| `codex/swiftui-file-private` | 41f8f3474 | 2026-12-03 | 12 | 12 | 11 | no(57/233f) | #1643O | pull:1643 head:codex/swiftui-file-private | ~O/Bloom/.worktrees/swiftui-file-private dirty=0 | Borrar local; recuperable en GitHub (pull:1643 head:codex/swiftui-file-private) |
| `codex/swiftui-intrinsic-frame` | ed9cfe47a | 2026-12-04 | 44 | 44 | 36 | no(58/294f) | #1652O | pull:1652 head:codex/swiftui-intrinsic-frame | ~O/Bloom/.worktrees/swiftui-intrinsic-frame dirty=0 | Borrar local; recuperable en GitHub (pull:1652 head:codex/swiftui-intrinsic-frame) |
| `codex/swiftui-intrinsic-island` | 1b718bf8f | 2026-12-03 | 18 | 18 | 16 | no(56/253f) | #1615O | pull:1615 head:codex/swiftui-intrinsic-island | ~O/Bloom/.worktrees/swiftui-intrinsic-island dirty=0 | Borrar local; recuperable en GitHub (pull:1615 head:codex/swiftui-intrinsic-island) |
| `feat/default-connection-notice` | 5e185478d | 2026-12-04 | 2 | 2 | 2 | no(15/19f) | #1665O | pull:1665 head:feat/default-connection-notice | ~O/Bloom/.worktrees/default-connection-notice dirty=0 | Borrar local; recuperable en GitHub (pull:1665 head:feat/default-connection-notice) |
| `feat/dom-text-field` | 86ef420bb | 2026-12-04 | 4 | 4 | 3 | no(16/22f) | #1671O | pull:1671 head:feat/dom-text-field | ~O/Bloom/.worktrees/dom-text-field dirty=0 | Borrar local; recuperable en GitHub (pull:1671 head:feat/dom-text-field) |
| `feat/swiftui-connection-frame` | b75d30087 | 2026-12-04 | 16 | 16 | 12 | no(61/241f) | #1666O | pull:1666 head:feat/swiftui-connection-frame | ~O/Bloom/.worktrees/swiftui-connection-frame dirty=0 | Borrar local; recuperable en GitHub (pull:1666 head:feat/swiftui-connection-frame) |
| `fix/ai-chat-header-safe-insets` | e9887f237 | 2026-12-04 | 1 | 1 | 1 | no(10/10f) | #1661O | pull:1661 head:fix/ai-chat-header-safe-insets | ~O/Bloom/.worktrees/camera-header-insets dirty=1 | Borrar local; recuperable en GitHub (pull:1661 head:fix/ai-chat-header-safe-insets) |
| `fix/bloom-includes-android-lens` | fc69121bb | 2026-12-04 | 1 | 1 | 1 | no(11/11f) | #1658O | pull:1658 head:fix/bloom-includes-android-lens | ~O/Bloom/.worktrees/lens-in-bloom dirty=0 | Borrar local; recuperable en GitHub (pull:1658 head:fix/bloom-includes-android-lens) |
| `fix/composer-attachment-lens` | 1b80c81cf | 2026-12-04 | 2 | 2 | 1 | no(11/13f) | #1670O | pull:1670 head:fix/composer-attachment-lens | ~O/Bloom/.worktrees/composer-attachment-lens dirty=0 | Borrar local; recuperable en GitHub (pull:1670 head:fix/composer-attachment-lens) |
| `fix/composer-lens-material` | 7fc376cfd | 2026-12-04 | 1 | 1 | 1 | no(4/4f) | #1674O | pull:1674 head:fix/composer-lens-material | ~O/Bloom/.worktrees/composer-lens-material dirty=0 | Borrar local; recuperable en GitHub (pull:1674 head:fix/composer-lens-material) |
| `fix/floating-chat-composer` | a4d7743a0 | 2026-12-04 | 1 | 1 | 1 | no(3/3f) | #1678O | pull:1678 head:fix/floating-chat-composer | ~O/Bloom/.worktrees/floating-chat-composer dirty=1 | Borrar local; recuperable en GitHub (pull:1678 head:fix/floating-chat-composer) |
| `fix/lens-submenu-accessibility` | 4790b0e40 | 2026-12-04 | 1 | 1 | 1 | no(6/6f) | #1660O | pull:1660 head:fix/lens-submenu-accessibility | ~O/Bloom/.worktrees/lens-submenu-accessibility dirty=2 | Borrar local; recuperable en GitHub (pull:1660 head:fix/lens-submenu-accessibility) |

## E contenida en otra rama (ancestro de un tip B/C): borrable, su historia sigue en la rama mayor (34)

| rama | tip | fecha | u_tb | u_om | cherry | cobertura | PR | GitHub | wt | recomendacion |
|---|---|---|---|---|---|---|---|---|---|---|
| `codex/alia-standalone-sheet` | 58bd2a957 | 2026-12-04 | 93 | 93 | 70 | no(217/730f) | - | no | ~O/Bloom/.worktrees/alia-standalone-sheet dirty=15 | Borrar local: contenida en codex/verified-apple-compiler-integration |
| `codex/android-bloom-button-shape` | 49f8547cd | 2026-12-03 | 2 | 2 | 1 | no(4/5f) | #1614O | pull:1614 head:codex/android-bloom-button-shape | ~O/Bloom/.worktrees/android-button-shape dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+13 mas) |
| `codex/android-grouped-section-separator` | a120fa512 | 2026-12-03 | 9 | 9 | 8 | no(8/18f) | #1639O | pull:1639 head:codex/android-grouped-section-separator | ~O/Bloom/.worktrees/android-grouped-separator dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+6 mas) |
| `codex/android-hosted-settings-select` | eef590f49 | 2026-12-03 | 7 | 7 | 6 | no(10/17f) | #1637O | pull:1637 head:codex/android-hosted-settings-select | ~O/Bloom/.worktrees/android-settings-select dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+8 mas) |
| `codex/android-hosted-slots` | 1ecae5048 | 2026-12-03 | 6 | 6 | 5 | no(7/12f) | #1627O | pull:1627 head:codex/android-hosted-slots | ~O/Bloom/.worktrees/android-hosted-slots dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+11 mas) |
| `codex/android-measured-islands` | b9c61be1f | 2026-12-03 | 5 | 5 | 4 | no(5/7f) | #1619O | pull:1619 head:codex/android-measured-islands | ~O/Bloom/.worktrees/android-measured-island dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+12 mas) |
| `codex/android-scaled-type` | 9ba911916 | 2026-12-03 | 1 | 1 | 1 | no(1/2f) | #1612O | pull:1612 head:codex/android-scaled-type | ~O/Bloom/.worktrees/android-scaled-type dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+12 mas) |
| `codex/chat-date-elevation` | dd935be2b | 2026-12-04 | 90 | 90 | 67 | no(219/729f) | - | no |  | Borrar local: contenida en codex/alia-standalone-sheet (+2 mas) |
| `codex/chat-web-typing-wave` | c7869b8fb | 2026-12-04 | 3 | 3 | 2 | no(11/15f) | #1655O | pull:1655 head:codex/chat-web-typing-wave |  | Borrar local: contenida en codex/chat-native-typing-wave-trial |
| `codex/compiled-call-body` | dcb4ea722 | 2026-12-03 | 7 | 7 | 6 | no(114/254f) | #1618O | pull:1618 head:codex/compiled-call-body | ~O/Bloom/.worktrees/call-body dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+12 mas) |
| `codex/dom-scope-paints` | 9ed9c0e77 | 2026-12-03 | 5 | 5 | 5 | no(23/39f) | #1611O | pull:1611 head:codex/dom-scope-paints | ~O/Bloom/.worktrees/dom-theme-scope dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+13 mas) |
| `codex/gemies-call-preview-deps` | a3149aafe | 2026-12-03 | 23 | 23 | 15 | no(141/316f) | - | no | ~O/Bloom/.worktrees/gemies-call-preview-deps dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+11 mas) |
| `codex/gemies-hosted-view-islands` | 58bd2a957 | 2026-12-04 | 93 | 93 | 70 | no(217/730f) | - | no | ~O/Bloom/.worktrees/group-welcome-slots dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (mismo tip) (+1 mas) |
| `codex/gemies-local-attachment-toolchain` | cfb342921 | 2026-12-03 | 59 | 59 | 44 | no(198/586f) | - | no | ~O/Bloom/.worktrees/gemies-attachment-toolchain dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+7 mas) |
| `codex/gemies-local-select-toolchain` | 76e863ddb | 2026-12-03 | 63 | 63 | 46 | no(200/595f) | - | no | ~O/Bloom/.worktrees/gemies-combined-select-toolchain dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+6 mas) |
| `codex/gemies-local-settings-toolchain` | 433eb2a35 | 2026-12-03 | 54 | 54 | 40 | no(196/582f) | - | no | ~O/Bloom/.worktrees/gemies-local-settings-toolchain dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+8 mas) |
| `codex/native-call-glyphs` | fe54b646e | 2026-12-03 | 3 | 3 | 2 | no(11/18f) | #1616O | pull:1616 head:codex/native-call-glyphs | ~O/Bloom/.worktrees/call-glyphs dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+23 mas) |
| `codex/native-swiftui-apple` | 728eb40b5 | 2026-12-03 | 11 | 11 | 11 | no(59/233f) | #1604O | pull:1604 head:codex/native-swiftui-apple | ~O/Bloom/.worktrees/native-swiftui-apple dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+30 mas) |
| `codex/native-text-test-semantic` | 1c6e3ab1c | 2026-12-03 | 3 | 3 | 3 | no(5/7f) | #1629O | pull:1629 head:codex/native-text-test-semantic | ~O/Bloom/.worktrees/chat-poll-text-semantics dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+8 mas) |
| `codex/swiftui-chat-and-settings` | aa3ee78b3 | 2026-12-03 | 14 | 14 | 13 | no(57/244f) | #1610O | pull:1610 head:codex/swiftui-chat-and-settings | ~O/Bloom/.worktrees/swiftui-chat-settings dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+25 mas) |
| `codex/swiftui-contact-avatar` | f8ada67b0 | 2026-12-03 | 32 | 32 | 28 | no(62/283f) | #1638O | pull:1638 head:codex/swiftui-contact-avatar | ~O/Bloom/.worktrees/swiftui-contact-avatar dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+12 mas) |
| `codex/swiftui-hosted-slots` | f7f706f1f | 2026-12-03 | 21 | 21 | 19 | no(53/257f) | #1623O | pull:1623 head:codex/swiftui-hosted-slots | ~O/Bloom/.worktrees/swiftui-island-slots dirty=1 | Borrar local: contenida en codex/alia-standalone-sheet (+13 mas) |
| `codex/swiftui-link-type` | 2ca69a33a | 2026-12-03 | 34 | 34 | 28 | no(60/283f) | #1641O | pull:1641 head:codex/swiftui-link-type | ~O/Bloom/.worktrees/swiftui-link-type dirty=0 | Borrar local: contenida en codex/swiftui-intrinsic-frame (+1 mas) |
| `codex/swiftui-poll-layout` | 747a99761 | 2026-12-03 | 30 | 30 | 26 | no(64/281f) | #1633O | pull:1633 head:codex/swiftui-poll-layout | ~O/Bloom/.worktrees/swiftui-poll-layout dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+13 mas) |
| `codex/swiftui-rich-host` | 37b7eb5e3 | 2026-12-03 | 43 | 43 | 35 | no(54/292f) | #1644O | pull:1644 head:codex/swiftui-rich-host | ~O/Bloom/.worktrees/swiftui-rich-host dirty=0 | Borrar local: contenida en codex/swiftui-intrinsic-frame |
| `codex/swiftui-section-dividers` | 19cf5c4bd | 2026-12-03 | 24 | 24 | 22 | no(51/263f) | #1640O | pull:1640 head:codex/swiftui-section-dividers | ~O/Bloom/.worktrees/swiftui-section-dividers dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+8 mas) |
| `codex/swiftui-settings-select` | 8a91692f7 | 2026-12-03 | 22 | 22 | 20 | no(53/261f) | #1635O | pull:1635 head:codex/swiftui-settings-select | ~O/Bloom/.worktrees/swiftui-settings-select dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+10 mas) |
| `codex/swiftui-view-color-props` | c86f1b516 | 2026-12-03 | 28 | 28 | 24 | no(64/277f) | #1625O | pull:1625 head:codex/swiftui-view-color-props | ~O/Bloom/.worktrees/swiftui-chat-colors dirty=1 | Borrar local: contenida en codex/alia-standalone-sheet (+14 mas) |
| `feat/android-keyboard-content` | f4f4e127d | 2026-12-04 | 1 | 164 | 1 | no(11/18f) | - | no | ~O/Bloom/.worktrees/android-keyboard-content dirty=1 | Borrar local: contenida en feat/ios-keyboard-content |
| `feat/scrollable-suggestion-stack` | 6057deb97 | 2026-12-04 | 9 | 9 | 8 | no(19/19f) | #1675O | pull:1675 head:feat/scrollable-suggestion-stack | ~O/Bloom/.worktrees/scrollable-suggestion-stack dirty=0 | Borrar local: contenida en fix/native-suggestion-stack-parity (+1 mas) |
| `fix/swift-lens-surface` | ced068da7 | 2026-12-04 | 34 | 34 | 29 | no(62/284f) | - | no | ~O/Bloom/.worktrees/swift-lens-surface dirty=0 | Borrar local: contenida en fix/compile-swift-view-glass |
| `fix/swiftui-interactive-role` | 2bff6f210 | 2026-12-04 | 33 | 33 | 28 | no(61/283f) | #1681O | pull:1681 head:fix/swiftui-interactive-role | ~O/Bloom/.worktrees/swiftui-interactive-role dirty=0 | Borrar local: contenida en fix/compile-swift-view-glass (+1 mas) |
| `fix/swiftui-native-font-faces` | 74456edde | 2026-12-04 | 16 | 16 | 14 | no(61/243f) | #1669O | pull:1669 head:fix/swiftui-native-font-faces | ~O/Bloom/.worktrees/swiftui-font-faces dirty=0 | Borrar local: contenida en codex/local-gemies-ios-runtime-check |
| `fix/welcome-native-boundaries` | dd935be2b | 2026-12-04 | 90 | 90 | 67 | no(219/729f) | - | no | ~O/Bloom/.worktrees/welcome-native-boundaries dirty=0 | Borrar local: contenida en codex/alia-standalone-sheet (+3 mas) |

## A cubierta/duplicada (parche o contenido ya en toolbar-rename, o PR squash-fusionada) (54)

| rama | tip | fecha | u_tb | u_om | cherry | cobertura | PR | GitHub | wt | recomendacion |
|---|---|---|---|---|---|---|---|---|---|---|
| `codex/avatar-initials-public` | 95190f8f2 | 2026-12-03 | 2 | 2 | 2 | no(3/11f) | #1636M | pull:1636 | ~O/Bloom/.worktrees/avatar-initials-public dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/avatar-loop-painter` | b52d35318 | 2026-12-03 | 1 | 1 | 1 | no(5/13f) | #1606M | pull:1606 | ~O/Bloom/.worktrees/avatar-loop-painter dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/calendar-local-day` | 2a860b0ec | 2026-12-04 | 1 | 1 | 0 | patch | #1653M | pull:1653 | ~O/Bloom/.worktrees/calendar-local-day dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/chat-composer-bloom-controls` | bc75f5f1b | 2026-12-04 | 2 | 2 | 2 | no(12/15f) | #1646M | pull:1646 | ~O/Bloom/.worktrees/chat-composer-bloom-controls dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/dom-grouped-setting-rows` | d28bc0dda | 2026-12-03 | 2 | 2 | 2 | no(11/14f) | #1607M | pull:1607 | ~O/Bloom/.worktrees/dom-grouped-setting-rows dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/dom-zstack-alignment` | dcd0f45be | 2026-12-03 | 3 | 3 | 2 | no(8/17f) | #1626M | pull:1626 | ~O/Bloom/.worktrees/dom-zstack-alignment dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/gemies-conversation-ui` | 9d7945905 | 2026-12-03 | 5 | 5 | 4 | no(109/245f) | #1602M | pull:1602 | ~O/Bloom/.worktrees/gemies-conversation-ui dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/gemies-local-material-preview` | 5fe29ae67 | 2026-12-04 | 1 | 28 | 0 | patch | - | no | ~O/Bloom/.worktrees/local-welcome-controls dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/gemies-ui-consolidated` | 350d889c6 | 2026-12-04 | 7 | 34 | 0 | patch | - | no | ~O/Bloom/.worktrees/gemies-ui-consolidated dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/location-press-label` | a34154648 | 2026-12-03 | 2 | 2 | 2 | no(5/6f) | #1624M | pull:1624 | ~O/Bloom/.worktrees/chat-location-android dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/media-reserved-frame` | ff9ef93dd | 2026-12-03 | 1 | 1 | 0 | patch | #1648O | pull:1648 head:codex/media-reserved-frame | ~O/Bloom/.worktrees/media-reserved-frame dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/mutable-array-literals` | 21b3afc16 | 2026-12-03 | 1 | 1 | 0 | patch | #1605M | pull:1605 | ~O/Bloom/.worktrees/mutable-array-literals dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/native-demand-view-managers` | 647fc42c9 | 2026-12-03 | 1 | 1 | 0 | patch | #1647M | pull:1647 | ~O/Bloom/.worktrees/android-deferred-view-managers dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/native-skill-import-glyph` | 9ae3f0a32 | 2026-12-03 | 1 | 1 | 0 | patch | #1609M | pull:1609 | ~O/Bloom/.worktrees/native-download-glyph dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/release-bloom-24-5` | a84d5d3fa | 2026-12-03 | 2 | 2 | 2 | no(8/45f) | #1630M | pull:1630 | ~O/Bloom/.worktrees/release-bloom-24-5 dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `codex/standalone-dom-connection-notice` | 0699f841e | 2026-12-04 | 3 | 3 | 0 | patch | #1668O | pull:1668 head:codex/standalone-dom-connection-notice | ~O/Bloom/.worktrees/dom-app-network-notice dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/compiled-swift-sheet-lifecycle` | 39f7ff148 | 2026-12-04 | 14 | 109 | 0 | patch | - | no | ~O/Bloom/.worktrees/compiled-swift-sheet-lifecycle dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/compose-connection-frame` | 66d4ace8f | 2026-12-04 | 2 | 2 | 0 | patch | #1667O | pull:1667 head:feat/compose-connection-frame | ~O/Bloom/.worktrees/compose-connection-frame dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/composer-grow-source` | ba5b753f2 | 2026-12-04 | 4 | 173 | 0 | patch | - | no | ~O/Bloom/.worktrees/composer-grow-language dirty=2 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/lens-matched-sheet-engine` | 719611ad3 | 2026-12-04 | 7 | 97 | 0 | patch | - | no | ~O/Bloom/.worktrees/lens-matched-sheet-engine dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/matched-sheet-predictive-host` | 2f9f6be46 | 2026-12-04 | 1 | 118 | 0 | patch | - | no | ~O/Bloom/.worktrees/matched-sheet-back-bridge dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/native-connection-catalog` | e7980d2dd | 2026-12-04 | 1 | 1 | 0 | patch | #1663O | pull:1663 head:feat/native-connection-catalog | ~O/Bloom/.worktrees/native-connection-copy dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/plain-agent-reply-surface` | ce059b0c8 | 2026-12-04 | 1 | 164 | 0 | patch | - | no | ~O/Bloom/.worktrees/plain-agent-reply-surface dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/portable-composer-android` | e362ce314 | 2026-12-04 | 2 | 171 | 0 | patch | - | no | ~O/Bloom/.worktrees/portable-composer-android dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/portable-composer-swift` | a4b4bde3e | 2026-12-04 | 2 | 171 | 0 | patch | - | no | ~O/Bloom/.worktrees/portable-composer-swift dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/standalone-floating-header` | 222ac5c28 | 2026-12-04 | 1 | 185 | 0 | patch | - | no | ~O/Bloom/.worktrees/standalone-header-optics dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/test-bloom-without-expo` | a4882369b | 2026-12-04 | 1 | 13 | 0 | patch | - | no | ~O/Bloom/.worktrees/standalone-bloom-test dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `feat/welcome-stack-css` | 81b5a5211 | 2026-12-04 | 7 | 7 | 7 | no(15/15f) | #1679M | pull:1679 | ~O/Bloom/.worktrees/welcome-stack-css dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/android-nested-lens-engine` | a0e4afddf | 2026-12-04 | 1 | 1 | 0 | patch | #1659M | pull:1659 | ~O/Bloom/.worktrees/lens-engine-nested dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/android-neutral-in-place-lens` | 51fb12107 | 2026-12-04 | 2 | 176 | 0 | patch | - | no | ~O/Bloom/.worktrees/android-neutral-in-place-lens dirty=6 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/android-scroll-linked-view` | 7aa3d03dd | 2026-12-04 | 1 | 1 | 0 | patch | #1676O | pull:1676 head:fix/android-scroll-linked-view | ~O/Bloom/.worktrees/scroll-linked-view dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/compiled-dom-overlay-lifecycle` | 83f133c7d | 2026-12-04 | 1 | 91 | 0 | patch | - | no | ~O/Bloom/.worktrees/compiled-dom-overlay-lifecycle dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/composer-intrinsic-field-height` | d4ccc5b9c | 2026-12-04 | 1 | 1 | 0 | patch | #1673M | pull:1673 | ~O/Bloom/.worktrees/composer-top-spacing dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/context-menu-lens-frame` | a17b0e496 | 2026-12-04 | 3 | 3 | 2 | no(10/11f) | #1680M | pull:1680 | ~O/Bloom/.worktrees/context-menu-lens-frame dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/dom-embedded-palette-cache` | c324467f0 | 2026-12-04 | 1 | 155 | 0 | patch | - | no | ~O/Bloom/.worktrees/dom-embedded-palette-cache dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/dom-sheet-decoration-handoff` | 7d8cb3e67 | 2026-12-04 | 1 | 132 | 0 | patch | - | no | ~O/Bloom/.worktrees/dom-sheet-decoration-handoff dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/ios-glass-accessibility` | 6516f955a | 2026-12-04 | 1 | 158 | 0 | patch | - | no | ~O/Bloom/.worktrees/ios-glass-accessibility dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/ios-island-child-actions` | 79bd7617a | 2026-12-04 | 10 | 101 | 0 | patch | - | no | ~O/Bloom/.worktrees/ios-island-child-actions dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/lens-menu-keyboard` | 8ae89b85f | 2026-12-04 | 3 | 3 | 0 | patch | - | no | ~O/Bloom/.worktrees/lens-menu-keyboard dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/lens-sheet-window-lifecycle` | 8d7ebb1f8 | 2026-12-04 | 2 | 92 | 0 | patch | - | no | ~O/Bloom/.worktrees/lens-sheet-window-lifecycle dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/lens-sidebar-creation` | 65fe6d7e3 | 2026-12-04 | 1 | 1 | 0 | patch | #1657M | pull:1657 | ~O/Bloom/.worktrees/lens-sidebar-creation dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/matched-sheet-exterior-light` | cd0a6e0c0 | 2026-12-04 | 5 | 136 | 0 | patch | - | no | ~O/Bloom/.worktrees/ask-morph-overflow dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/native-bounded-panel-height` | a7fea4db1 | 2026-12-03 | 1 | 1 | 0 | patch | #1645M | pull:1645 | ~O/Bloom/.worktrees/native-bounded-panel-height dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/native-progressive-mask` | 06ba71793 | 2026-12-04 | 2 | 176 | 0 | patch | - | no | ~O/Bloom/.worktrees/native-progressive-mask dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/number-conversion-precedence` | 9bd861338 | 2026-12-04 | 1 | 1 | 0 | patch | #1654M | pull:1654 | ~O/Bloom/.worktrees/numeric-conversion-parentheses dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/standalone-sheet-lifecycle` | d19f0ad56 | 2026-12-04 | 15 | 105 | 0 | patch | - | no | ~O/Bloom/.worktrees/standalone-sheet-lifecycle dirty=3 | Borrar local (parches ya en toolbar-rename/main) |
| `fix/swiftui-matched-source-paint` | ce9979bfe | 2026-12-04 | 2 | 133 | 0 | patch | - | no | ~O/Bloom/.worktrees/swiftui-matched-source-paint dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `integrate/gemies-bloom-main` | 0974896cc | 2026-12-04 | 10 | 106 | 7 | no(9/17f) | #1684M | pull:1684 | ~O/Bloom/.worktrees/gemies-main-integration dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `integrate/gemies-bloom-runtime` | 8453f9f5b | 2026-12-04 | 2 | 28 | 0 | patch | - | no | ~O/Bloom/.worktrees/gemies-runtime-main dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `integrate/gemies-standalone-apps` | 8a3d5f78b | 2026-12-04 | 9 | 9 | 5 | no(11/34f) | #1688M | pull:1688 | ~O/Bloom/.worktrees/gemies-standalone-integration dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `perf/android-glass-frame-work` | c57e31671 | 2026-12-04 | 1 | 158 | 0 | patch | - | no | ~O/Bloom/.worktrees/android-glass-frame-work dirty=0 | Borrar local (parches ya en toolbar-rename/main) |
| `perf/android-modal-backdrop` | 7560b9ef5 | 2026-12-04 | 2 | 159 | 0 | patch | - | no | ~O/Bloom/.worktrees/android-modal-backdrop dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `perf/native-suggestion-stack` | b6c0e21dc | 2026-12-04 | 6 | 6 | 6 | no(15/15f) | #1677M | pull:1677 | ~O/Bloom/.worktrees/native-suggestion-stack dirty=1 | Borrar local (parches ya en toolbar-rename/main) |
| `refactor/bloom-native-lens-core` | 03f500d71 | 2026-12-04 | 1 | 12 | 0 | patch | - | no | ~O/Bloom/.worktrees/lens-inside-bloom-native dirty=0 | Borrar local (parches ya en toolbar-rename/main) |

## D obsoleta: ancestro de toolbar-rename / PR cerrada sin fusionar con tip en GitHub (8)

| rama | tip | fecha | u_tb | u_om | cherry | cobertura | PR | GitHub | wt | recomendacion |
|---|---|---|---|---|---|---|---|---|---|---|
| `backup/before-origin-main-merge` | d25dd841b | 2026-12-04 | 0 | 206 | 0 | n/a | - | no |  | Borrar local (ancestro de toolbar o PR cerrada abandonada, tip en refs/pull) |
| `codex/alia-light-sheet` | 3822ffdad | 2026-12-03 | 1 | 1 | 1 | no(4/4f) | #1596C | pull:1596 head:codex/bloom-compact-selection | ~O/Bloom/.worktrees/alia-light dirty=261 | Borrar local (ancestro de toolbar o PR cerrada abandonada, tip en refs/pull) |
| `codex/alia-native-parity` | f28ba4d04 | 2026-12-04 | 0 | 27 | 0 | n/a | - | no | ~O/Bloom/.worktrees/alia-native-parity dirty=76 | Borrar local (ancestro de toolbar o PR cerrada abandonada, tip en refs/pull) |
| `codex/bloom-compact-selection` | 3822ffdad | 2026-12-03 | 1 | 1 | 1 | no(4/4f) | #1596C | pull:1596 head:codex/bloom-compact-selection | ~O/Bloom/.worktrees/compact-selection dirty=243 | Borrar local (ancestro de toolbar o PR cerrada abandonada, tip en refs/pull) |
| `codex/dom-app-network-notice` | 4c89533ec | 2026-12-03 | 0 | 0 | 0 | n/a | - | no |  | Borrar local (ancestro de toolbar o PR cerrada abandonada, tip en refs/pull) |
| `codex/dom-menu-trigger-colour` | f28ba4d04 | 2026-12-04 | 0 | 27 | 0 | n/a | - | no | ~O/Bloom/.worktrees/dom-menu-trigger-colour dirty=4 | Borrar local (ancestro de toolbar o PR cerrada abandonada, tip en refs/pull) |
| `fix/sheet-optical-scope` | e143f8b2d | 2026-12-04 | 0 | 196 | 0 | n/a | - | no |  | Borrar local (ancestro de toolbar o PR cerrada abandonada, tip en refs/pull) |
| `fix/web-glass-sampling` | 5eaf5f35f | 2026-12-04 | 0 | 185 | 0 | n/a | - | no | ~O/Bloom/.worktrees/web-glass-sampling dirty=0 | Borrar local (ancestro de toolbar o PR cerrada abandonada, tip en refs/pull) |

## main (1)

| rama | tip | fecha | u_tb | u_om | cherry | cobertura | PR | GitHub | wt | recomendacion |
|---|---|---|---|---|---|---|---|---|---|---|
| `main` | 97ace6e05 | 2026-12-04 | 0 | 0 | 0 | n/a | - | no | ~O/Bloom dirty=0 | main: fast-forward a origin/main hecho |
