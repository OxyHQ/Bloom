> Decisión histórica. Sustituida por [la vuelta a React y Expo](0005-react-and-expo.md).

# Dejar React: resumen

Aceptado el 2026-11-30: el propietario dijo que sí a D1, D2, D5 y D6; D3 lo decidió main; y D4
pasa a ser **Bloom Updates**, nuestro propio sistema de actualizaciones al momento. El detalle, las
tablas y los métodos están en [ADR 0004](0004-leaving-react.md); los prototipos y sus scripts, en
el PR #1153.

## La pregunta

¿Qué hace falta para que ninguna app de Oxy dependa de React, React Native ni React DOM, en
ninguna plataforma, y en qué orden, sin que nada empeore por el camino?

## Lo que React nos da hoy (Mention, `main`)

- **969 ficheros TypeScript (137.484 líneas), 157 rutas.** React y React Native dibujan todo; los
  hooks (`useCallback` 1.186, `useState` 775, `useMemo` 506, `useEffect` 377) pasan a ser `@State`,
  `.task` y `.onChange`.
- **Lo nativo tiene sustituto conocido:** navegación con el enum `Routable`, push (FCM, APNs),
  enlaces profundos desde `Package.bloom`, almacenamiento (`BloomStorage`, ya en Kotlin), red
  (`HTTPClient`), imagen y vídeo (Media3, AVPlayer), gestos y animación de Compose y SwiftUI,
  Lottie y LiveKit con sus SDK nativos.
- **OTA:** Bloom Updates (abajo): parches al momento, sin pasar por las tiendas.
- **El nudo son las librerías TypeScript:** `@oxy.so/services` (210 ficheros; casi todo UI de
  React), `@oxy.so/core` (242), react-query (136), i18next (315), zustand (20 stores) y los tipos
  compartidos (257). Kotlin y Swift no pueden llamar a TypeScript.

## Las librerías: medido

- **A. Escribirlas en Bloom y compilarlas a cada plataforma** (recomendado). Un camino de
  `@oxy.so/core` (la sesión, el refresco antes de caducar, el 401 que refresca y reintenta, un
  solo refresco para llamadas a la vez) y el feed de Mention, en 203 líneas de Bloom. Se compiló
  sin cambios a TypeScript y a Kotlin y ambos corrieron contra un servidor de prueba con las
  mismas respuestas. Encontró dos diferencias entre backends: `async let` va en serie en Kotlin,
  y un `actor` significa cosas distintas (TypeScript espera a que acabe; Kotlin, como Swift, no),
  así que el mismo código hace 1 refresco en uno y 5 en el otro. Por eso hace falta una sola batería
  de conformidad en CI para todos los backends.
- **B. Portarlas a mano a cada plataforma:** tres copias que se separan. Solo para lo que es
  propio de la plataforma (Keystore, Keychain).
- **C. Un motor JavaScript embebido solo para la lógica:** el cliente de `@oxy.so/core` son
  549 KiB (169 KiB gzip), 1,35 MB de bytecode de Hermes, unos 4,4 MB de motor por ABI y un puente
  en Kotlin y Swift para `fetch`, temporizadores, cripto y almacenamiento. Queda como plan B para
  una librería de terceros.

## Nativo sin React Native: fases y puertas

1. **Islas** (ya): pantallas Compose dentro de la app React Native.
2. **Pantalla a pantalla:** más rutas nativas; sus dependencias TypeScript pasan a Bloom antes.
3. **Cambio de anfitrión:** la app pasa a ser Compose o SwiftUI y aloja React Native solo para las
   pantallas que queden (decisión D6).
4. **Fuera React Native:** sin Hermes, sin Reanimated, sin bundle.

Las islas solas nunca descargan React Native: una isla dibuja el estado de React Native, que
sigue llevando el armazón, la navegación, los datos y el resto de pantallas. Para pasar a la fase 3
hacen falta antes pantallas nativas dueñas de sus datos (BloomData y `@oxy.so/core` en Bloom) y
navegación nativa en el runtime.

Cada fase pasa solo si cumple sus puertas en el Pixel 8a (arranque hasta el feed, memoria,
fotogramas perdidos, latencia de un toque, tamaño del APK, paridad de funciones y la batería de
conformidad): al principio, nada peor que hoy; al final, los números del ADR 0003 (118 ms, un
tercio de memoria).

## La web sin React: medido

