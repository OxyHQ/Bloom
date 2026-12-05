# Port del chat de Codex a la linea (2026-12-05)

Pregunta del dueño: la pantalla de conversacion que hizo Codex era buena, hay que recuperar ese codigo. Alcance (precisado despues): la **conversacion** (hilo, mensajes, burbujas, typing, acciones por mensaje, composer, sugerencias, adjuntos, medios). La toolbar, la cabecera y el sidebar quedan fuera: la toolbar ya esta resuelta en la linea.

Base: `claude/toolbar-rename` `a7d063ca3` (con deck-snap, menu-morph y web-next). Rama del port: **`claude/codex-chat-port`**, un commit sobre esa base; el integrador la fusiono despues en `claude/toolbar-rename` (`c68890e92`), asi que ya esta en la linea.

## Resultado en una frase

Casi todo el codigo de conversacion de Codex **ya esta en la linea**: llego a `main` en la PR #1602 (`feat(chat): improve conversation controls, identity and calls`) y en las PRs de la serie, y nuestra linea lo rehizo despues (composer pill, toolbar, deck de sugerencias). Lo unico que faltaba de verdad era **el indicador de escritura nativo de Android** (#1656): esta portado. Nada mas se ha portado, porque ya estaba.

## Como se comprobo (y sus limites)

1. `git cherry`: un commit con `-` ya esta en la linea con el mismo parche.
2. Para cada commit con `+`: fusion en seco sobre la base y, ademas, cobertura por lineas (cuantas lineas añadidas por el commit existen en el mismo archivo de la linea, aplicando los renombres a toolbar). Es una heuristica de presencia, no una prueba de comportamiento; se indica el porcentaje.
3. Los archivos nuevos del commit (`.bloom`, Kotlin, scripts) se comprobaron por ruta.
4. Donde la fusion daba conflicto se leyeron los hunks: en los casos de abajo el lado de la linea ya contenia el cambio (a veces con otro nombre o ruta).

No se ha probado ninguna pantalla en dispositivo para este documento.

## Tabla

