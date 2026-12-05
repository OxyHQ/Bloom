import { readdirSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

// Every file of the build (its folders too: `resources/`, `fonts/`, a `.well-known/` of `public/`) is a route by its path.
const routes = Object.create(null);
for (const file of readdirSync('.', { withFileTypes: true, recursive: true })) {
  if (!file.isFile()) continue;
  const path = relative(
    process.cwd(),
    resolve(file.parentPath ?? file.path ?? '.', file.name),
  ).split(sep);
  const asset = Bun.file(path.join('/'));
  const type = path.at(-1).endsWith('.webmanifest') ? 'application/manifest+json' : undefined;
  routes['/' + path.map(encodeURIComponent).join('/')] = () =>
    new Response(asset, type ? { headers: { 'content-type': type } } : undefined);
}
routes['/'] = routes['/index.html'];
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT ?? 8081),
  routes,
  // What no file answers: an address with a file's extension (`/sw.js`, `/favicon.ico`, `/missing.png`) is a file that is not there,
  // a real 404; any other address is a route of the app (no file extension): the app reads its address and draws that route, or says
  // it is not found.
  fetch: (request) =>
    /\.[a-z0-9]+$/i.test(new URL(request.url).pathname)
      ? new Response('Not found', {
          status: 404,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        })
      : new Response(Bun.file('index.html')),
});
console.log('Bloom is running at ' + server.url);
