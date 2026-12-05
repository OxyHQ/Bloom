# Plan para retirar la libreria React vieja de Bloom (2026-12-05)

Estado: **analisis hecho, nada borrado. Decision del dueño (via coordinacion, 2026-12-05): el target `react` del compilador se QUEDA como runtime legado (lo usan Mention, las apps RN de Oxy y Gemies RN, y es el oraculo de paridad); deja de ser la identidad publica del repo. Fecha prevista de retirada: cuando Mention y Gemies RN dejen el target `react`.** Este documento mide que depende de `src/` y propone bloques reversibles. No se ha ejecutado ningun borrado porque no se pudo verificar ni uno solo con el toolchain completo (ver "Por que no se borro nada todavia").

Medido sobre `claude/consolidate` (= `claude/toolbar-rename` `631037bec`):

- `src/`: 231 carpetas de primer nivel, 5.567 archivos, de ellos 1.393 son tests o stories (271 `*.stories.*`), y `.storybook/` (9 archivos).
- El paquete raiz `@oxy.so/bloom` 24.5.0 **es** esa libreria: su `package.json` declara 278 entradas en `exports`, publica `src`, `lib`, `android`, `ios/*`, `docs/*.mdx` y los modulos Expo. Mention y otras apps de Oxy lo consumen desde npm. Borrar del repo no lo despublica; si se quita del repo, la ultima version publicada queda como esta.
- `docs/`: 1.976 archivos (308 `.mdx`), la mayoria una pagina por componente React.
- `packages/` es el nuevo Bloom: `bloom-language`, `bloom-language-compiler`, `bloom-ui` (Package.bloom), `bloom-theme-engine`, `bloom-language-codemod`, `bloom-data`, `bloom-editor`, `bloom-text`, `bloom-vscode`, `bloom-tmlanguage`, `highlightjs-bloom`, `prism-bloom`, `tree-sitter-bloom`.

## Lo que el nuevo toolchain lee de `src/` hoy (no se puede borrar sin mover)

Referencias desde fuera de `src/` (grep de importaciones y rutas en `packages`, `scripts`, `templates`, `.storybook`, `.github`, configs), por carpeta de `src/`:

| `src/…` | Referencias | Quien lo usa |
|---|---|---|
| `render`, `generated`, `theme`, `styles`, `primitives`, `typography`, `motion`, `tokens`, `node` | 100 a 20 cada una | tests y generadores de `bloom-language` (el oraculo React de la paridad), templates |
| `icons` (`icons/remix`) | 68 | `packages/bloom-language/scripts/dom/generate.ts` lee `src/icons/remix/*.tsx` para generar los glifos del DOM |
| `fonts` (`fonts/assets`) | 16 | el compilador (`bloomc/scripts/web-fonts-chrome.mjs`) empaqueta Inter, JetBrains Mono y Blomus desde `src/fonts/assets` |
| `design-tokens`, `dom-paints` | 17 | `generate.ts` importa `src/design-tokens/progressive-edge`; `scripts/dom/engine-entry.ts` reexporta `src/dom-paints` |
| `app-shell`, `button`, `chip`, `dialog`, `data-table`, `agent-avatar`, `chart-cards`, `stat-cards`, `top-toolbar`, `screen`, `router`, `text-field` y otros | 5 a 27 cada una | casos de paridad (`packages/bloom-language/parity/*.cases.tsx`, 355 archivos), fixtures de templates |

Ademas: `scripts/` (134 referencias), `templates/` (18 templates, unas 300 referencias) y `packages/bloom-language-compiler/crates/{lang,native,bloomc}` (cientos de menciones; la mayoria comentarios o rutas de tests, algunas son lecturas reales como la de fuentes).

Consecuencia: `src/` hace hoy cuatro trabajos distintos y solo uno es «libreria publica React»:

1. **Libreria publica** (`@oxy.so/bloom`): componentes, hooks, providers, stories, docs por componente.
2. **Oraculo de paridad**: el target `react` del compilador y `bloom-language/parity` comparan lo compilado con el componente React real.
3. **Fuente de assets y tablas**: fuentes, glifos Remix, tokens de diseno, motor de paints del DOM.
4. **Runtime de modulos Expo/nativos** (`android/`, `ios/*`, `BloomKeyboardContent.podspec`, `expo-module.config.json`, `app.plugin.js`): lo cargan las apps RN/Expo, no el toolchain nuevo.

## Bloques propuestos (cada uno un commit reversible, en este orden)

Despues de cada bloque: `cargo test --workspace`, jest de `bloom-language` y `bloom-language-compiler`, generadores en limpio (`git status` limpio), y build de una app de ejemplo para Android y web.