| PR o rama | Estado | Motivo y evidencia |
|---|---|---|
| #1648 `codex/media-reserved-frame` (`ff9ef93dd`) | ya esta | `git cherry`: el parche esta en la linea. |
| #1650 `codex/chat-composer-mic-meter` (`2e63feeeb`, `0224af27b`) | ya esta | La politica del composer vive en `packages/bloom-ui/Sources/ChatComposer/{ComposerBar,PortableComposer,RecordingMeter}.bloom` y `src/chat-composer/composer-bar.generated.ts` (cobertura 80% y 99%; lo que falta son rutas movidas a bloom-ui). El test del arte de grabacion solo durante la transicion de voz ya esta. |
| #1651 `codex/message-controls-accessibility` (`fc3a54f27`) | ya esta | La fusion en seco no cambia nada (32/32 lineas). |
| #1655 `codex/chat-web-typing-wave` | ya esta | El commit del wave web tiene `-`; los otros dos son el refactor del composer (ya esta) y un ignore de cache. |
| #1656 `codex/chat-native-typing-wave-trial` (`c5ad267aa`) y `archive/codex/chat-typing-wave` (`53613e8f1`) | **portada** | Faltaban el codigo nativo de Android del wave (`TypingWave.kt`, vector animado en `res/drawable`, test JVM) y `typingSamples` + generador. Se porto `53613e8f1` (la version medida despues del trial) en `f94f6f84c`. Ver abajo. |
| #1649 `codex/dom-grouped-separators` (9 commits) | ya esta | 141/141, 34/34 y 21/26 lineas; `nodes.css` ya trae `.bl-grouped[data-bl-separator]` (con otras comillas) y el runtime lo prueba. |
| #1642 `codex/compiled-message-link` (9 commits) | ya esta | `src/message-media/bloom/Package.bloom` y `MessageLinkContent.bloom` existen en la linea; 83% a 100% de lineas por commit; el resto son diferencias de formato. |
| `codex/chat-date-elevation` (`dd935be2b`, 90 commits) y `archive/codex/gemies-*` | ya esta (lo de conversacion) | Es la pila de integracion de Codex. El commit de conversacion `7bb52ee02` (4.521 lineas) esta al 93%; lo que falta es de `PageHeader`, `Sidebar` y `PageFooter` (toolbar, fuera de alcance) y de composer/pill, que la linea rehizo. El resto de la pila es SwiftUI/Apple: no se porta ahora. |
| #1678 `fix/floating-chat-composer` (`a4d7743a0`) | ya esta | `AiChatContainer` ya usa `topToolbarPlacement` y `composerPlacement` (`overlay`/`inset`), el equivalente. |
| #1675 `feat/scrollable-suggestion-stack`, `archive/fix/native-suggestion-stack-parity`, `archive/fix/welcome-message-material` | ya esta (rehecho) | Los 8 archivos de `src/suggestion-stack` existen en la linea; la linea los rehizo con el deck magnetico (`deck-snap`, `deck-snap-dom`). Las lineas que faltan son de tests reescritos y de la apertura (`atOpenStop`), que el deck de la linea resuelve distinto. |
| #1670 `fix/composer-attachment-lens` (`1b80c81cf`) | ya esta | `AddMenu` ya abre el menu con Lens (`PermissionMenu` incluido). Solo faltan dos tests y una importacion duplicada. |
| #1674 `fix/composer-lens-material` (`7fc376cfd`) | no portada | La linea pinta el plato del composer con `InputPlate`; el cambio de Codex es sobre `ComposerLoader`. Diferencia visual (Lens bajo el editor) sin verificar en dispositivo. Rama recuperable en `refs/pull/1674/head`. |
| `archive/fix/menu-anchor-clearance` (`a7ff5199a`) | ya esta | `anchorClearance` ya esta en `use-lens-menu.tsx`, `DropdownMenu` y `src/lens/base.tsx`. |
| `archive/feat/ios-keyboard-content` y `android-keyboard-content` (`f4f4e127d`) | ya esta | `KeyboardContentModule.kt`, `use-keyboard-image.native.ts` y el podspec estan en la linea. |
| `archive/codex/local-attachment-dom-integration`, `local-message-link-integration` | ya esta | 98% a 100% de lineas (contactos, retencion de mensajes, enlace). |
| #1661 `fix/ai-chat-header-safe-insets`, #1672 `fix/conversation-sidebar-tool-buttons` | no portar | Toolbar y sidebar: la linea ya los resolvio (`AiChatTopToolbarInset` es el mismo cambio con el nombre de toolbar). |
| #1664 `codex/android-drawer-reveal-motion` | no portar (fuera de alcance) | Navegacion del drawer, no la conversacion. Sigue recuperable en `refs/pull/1664/head`. |
| `archive/feat/standalone-chat-sidebar`, `standalone-apple-sidebar` | no portar | Sidebar/navegacion. |

## Lo portado: indicador de escritura nativo de Android

Commit `f94f6f84c` (mensaje original de Codex). Una sola linea de tiempo en el RenderThread con un VectorDrawable animado para los tres puntos, en el modulo Android legado (`android/`), con la vista `BloomTypingWaveV1`:

- `android/src/main/java/so/oxy/bloom/TypingWave.kt`, `TypingWaveFrames.kt` y tres drawables generados (`bloom_typing_wave_{rest,start,animated}.xml`), registrados en `BloomPackage.kt` (`TypingWaveManager()`), y `TypingWaveTest.kt`.
- `src/chat-indicators/TypingWave.android.tsx` usa la vista nativa y, si no existe, `TypingWaveFallback.tsx` (un reloj de Reanimated con `typingSamples`); `TypingWave.native.tsx` pasa a ser ese fallback para el resto de plataformas nativas. La web no cambia.
- `scripts/generate-typing-wave.mjs` genera tambien los drawables y `typingSamples` (`typing-wave.generated.ts`); `TypingWave.bloom` no cambia.
- Conflictos resueltos: `BloomPackage.kt` conserva los managers de la linea y añade `TypingWaveManager()`; `Package.bloom` y la web (`TypingWave.tsx`) conservan lo de la linea; el test de `TypingWave` espera un reloj en vez de tres.
- Verificacion: jest (`ChatIndicators.test.tsx` y los de `MessageBubble`, 121 tests) en verde. Gradle (`scripts/native-check :bloom:compileDebugKotlin`): el modulo no compila entero porque `ProgressiveSiblingBlur.kt` y `ReadingContentHost.kt` (que ya estaban en la linea) no resuelven `so.oxy.bloom.glassmenu` en ese proyecto de prueba (20 errores, todos en esos dos archivos); el compilador no reporta ningun error en `TypingWave*.kt` ni en los recursos, pero **la prueba JVM `TypingWaveTest` no se pudo ejecutar**. No se probo en dispositivo ni se regenero con el generador (necesita el addon compilado).

