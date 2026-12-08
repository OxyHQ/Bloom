// node --test test/: a route's address with its values (src/urls.js).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { fillPattern, patternParams } = require('../src/urls.js');

test('an address takes its values, encoded, and drops an empty Optional one', () => {
  assert.deepEqual(patternParams('/p/:id/*rest'), [
    { name: 'id', optional: false, rest: false },
    { name: 'rest', optional: false, rest: true },
  ]);
  assert.equal(fillPattern('/', {}), '/');
  assert.equal(fillPattern('/p/:id', { id: 'a b' }), '/p/a%20b');
  assert.equal(fillPattern('/@:handle', { handle: 'ana' }), '/@ana');
  assert.equal(fillPattern('/search/:query?', {}), '/search');
  assert.equal(fillPattern('/docs/*rest', { rest: 'a/b' }), '/docs/a/b');
});
