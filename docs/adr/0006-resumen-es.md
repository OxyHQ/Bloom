# Recarga en caliente e inspector: resumen

Aceptado para la web (construido: `bloom dev web`) y parcialmente para Android (`bloom dev android`,
un bucle de recompilar e instalar), con el resto diseñado. 2026-12-05. El detalle está en
[ADR 0006](0006-hot-reload-and-inspector.md).

## La pregunta

¿Cuál es el equivalente en Bloom del ciclo de edición de React (Fast Refresh y las devtools)? Guardar
un `.bloom`, ver la app cambiar al instante con su estado, ver en la página qué falla y señalar un
nodo para llegar a la línea que lo dibujó. ¿Y qué puede ser eso en Android?

## Qué había (comprobado en `origin/main`)

- `bloom run web`: un bundle de `bun build` servido como archivos estáticos. Sin vigilar nada; recargar
  perdía el estado.
- `bloom run android`: emitir Kotlin, `assembleDebug`, `adb install -r` y arrancar. Una vez, y arrancaba
  en la raíz.
- `bloom run go` (ADR 0005, A1) y el cargador de BloomGO en Kotlin (A2): sirven y verifican un paquete
  de Bloom IR. **No hay app de BloomGO ni VM en `main`** (el PR #1193 sigue en borrador): hoy BloomGO no
  recarga ninguna UI, tiene la mitad del protocolo que descarga y verifica, no la que reata.
- Hot reload de Compose: ninguno.

## La web

- **Sin bundler en el bucle.** Cada módulo es un módulo ES, compilado y guardado en memoria por el servidor
  de desarrollo. Un guardado compila el archivo cambiado (y a quienes lo importan, solo si lo que ven de él, su
  interfaz, cambió), borra los tipos y empuja. La build de producción no se toca: sigue con `bun build` y su
  salida es byte a byte la de antes.
- **Un módulo se sustituye importándolo otra vez con otra versión**, y también a los módulos que lo importan.
  Si el cambio no se puede aplicar (la entrada, `Package.bloom`, un recurso, una fuente, un catálogo de
  cadenas), el servidor manda `reload` y la página vuelve donde estaba (ruta, scroll, texto escrito).
- **Una vista es una función estable con un cuerpo reemplazable** (`$devView`); cada llamada es una instancia en
  un árbol. El cambio construye el cuerpo nuevo de cada instancia viva, pone su elemento donde estaba el viejo y
  conserva scroll y foco (los halla por lo que es cada elemento, no por su posición). Es la forma de React Fast
  Refresh sobre señales.
- **`@State` es una celda con clave** (`$devState`): se encuentra por la ruta de la instancia (`/App:0/Chat:0`) y el
  nombre y tipo del estado; si el tipo cambia, empieza de cero.
- **Un error nunca deja la página en blanco**: se queda la última build buena y una superposición muestra
  `archivo:línea:columna`, el mensaje y el marco del compilador, y se cierra sola al guardar algo que compile.
- **Inspector**: `data-bloom-src="archivo:línea:columna"` y `data-bloom-view` en cada nodo (solo en desarrollo, el
  compilador los emite con `Options::devtools`, que solo pone `bloom dev web`). `Alt+Shift+I` activa el inspector;
  pasar el ratón resalta y da vista, origen, tamaño, padding y margen; clic abre el editor
  (`vscode://file/…`, configurable con `--editor`), Mayús+clic copia la ruta, Alt+clic abre sin activarlo; el
  panel muestra el árbol de vistas y el estado, las props y el entorno de la seleccionada.
- **Coste en producción: cero.** Nada de las herramientas está en una build de producción; no hace falta quitarlo
  porque nada lo referencia (una prueba lo comprueba y la salida es idéntica a la del compilador de `origin/main`).
- **Límites honestos**: un módulo con estado propio (un `@Observable` que crea) se crea de nuevo si cambia él o
  algo que importa (como en Fast Refresh); los efectos (`.task`, `.onAppear`) de una vista reconstruida se repiten;
  el servidor escucha solo en el loopback.

## Android

- **(a) BloomGO**: la respuesta correcta cuando llegue la VM (reatar IR sin instalar, con estado). Hoy no recarga
  nada y no corre proyectos con `extern native` ni bindings, como Gemies y Mention. Nada que construir antes de la VM.
- **(b) Compose Live Edit**: lo maneja el IDE (el agente de despliegue redefine las clases en el proceso y el
  runtime de Compose invalida los grupos); hasta donde sé no tiene línea de comandos, y Compose Hot Reload de
  JetBrains es de escritorio. `bloom run` no puede llamarlo.
- **(c) Recompilar, `adb install -r` y relanzar**: **construido** (`bloom dev android`). Vigila el paquete,
  compila como `bloom run android` (el daemon de Gradle queda caliente), instala encima y arranca otra vez **en
  las mismas pantallas**: la build de depuración lleva un proveedor de contenido (`app/src/debug/`, no está en
  release) que escribe la pila de rutas; la siguiente build la lee con `run-as` antes de reemplazar la app y abre
  las mismas rutas por deep link. No se conserva el proceso: estado de una pantalla, scroll, texto en un campo.
- **Un hot swap propio de Compose** (diseño, no construido): compilar solo el Kotlin cambiado con el mismo compilador
  de Kotlin y de Compose, `d8`, empujar las clases y redefinirlas con un agente JVMTI (`am attach-agent`), y pedir al
  runtime de Compose que recomponga los grupos. Costes: un agente nativo por ABI, los límites de ART (el cuerpo de
  un método sí; un campo o una clase no, y eso cae en (c)) y la API interna `HotReloader`. Es un mes de trabajo, no un
  parche.

**Decisión:** construir (c) ya, diseñar el hot swap propio aquí y dejar que BloomGO llegue con la VM.

## No decidido aquí

iOS (`bloom dev ios`), un móvil por la LAN para la web (`--lan`), y mapas de fuente del JavaScript servido a la
línea del `.bloom`.
