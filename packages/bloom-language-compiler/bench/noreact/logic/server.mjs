#!/usr/bin/env node
// The mock Oxy auth server and Mention API ADR 0004's logic prototype runs against.
//   POST /auth/session/refresh {refreshToken}  → {accessToken: "fresh-N", expiresAt} after 40 ms
//   GET  /api/feed/for_you[?cursor=]            → a 20-post page; 401 unless the bearer token is
//                                                 "fresh-*" or "expired-*" (revoked-* is refused)
//   GET  /fixture/page200                       → a 200-post page (the decode benchmark's input)
//   GET  /stats[?reset]                         → {maxInFlight}: the most feed reads at once
// Prints `listening <port>`.
import { createServer } from 'node:http';

let refreshes = 0;
let inFlight = 0;
let maxInFlight = 0;
const post = (i) => ({
  id: `p${i}`,
  text: `Post ${i}: a few words about something, with a link https://mention.org/p/${i} and #tags`,
  createdAt: new Date(Date.UTC(2026, 10, 30, 12, 0, i % 60)).toISOString(),
  author: {
    id: `u${i % 17}`,
    username: `user${i % 17}`,
    name: `User ${i % 17}`,
    avatar: i % 3 ? `https://cloud.oxy.so/a/${i % 17}.jpg` : null,
    verified: i % 5 === 0,
  },
  stats: { likes: i * 7, reposts: i * 2, replies: i % 9 },
  media:
    i % 4 === 0 ? [{ id: `m${i}`, type: 'image', url: `https://cloud.oxy.so/m/${i}.jpg` }] : [],
  isLiked: i % 2 === 0,
});
const page = (n, cursor) => ({
  items: Array.from({ length: n }, (_, i) => post(i + 1)),
  nextCursor: cursor,
  hasMore: cursor !== null,
});
const page200 = JSON.stringify(page(200, 'c201'));

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  };
  if (req.method === 'POST' && url.pathname === '/auth/session/refresh') {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const { refreshToken } = JSON.parse(raw || '{}');
      if (refreshToken !== 'refresh-1') return send(401, { message: 'bad refresh token' });
      refreshes += 1;
      setTimeout(
        () => send(200, { accessToken: `fresh-${refreshes}`, expiresAt: Date.now() + 3_600_000 }),
        40,
      );
    });
    return;
  }
  if (url.pathname === '/api/feed/for_you') {
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    if (!/^(fresh|expired)-/.test(token))
      return send(401, { message: 'token revoked', code: 'UNAUTHORIZED' });
    if (req.headers['accept-language'] !== 'es')
      return send(400, { message: 'no Accept-Language' });
    const cursor = url.searchParams.get('cursor');
    // Held 20 ms, so concurrent reads overlap here (`/stats` reports how many did).
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    setTimeout(() => {
      inFlight -= 1;
      send(200, page(20, cursor ? `${cursor}-next` : 'c1'));
    }, 20);
    return;
  }
  if (url.pathname === '/fixture/page200') return send(200, page200);
  // The most feed reads in flight at once since the last `/stats?reset`.
  if (url.pathname === '/stats') {
    const stats = { maxInFlight };
    if (url.searchParams.has('reset')) maxInFlight = 0;
    return send(200, stats);
  }
  send(404, { message: 'not found' });
});
server.listen(Number(process.argv[2] ?? 0), '127.0.0.1', () =>
  console.log(`listening ${server.address().port}`),
);
