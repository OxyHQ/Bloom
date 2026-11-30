#!/usr/bin/env node
// The decode bench's input: #1153's 200-post Mention feed page (bench/noreact/logic/server.mjs's
// `page200`), byte for byte, written to the path given.
import { writeFileSync } from 'node:fs';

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
writeFileSync(process.argv[2], JSON.stringify(page(200, 'c201')));
