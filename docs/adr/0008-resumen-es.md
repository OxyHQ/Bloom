# El shell de Bloom: resumen

Aceptado el 2026-12-05 para `.docked` (Gemies) y `.centered` (Mention), que ya están construidos;
`.workspace` (Nilo) está diseñado y no construido. Detalle en [ADR 0008](0008-app-shell.md).

## La pregunta

Gemies, Mention y Nilo necesitan navegación, paneles, barra inferior y drawer. ¿Cómo es una sola pieza,
igual en web y en Android, sin código de layout en cada app?

## La respuesta

Una pieza, `AppShell` (BloomUI, escrita en `.bloom`), con tres partes:

- **Base común.** Pantalla pequeña (menos de `lg`, 1024): panel principal, barra inferior y sidebar como
  drawer. Pantalla normal o ancha: sidebar acoplada, panel principal y panel derecho, **sin barra inferior**.
  Una pantalla es un panel y un solo chrome. Con **un solo panel principal** (lo normal) hace scroll el documento: la barra del navegador, la rueda en cualquier punto, sidebar y panel derecho como columnas pegajosas (`sticky`) y la barra inferior pegajosa. Con **varios paneles** (Deck, división) los paneles son acotados: cada uno es una pantalla con su propio scroll y el documento no se mueve (`scroll: .bounded`). Un panel partido en dos es un `VStack` de dos pantallas.
- **Estilo** (`ShellStyle`): solo cambia la presentación (dónde van las columnas y su ancho), nunca el
  comportamiento. `.docked`: sidebar pegada al borde. `.centered`: columnas agrupadas en el centro.
  `.workspace`: sidebar ancha con árbol de páginas, redimensionable (diseñado).
- **Presentación** (`presentation: .flat | .framed`): `.framed` dibuja cada panel como una **tarjeta** (fondo, radio 24, 12 px al borde de la ventana, la sidebar fuera de las tarjetas), la misma que la de Gemies (comparten los tokens `--bl-panel-*`). En el documento el marco queda quieto detrás del contenido; acotado, es una caja que recorta su scroller.
- **Huecos** (slots): `sidebar`, `main`, `context`, `bar` y `topBar` (una barra de herramientas a lo ancho de la ventana sobre la sidebar y los paneles desde `md`, la de Accounts: la primera fila de una columna tan alta como la ventana, con el shell acotado en el espacio que queda, así la barra no se mueve, la sidebar llena ese espacio y nada más y cada panel desplaza su pantalla, no la página; flujo puro; bajo `md` no se dibuja y la página vuelve a ser el documento). Un caso nuevo es contenido de un hueco, no otro shell.

Las condiciones de ancho son `.when(.lg) { v in … }`: en la web son CSS (media query por punto de corte, sin
JS); en Android, el ancho de la ventana. Nada se mide en tiempo de ejecución.

## Qué falta

Los controles para redimensionar entre celdas no existen en el DOM (el kit viejo los tiene): hacen falta un separador accesible, un arrastre con el puntero y las flechas del teclado; está descrito en el ADR.

Poner la navegación de la app dentro de `main` (la pila de navegación aún no se dibuja dentro de una vista en
la web), declarar los destinos una vez, el drawer que desliza el contenido, y probar el cambio de Android en
un dispositivo.