1. **Mover lo que el toolchain necesita antes de borrar nada** (sin borrar): `src/fonts/assets` a `packages/bloom-ui` (o `packages/bloom-language-compiler/runtime`), `src/icons/remix` y `src/design-tokens`/`src/dom-paints` a `packages/bloom-language/src` como fuentes del generador. Actualizar `generate.ts`, `web-fonts-chrome.mjs`, `engine-entry.ts`. Es el unico bloque con riesgo real de romper generadores: los 4 comandos de verificacion deben quedar en verde.
2. **Stories y storybook** (`src/**/*.stories.*`, `.storybook/`, scripts `storybook*`): nada del toolchain nuevo los importa. Riesgo bajo.
3. **Docs por componente** (la mayoria de los 308 `.mdx` de `docs/` que describen un componente React; no tocar `bloom-*.mdx`, `adr/`, `bloom-toolchain.mdx`, `native-gaps-*`, `toolbar-naming.md`): marcar y retirar las que ya no aplican, el indice se rehace en el paso de documentacion.
4. **Tests de componentes React** (`src/**/__tests__` y `*.test.*` cuyo sujeto es un componente): solo los que nada de `packages/` importa. Los de `src/__tests__` referenciados por `bloom-language` (99 referencias) se quedan hasta resolver el bloque 5.
5. **Oraculo de paridad**: decision de producto, no tecnica. Mientras exista el target `react` del compilador, `parity/*.cases.tsx` necesita los componentes. Opciones: (a) conservar `src/` minimo como «runtime del target react» etiquetado asi y sin publicarlo como libreria; (b) retirar el target `react` y toda la paridad. Hay que decidirlo antes de borrar `src/` de componentes.
6. **Modulos nativos Expo** (`android/`, `ios/*`, podspec, `app.plugin.js`): solo si el nuevo runtime (`crates/native/runtime/*`) ya cubre lo que cargan las apps RN que consumen `@oxy.so/bloom`; hay ramas del audit (lens, keyboard, drawer) que aun viven aqui.
7. **Paquete raiz**: dejar `package.json` como paquete de workspace privado o reducirlo; **no cambiar el nombre ni subir version** sin aprobacion (el CI publica con bump; hoy ninguna version es nueva).

## Por que no se borro nada todavia

- El entorno de esta sesion no tiene `node_modules` en el worktree de consolidacion (no se instala nada) y `cargo` no esta en el PATH del shell; hay un toolchain Rust en `.android-build/bloom-toolchain/cargo`, no verificado para esta tarea. Sin eso, ningun bloque se puede comprobar con `cargo test`, jest ni los generadores.
- La linea base (`claude/toolbar-rename`) sigue avanzando: el integrador esta fusionando `menu-morph`, `deck-snap` y `dom-app`. Un borrado de miles de archivos se rebasaria mal; hay que hacerlo sobre el hash final.
- La decision del bloque 5 (oraculo de paridad) cambia el alcance de todo lo demas.

## Dudoso, se deja y se lista

`src/dom/*` y `ComposerPillBase.tsx` (fuente compartida de constantes del composer), `src/render`, `src/generated`, `src/theme`, todo `src/icons`, `src/fonts`, `src/design-tokens`, `src/dom-paints`, y la carpeta `templates/` (18 templates con fixtures que referencian `src/`).


## Resultado de intentar los bloques 1 y 2 (2026-12-05): no son seguros tal como estan planteados

Se miraron antes de tocar nada; ninguno se ejecuto porque romperia algo que hoy funciona:

- **Bloque 1 (mover fuentes, iconos, design-tokens, dom-paints a un paquete neutral):**
  - `packages/bloom-language-compiler/crates/bloomc/src/dom.rs` (lineas ~552-553) busca las fuentes en `node_modules/@oxy.so/bloom/src/fonts/assets/<archivo>` del **paquete publicado**: es un contrato con el diseño de `@oxy.so/bloom` ya en npm. Mover los archivos solo del repo rompe el compilador al compilar apps que tienen instalado el paquete publicado, salvo que se mantenga esa ruta como alternativa.
  - `src/fonts/font-assets.native.ts` y `font-urls.web.ts` los cargan con `require('./assets/…')` y `import … from './assets/…'` (Metro y el empaquetador necesitan que esten dentro del paquete publicado). Sacarlos de `src/fonts/assets` obliga a cambiar `files` del paquete raiz y su verificacion (`verify:package`), es decir, el contenido publicado.
  - `src/icons/remix` son 608 archivos TSX que importan decenas de componentes; `src/design-tokens` lo importa casi toda la libreria. Moverlos exige reescribir imports en cascada o dejar reexportaciones, y por tanto sigue siendo un solo codigo con dos duenos.
  - Lectores en tiempo de compilacion que si se pueden repuntar sin riesgo: `swift/project.rs` (`include_bytes!`), `standalone_web.rs`, `web-fonts-chrome.mjs`, `app-files-device.mjs`, `bench/noreact/run.sh`, `FontRegistrationTests.swift`, `generate.ts` y `engine-entry.ts`. Se haria como copia generada (un script que sincroniza `packages/bloom-assets/` desde `src/`) hasta que el target `react` salga, en vez de mover.
- **Bloque 2 (stories y Storybook):** lo leen `packages/bloom-language/scripts/verify-parity-web.mjs` (el oraculo web carga `iframe.html?id=language-parity…` y las historias `Language/Parity`), `scripts/no-nativewind/verify-web.mjs` (recorre TODAS las historias), `scripts/task-catalog/tasks.json` (apunta a `src/app-shell/AppShell.stories.tsx` y otras), `scripts/canvas-lab/CanvasLab.tsx` (importa `Canvas.stories`) y `templates/*` (solo existen como historias). Hasta que el target `react` salga, Storybook es parte del oraculo y no se puede quitar.
- **Lo que si se hizo:** nada de codigo. Esta lista de lectores y el borrador de README (con el runtime legado etiquetado) estan preparados; el README final se escribe sobre el hash de integracion.

Lo que puede quitarse sin tocar el oraculo, cuando alguien lo confirme con el toolchain en verde: docs por componente cuya pagina no la lea ninguna herramienta (`docs/*.mdx` de componentes), y el modulo Expo `ios/keyboard`/`BloomKeyboardContent.podspec` si nada lo carga (ramas `feat/*-keyboard-content` siguen pendientes).
