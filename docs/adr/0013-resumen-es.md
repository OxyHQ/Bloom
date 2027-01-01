# Una página por dirección en el edge: resumen

Aceptado el 2026-12-10. Detalle en [ADR 0013](0013-edge-documents.md).

## La pregunta

`bloom build web` escribe una sola página para todas las direcciones. Un buscador que pide `/p/<id>` recibe el título de la app, sin descripción,
canonical ni datos estructurados, y un `200` aunque la ruta no exista. Lo que posiciona a Mention en `main` (posts y perfiles prerenderizados con su
JSON-LD, `noindex` para lo pobre, sensible o excluido, canonicals, 404 y 410 reales, sitemaps, robots.txt, redirecciones 301) lo renderiza su backend,
porque esas decisiones necesitan datos que la API pública no expone.

## La respuesta

- **Bloom genera el Worker de cada app web** (`.bloom/dist/web-worker/index.js`). La app solo conserva su `wrangler.toml` (nombre, dominio) apuntando
  a él, con `run_worker_first = true` y `not_found_handling = "none"`.
- **`bloom.json` gana `web`:** `documents` (el origen que conoce cada página: `origin` y el `host` público) y `redirects` (301, con la query, en sintaxis
  de rutas de archivo).
- **Cada dirección que no es un archivo es una página:** el `index.html` del build con el estado que dan las rutas de la app (404 con `noindex` si
  ninguna la tiene; la de no encontrado no cuenta). Con origen de documentos, se le pide la página (`X-Bloom-Document: parts`) y su respuesta
  `application/vnd.bloom.document+json` (`head`, `body`, `noscript`, `lang`, y si es su página o una ruta de la app) se mezcla en el HTML: su head
  sustituye descripción, robots, Open Graph, Twitter, canonical y JSON-LD del build; su estado y su `X-Robots-Tag` son los de la página. Las
  redirecciones del origen se reenvían en el host de la petición (la beta sigue en beta); robots.txt, sitemaps, ActivityPub y oEmbed pasan tal cual;
  un origen que responde HTML deja la página como está; un origen caído da 503 con `Retry-After` y `noindex`.
- **Caché en el edge** bajo la dirección pedida, en el host que sirve el Worker (`https://<host de la petición><ruta>`), nunca bajo el de
  producción desde una beta (la caché de la zona es una sola); en producción es la dirección pública, así la purga de esa URL la purga, y una beta
  guarda su copia 60 s como mucho; sirve lo caducado dentro de
  `stale-while-revalidate` mientras vuelve a pedirlo.
- **Hosts, archivos y cabeceras (2026-12-17, para gemies.ai):** `web.hostRedirects` (`{ "www.gemies.ai": "gemies.ai" }`) manda todo un host a
  otro con 301 (308 si no es GET ni HEAD), con ruta y query; un archivo que el build no tiene (último segmento con punto) pedido por algo que no es
  una navegación (una imagen, un script, un fetch) es un 404 sin caché, nunca la página, salvo que una ruta de la app responda esa dirección o haya
  origen de documentos; `web.headers` da cabeceras por dirección (sintaxis de rutas de archivo) a los archivos del build, igual en el Worker y en
  `bloom dev web`, en lugar de un `_headers`. Un prefijo literal ya hace 404 real lo demás: `app/@[handle]/index.bloom` es `/@:handle`.
- **En el navegador**, el head que escribió el servidor (marcado `data-bloom-head="server"`) manda en su dirección: los `.documentTitle`/`.documentMeta`…
  de lo mismo esperan. Al ir a otra dirección se retira y se aplican los de las vistas.

## Portada pública incluida en la compilación

Una app sin origen de documentos puede indicar `"web": { "staticDocuments": { "/": "web/home.json" } }`.
El JSON aporta HTML público (`body`, `noscript`), datos estructurados (`structuredData`) y, opcionalmente,
el idioma del contenido (`lang`). El Worker conserva la app y sus reglas de seguridad e indexación.
Solo se admiten rutas fijas y contenido común a todos los lectores. Los archivos se leen al compilar
y deben quedar dentro del paquete, fuera de `public/`. [Ejemplo](./0013-edge-documents.md#public-content-known-at-build-time-webstaticdocuments).

## Lo que no entra

- Renderizar en servidor las pantallas de Bloom: el renderizador DOM aún no hidrata, y `main` tampoco pinta SSR (su primer frame solo lo ve quien no
  ejecuta JavaScript); el `body` del origen conserva eso.
- Un `head(params)` por ruta escrito en Bloom: para Mention solo preguntaría a su backend. Vendrá para apps sin origen de documentos.
