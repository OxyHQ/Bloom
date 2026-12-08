# BloomGO: resumen

Propuesto el 2026-12-04. El propietario aprobó el nombre **Atrium by Bloom** y pidió el ADR, un
plan completo y construirlo hasta producción. **Renombrado desde Atrium el 2026-12-06:** el
propietario eligió **BloomGO**, como Expo Go. Nada con el nombre antiguo se había publicado, así que
no queda ningún alias (`atrium://`, `bloom-atrium/1`, `bloom run atrium`). El detalle está en
[ADR 0005](0005-bloomgo-bloom-app-host.md). Nada está construido todavía.

## La pregunta

Bloom ya no tiene React, TSX ni Expo. ¿Cómo llega un proyecto `.bloom` a un móvil sin una
compilación de Gradle o Xcode por proyecto, como hace Expo Go con Expo?

## La respuesta

- **BloomGO es una app de tienda normal (AOT, Compose y SwiftUI, sin JavaScript)** que descarga el
  Bloom IR de un proyecto, lo verifica y lo ejecuta en la **VM de Bloom**, dibujando con los nodos
  nativos de BloomUI. Es el mismo permiso que ya usa Bloom Updates (ADR 0004): código interpretado,
  que solo llama a lo que la app ya contiene, dentro de su propósito (probar proyectos Bloom, como
  Expo Go).
- **Catálogo de runtime (`bloomGoRuntime`):** como los módulos nativos fijos de Expo Go. Un proyecto
  con `extern native`, bindings o nativos fuera del catálogo no corre en BloomGO: usa `bloom run`
  (compilación completa, como hoy), que hace de dev client.
- **Bucle de desarrollo:** `bloom run go` compila a IR, sirve el proyecto desde un servidor de
  desarrollo y muestra un **QR** (`bloomgo://host:puerto/sesión#token`). BloomGO lo abre, verifica el
  SHA-256 de cada módulo y arranca el proyecto. Cada vez que guardas, empuja solo los módulos
  cambiados y se reengancha sin reiniciar (el estado se conserva). Un error de compilación se ve
  en BloomGO con fichero y línea.
- **Compartir:** `bloom publish preview` publica el IR firmado (Ed25519) por Oxy Updates, sin
  servicio nuevo ni coste nuevo (R2 + CDN, como decidió ADR 0004).
- **Seguridad:** el token solo viaja en el fragmento del enlace, el servidor solo sirve IR y assets,
  comprueba `Host` y `Origin`, y escucha en loopback salvo `--lan`. Cada proyecto es un invitado:
  almacenamiento propio, ninguna cookie, ningún acceso a datos de BloomGO. La cuenta de BloomGO es
  opcional.
- **Distribución:** APK firmado en un Release de GitHub (gratis), luego Play internal testing y
  Play; iOS con TestFlight cuando exista el Mac, el backend Swift y la VM de iOS. CI en runners de
  GitHub (macOS gratis porque Bloom es público); nada en tu PC.

## Fases

A0 ADR y especificación · A1 compilador y servidor de desarrollo · A2 shell Android y cargador ·
A3 la VM de Android ejecuta un proyecto (depende del PR #1193, aún borrador) · A4 bucle en vivo ·
A5 previews por Oxy Updates · A6 distribución Android · A7 iOS · A8 documentación. A1 y A2 se
construyen primero; A3 y A4 esperan a la VM.

## Qué bloquea

A3 y A4 esperan a la VM de Android (PR #1193, borrador); A5 a `oxy-updates-bloom-1`; A7 (iOS) a una VM de iOS que no existe, al backend Swift sin compilar nunca y al MacBook. A0, A1 y A2 no esperan a nada. BloomGO no añade paquetes npm ni subpaths públicos sin que lo decidas tú.

## Lo que solo puede hacer el propietario

Cuenta de Google Play (pago único), Apple Developer Program (anual), el MacBook en hangar, el
dominio del enlace `https`, las claves de firma como secretos de GitHub, y comprobar nombre, id de
aplicación y dominio antes del primer listado ("Go" es también un lenguaje y "Expo Go" otra app).

## Riesgos principales

La VM es el camino más largo; un proyecto interpretado es más lento que uno AOT (BloomGO es para
desarrollar y compartir, no un runtime de producción); el catálogo limita los proyectos; un
servidor en la LAN es superficie de ataque; la revisión de tienda podría leer BloomGO como una tienda
de apps.
