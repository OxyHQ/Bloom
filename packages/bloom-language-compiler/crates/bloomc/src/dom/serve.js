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
  fetch: () => new Response('Not found', { status: 404 }),
});
console.log('Bloom is running at ' + server.url);
