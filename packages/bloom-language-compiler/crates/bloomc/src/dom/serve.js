import { readdirSync } from 'node:fs';

const routes = Object.create(null);
for (const file of readdirSync('.', { withFileTypes: true })) {
  if (!file.isFile()) continue;
  const asset = Bun.file(file.name);
  routes['/' + encodeURIComponent(file.name)] = () => new Response(asset);
}
routes['/'] = routes['/index.html'];
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT ?? 8081),
  routes,
  // A route of the app (no file extension) is the app's page: the app reads its address and draws that route, or says it is not found.
  fetch: (request) =>
    /\.[a-z0-9]+$/i.test(new URL(request.url).pathname)
      ? new Response('Not found', { status: 404 })
      : new Response(Bun.file('index.html')),
});
console.log('Bloom is running at ' + server.url);
