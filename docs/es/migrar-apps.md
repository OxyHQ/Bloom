# Pasar una aplicación a Bloom

La unidad de trabajo es un recorrido completo. Por ejemplo, abrir una conversación desde
la lista, escribir, volver y recuperar el borrador. Mantén el servicio, las cuentas y
los identificadores existentes. Así puedes comparar el comportamiento anterior con el nuevo.

## Qué usa cada aplicación

| Capa | Dónde mirar | Qué resuelve |
| --- | --- | --- |
| Lenguaje | [Guía](../bloom-language-guide.mdx) y [herramientas](../bloom-toolchain.mdx) | Módulos, estado, efectos, modelos y compilación de archivos `.bloom` |
| BloomUI | [AppShell](../../ui/Sources/AppShell) y [navegación](../panel-navigation.md) | Paneles, pestañas, tamaño útil, gestos y posición del contenido |
| Runtime | [Web](../../runtime/web), [Android](../../runtime/android) e [iOS](../../runtime/ios) | DOM, Compose y SwiftUI, respectivamente |
| SDK de cada producto | [Allo](https://github.com/OxyHQ/Allo/tree/main/packages/sdk/bloom) y [Gemies](https://github.com/OxyHQ/Gemies/tree/bloom/packages/sdk/bloom) | Conversaciones o asistentes reutilizables con su servicio |
| Aplicación | [Mention](https://github.com/OxyHQ/Mention/tree/main/packages/frontend), [Allo](https://github.com/OxyHQ/Allo/tree/main/packages/frontend) e [Inbosh](https://github.com/OxyHQ/Inbox/tree/bloom/packages/frontend) | Rutas, textos, sesión, permisos, datos y acciones del producto |

Los enlaces de Inbosh y Gemies apuntan a la rama `bloom`. Comprueba el commit
y el canal antes de usarlos como referencia. Las versiones de desarrollo, las
pruebas locales y la aplicación publicada pueden ir a ritmos distintos.

## Primer cambio desde otro ordenador

1. Lee `AGENTS.md`, las instrucciones del repositorio y su CI. Crea una rama de
   trabajo desde la rama de destino. Localiza `bloom.json` y resuelve las dependencias
   en las rutas declaradas. Reproduce los commits de los ficheros `.pin` o la versión
   exacta del compilador del proyecto con su archivo de bloqueo.
2. Comprueba la aplicación sin cambios. En Mention, desde `packages/frontend`,
   instala la herramienta fijada con `bun install --cwd toolchain --frozen-lockfile --ignore-scripts`
   y ejecuta `bun run bloom check`, `bun run bloom test` y `bun run bloom build web --release`.
   Para otros repositorios usa su comando de CI. En Android comprueba también
   el proyecto Kotlin y la interacción en un dispositivo.
3. Sigue una ruta desde su entrada hasta el store y el SDK. Conserva los permisos,
   la recuperación de sesión, los errores y la sincronización. Prueba los estados
   con datos aislados. El binario real debe abrir la cuenta que corresponda.
4. Si necesitas una capacidad común, añade la prueba que reproduce el fallo y
   corrígela en Bloom. Espera al commit integrado o al paquete publicado que
   consume tu aplicación. Actualiza la referencia y vuelve a probar sin enlaces
   locales ni rutas de tu ordenador.
5. Registra el commit de cada dependencia, las plataformas comprobadas, capturas
   con datos de prueba, el canal de despliegue y la versión anterior recuperable.

## Decisiones de interfaz

- **Navegación.** Monta el contenedor y las barras una vez alrededor de las pestañas.
  El router gestiona Volver en el detalle. Cerrar corresponde a una presentación modal.
  Usa [ThreadPanels](../../ui/Sources/AppShell/ThreadPanels.bloom) para lista y lector.
  Si hay lista y lector, pasa `keepRail: threadSplit()` a `AppShell` con `rail` y
  `scroll: .bounded`. En una sola columna, `drawer: .reveal` desplaza la página
  para descubrir el menú. Conecta `SidebarMenuButton` y `SidebarCloseButton` al
  mismo estado. El espacio entre paneles se decide en cada composición.
- **Barras.** Define las acciones con [ToolbarActions](../toolbar-actions.mdx).
  Cada acción tiene identidad, etiqueta, prioridad, grupo y función. Bloom mide
  el espacio del panel y pasa las acciones que no caben a Más. Una fila manual
  de botones carece de esas prioridades. Reserva `.never` para lo imprescindible.
  [El contrato de las barras](../toolbar-contract.md) explica el material y la navegación.
- **Controles.** Aplica `.environment(adaptiveControls, true)` y, si usas el visor,
  `.environment(adaptiveGalleries, true)` en el padre compartido. El tema de una guía
  debe incluir las barras y el cuerpo. Respeta las áreas seguras y evita añadir un
  segundo fondo o degradado a una barra.
- **Conversación.** Usa [ConversationScreen](../conversation.mdx), `ConversationMessage`
  y `ConversationBar`. `ConversationInput` añade cámara y notas de voz sobre
  `ConversationEditor`. En un asistente usa el mismo editor con `dictation`,
  `suggestions` y `onChoose`. Conserva el campo montado al pasar de la bienvenida
  al hilo. Aplica `.underlay(…)` a la pantalla que contiene la barra inferior para
  que el fondo llegue hasta el borde al abrir el teclado. En Gemies usa
  [AskAliaButton](https://github.com/OxyHQ/Gemies/blob/bloom/packages/sdk/bloom/components/ask-alia/AskAliaButton.bloom)
  con `compact: true` en la barra. Monta [AskAliaPresentation](https://github.com/OxyHQ/Gemies/blob/bloom/packages/sdk/bloom/components/ask-alia/AskAliaSheet.bloom)
  una vez en la raíz y configura `AskAlia.shared` para la cuenta activa. Si la app necesita
  limpiar su contexto, proporciona `onDismiss`. Una sugerencia rellena el borrador y permite
  editarlo. Bloom mide los botones y alinea el texto al cambiar de voz a envío.
- **Hojas.** La hoja decide si necesita una X. Con `.dragIndicator(.handleOnly)` el tirador
  sirve para arrastrar y cerrar al tocarlo. Dale un nombre accesible con `.label(…)`.
  Mantén `BottomSheet` directamente en `.sheet` y coloca `Deferred` dentro de la hoja.
  Comprueba que cerrar y reabrir conserva el borrador y que el botón Atrás funciona.
- **Correo y contenido.** [MailMessage](../mail.mdx) organiza remitente, fecha y
  acciones. [StoriesTray](../stories.mdx) usa `.normal` por defecto y `.xl` en
  Inicio de Mention. Verifica los aros con el tema y el estado de cada historia.
- **Superficies.** Reutiliza [galería](../gallery-panel.mdx),
  [pago](../checkout-sheet.mdx) y [mapas](../maps.mdx). Prueba el ancho real
  del panel, el cambio de tamaño, el gesto a medio recorrido y la cancelación.

## Qué verificar en la revisión

En una ventana estrecha, comprueba los márgenes de los dos extremos. Abre Más
y comprueba que las acciones visibles y las plegadas suman exactamente las
declaradas. Repite al ensanchar, con un título largo y con el teclado abierto.
Cambia de pestaña varias veces, desplaza la lista hasta el final y vuelve desde
un enlace directo. Repite con pérdida de conexión y un cambio de cuenta de prueba.
Separa en el informe las pruebas de web, compilación nativa, dispositivo y producción.

## Historial y entrega

- [Cambios pendientes](../../changes) antes de generar la versión.
- [Historial del compilador y SDK](../../compiler/CHANGELOG.md) y
  [del lenguaje y runtime web](../../runtime/web/CHANGELOG.md).
- [Proceso de publicación](../releasing.mdx) y [guía en inglés](../migrating-apps.mdx).

## Encargo para el agente de cada aplicación

> Lee la guía de migración de Bloom y las reglas de este repositorio. Localiza
> la rama activa, el compilador fijado y los SDK que usa CI. Migra primero un
> recorrido completo con el servicio real. Reutiliza navegación, barras y
> componentes de BloomUI. Cubre cualquier carencia común con una prueba en
> el repositorio responsable. Verifica móvil, escritorio, teclado, cambio de
> tamaño y recuperación de sesión con datos de prueba. Entrega la PR, las
> revisiones exactas, las pruebas realizadas y los pasos de despliegue y reversión.
