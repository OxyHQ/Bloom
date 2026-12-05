# El shell de Bloom: resumen

Aceptado el 2026-12-05 para `.docked` (Gemies) y `.centered` (Mention), que ya están construidos;
`.workspace` (Nilo) está diseñado y no construido. Detalle en [ADR 0006](0006-app-shell.md).

## La pregunta

Gemies, Mention y Nilo necesitan navegación, paneles, barra inferior y drawer. ¿Cómo es una sola pieza,
igual en web y en Android, sin código de layout en cada app?

## La respuesta

Una pieza, `AppShell` (BloomUI, escrita en `.bloom`), con tres partes:

- **Base común.** Pantalla pequeña (menos de `lg`, 1024): panel principal, barra inferior y sidebar como
  drawer. Pantalla normal o ancha: sidebar acoplada, panel principal y panel derecho, **sin barra inferior**.
  Una pantalla es un panel y un solo chrome. El documento hace el scroll en la web.
- **Estilo** (`ShellStyle`): solo cambia la presentación (dónde van las columnas y su ancho), nunca el
  comportamiento. `.docked`: sidebar pegada al borde. `.centered`: columnas agrupadas en el centro.
  `.workspace`: sidebar ancha con árbol de páginas, redimensionable (diseñado).
- **Huecos** (slots): `sidebar`, `main`, `context`, `bar`. Un caso nuevo es contenido de un hueco, no otro shell.

Las condiciones de ancho son `.when(.lg) { v in … }`: en la web son CSS (media query por punto de corte, sin
JS); en Android, el ancho de la ventana. Nada se mide en tiempo de ejecución.

## Qué falta

Poner la navegación de la app dentro de `main` (la pila de navegación aún no se dibuja dentro de una vista en
la web), declarar los destinos una vez, el drawer que desliza el contenido, y probar el cambio de Android en
un dispositivo.