## Que nodos de Bloom aparecen (para el agente app)

Todo esto ya esta en la linea; no hace falta traer nada de Codex.

**Modulos Bloom de conversacion** (fuentes `.bloom`, identicos en la pila de Codex y en la linea):

- `packages/bloom-ui` (`import BloomUI`; modulos `ChatComposer`, `ChatIndicators`, `PowerSelector`):
  - `PortableComposer` (la barra: `PortableMessageEditor`, `PortableMicrophone`, `PortableMessageAction`), con las ranuras `leading`, `modeControl`, `compactModeControl`, `trailing`, `emptyAction`, `above`, `outside`, `recordingRow`; usa `Composer` y `ComposerFocusLayout`, `HStack`, `VStack`, `Button`, `Icon`, `Spacer`.
  - `ComposerBar.bloom`: constantes de la barra (`controlSize` 36, `outerDiscSize` 44, `capsuleInset`, `compactInputHeight` 52...).
  - `RecordingMeter.bloom`: `RecordingBand` y las bandas del medidor.
  - `TypingWave.bloom`: funciones de la onda (`typingDotGap`, `typingWidth`, `typingHeight`, `typingProgress`) y constantes (3 puntos, 900 ms, desfase 150 ms).
  - `PortablePowerSelector` (`VStack`, `HStack`, `Text`, `DetentTrack`).
- `src/message-media/bloom` (`BloomMessageMedia`, modulo `MessageMedia`): `MessageLinkContent` (`VStack`, `HStack`, `Text` con `.font`, `.tracking`, `.textCase`, `.aspectRatio`).

**Nodos del lenguaje** (`packages/bloom-language/spec/language.json`) de conversacion:
`Markdown`, `InlineMarkdown`, `ChatComposer`, `CompactComposer`, `ComposerBanner`, `ComposerIconButton`, `SuggestionList`, `VoiceRecorder`, `AttachmentMenu`, `ReactionPicker`, `MessageContextMenu`, `ComposerFocusLayout`, `ComposerPanel`, `Composer`, `ComposerPill`, `SuggestionStack`, `AiChatShell`, `AiChatContainer`, `AiChatThread`, `AiChatUserMessage`, `AiChatAssistantMessage`, `AiChatMessageLine`, `AgentLogToolCall`, `AgentLogToolCalls`, `ComposerLoader`, `ChatDateHeader`, `ChatEmptyState`, `PinnedMessageBar`, `TypingDots`, `ContactMessage`, `FileMessage`, `GifMessage`, `ImageMessage`, `LocationMessage`, `PollMessage`, `StickerMessage`, `VideoMessage`, `VoiceMessage`, `CallScreen`, `IncomingCallScreen`, `MessageBubble`, `TypingBubble`, `MessageList`, `MultiAgentChat`, `AgentChatHistory`, `AgentChat`.

(La lista es la de la especificacion de la linea: algunos se dibujan en DOM y en Kotlin y otros solo en uno; el estado por plataforma esta en `docs/native-gaps-2026-12-04.md` y en `docs/bloom-language-nodes.mdx`.)

## Pendiente y limites honestos

- #1674 (plato Lens del composer) y los tests de #1670 no se portaron; si se quiere el vidrio bajo el editor, es un cambio pequeño sobre `InputPlate`.
- No hay verificacion en dispositivo de este port; solo jest. La prueba JVM del modulo Android no pudo correr (fallo previo del proyecto `native-check`, arriba).
- Los 8 tests rojos de `cargo test` de la linea y `changelog:check` son de la base, no de este port.
