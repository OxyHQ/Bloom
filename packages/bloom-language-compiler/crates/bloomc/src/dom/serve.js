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
  // Any address with no file behind it is the app's page: the app reads its address and draws that route, or says it is not found. A handle
  // with a dot (`/@john.doe`) is such an address, though it ends like a file name. Only a request that is plainly for an asset (not a page
  // load: no `text/html` in what it accepts) of a kind the build writes is a 404 when the file is missing.
  fetch: (request) => {
    const page = (request.headers.get('accept') ?? '').includes('text/html');
    const asset =
      /\.(js|mjs|css|map|json|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp3|mp4|webm|wasm|txt)$/i;
    return !page && asset.test(new URL(request.url).pathname)
      ? new Response('Not found', { status: 404 })
      : new Response(Bun.file('index.html'));
  },
});
console.log('Bloom is running at ' + server.url);