Un backend nuevo: cada vista se compila a código que construye el DOM una sola vez, con
reactividad fina (cada lectura de estado se enlaza a su nodo y nada más se toca), CSS real con
los tokens de Bloom y el tema del mismo motor de color. La pantalla de Ajustes → Notificaciones,
del mismo `.bloom`, en Chrome con la CPU a ×4:

| | Hoy (React) | DOM directo |
|---|---|---|
| JavaScript antes de pintar | 2.829 KiB (919 gzip) | **7,5 KiB (2,9 gzip)** |
| Pantalla lista | 1.004 ms | **80 ms** |
| Memoria JS | 11,9 MB | **1,2 MB** |
| Toque hasta pintar (mediana) | 79,6 ms | **13,3 ms** |
| Peor interacción (INP) | 232 ms | **32 ms** |

El lote 1 de Mention aún suma 480 KB a la web tras el trabajo de tamaño (lang-runtime-split-1);
con el DOM directo la página entera, con su runtime, son 7,5 KiB. El problema de tamaño no se
reduce: desaparece.

## Bloom Updates: actualizaciones al momento en las apps nativas

- **Lo que permiten las tiendas.** Apple (licencia de desarrollador, 3.3.1(B)) prohíbe descargar
  código ejecutable, pero permite código **interpretado** si no cambia el propósito de la app, no
  se salta la firma ni el sandbox y no monta una tienda de apps. Google Play prohíbe descargar dex,
  JAR o `.so`, con la misma excepción para código que corre en una máquina virtual o un intérprete
  con acceso indirecto a Android. Es lo que usan Expo Updates, CodePush y Shorebird.
- **La arquitectura.** La versión de la tienda es Kotlin y Swift compilados (sin coste si no hay
  parche). Un parche son las funciones `.bloom` que cambian, compiladas a **Bloom IR** (un
  bytecode compacto) e interpretadas por una **Bloom VM** pequeña dentro de la app; lo que no
  cambia sigue compilado. El runtime, BloomUI, la biblioteca estándar, las listas, los gestos y el
  motor de cristal no salen nunca de lo compilado: el parche los llama.
- **Entrega.** Oxy Updates, ampliado: canales, versiones, firmas (Ed25519, publicado desde CI),
  deltas, despliegue por porcentajes, botón de apagado y vuelta atrás si un parche falla al
  arrancar; los ficheros en R2 detrás del CDN de Cloudflare.
- **"Al momento".** El parche se baja en segundo plano y se aplica en el siguiente punto seguro,
  sin reiniciar: la pantalla abierta se redibuja con el código nuevo y conserva su estado.
- **Medido** (la misma pantalla, compilada frente a interpretada): la lógica de un interruptor
  pasa de 0,02 a 0,35 µs, la de una fila de 0,2 a 0,7 µs y decodificar 200 posts de 0,7 a 1 ms.
  Un fotograma son 8.300 µs: no se nota. Falta medir un cuerpo de vista interpretado mientras
  Compose dibuja, en el Pixel 8a, y la VM de Swift en un iPhone.
- **Que nada empeore.** Sin parche, la app es la compilada. Un parche solo sale si la app
  parcheada pasa las mismas puertas en el Pixel 8a, y se despliega 1 %, 10 %, todos.
- **Política.** Los parches son para arreglos y cambios dentro del propósito de la app; una
  función nueva que cambie lo que la app es pasa por revisión.

## Orden

En paralelo ya: el backend de Kotlin, vídeo, la migración de Mention y el tamaño del runtime.
Carriles nuevos: el backend DOM en bloomc, la batería de conformidad, `@oxy.so/core` y
`@oxy.so/services` en Bloom (en el repo de oxy), el anfitrión nativo de Android, y para Bloom
Updates: el Bloom IR en bloomc, la VM de Android, la VM de iOS, Oxy Updates para Bloom y el
cliente de actualizaciones. **iOS espera al MacBook en hangar**: el backend de Swift nunca se ha
compilado ni medido.

## Decisiones del propietario (2026-11-30)

- **D1.** La web también deja React, con el backend DOM: **sí**.
- **D2.** Las librerías TypeScript se escriben en Bloom: **sí**.
- **D3.** Un `actor` significa lo mismo que en Swift en todos los backends: **decidido por main**.
- **D4.** Nada de "solo por las tiendas": **Bloom Updates**, actualizaciones al momento.
- **D5.** `@oxy.so/core` y `@oxy.so/services` en Bloom viven en el repo de oxy y sus paquetes
  TypeScript se generan desde Bloom: **sí**.
- **D6.** Android cambia pronto a un anfitrión nativo, alojando React Native para lo que quede:
  **sí**.
