// `node --test scripts/visual-parity`: the harness's image code, which every number of a report rests on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, crop, decode, encode, resize, sideBySide } from './png.mjs';

const solid = (width, height, [r, g, b]) => {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([r, g, b, 255], i * 4);
  return { width, height, data };
};

test('a PNG survives encode and decode', () => {
  const image = solid(7, 5, [10, 200, 30]);
  image.data.set([1, 2, 3, 255], 4);
  const back = decode(encode(image));
  assert.equal(back.width, 7);
  assert.equal(back.height, 5);
  assert.deepEqual([...back.data], [...image.data]);
});

test('identical images differ nowhere, and a patch is counted by its area', () => {
  const a = solid(10, 10, [100, 100, 100]);
  assert.equal(compare(a, solid(10, 10, [100, 100, 100])).percent, 0);
  const b = solid(10, 10, [100, 100, 100]);
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 10; x++) b.data.set([255, 0, 0, 255], (y * 10 + x) * 4);
  assert.equal(compare(a, b).percent, 50);
  // A shade under the tolerance is not a difference.
  assert.equal(compare(a, solid(10, 10, [110, 100, 100]), 24).percent, 0);
});

test('images of two sizes are compared over what both have, and say so', () => {
  const result = compare(solid(10, 10, [0, 0, 0]), solid(8, 12, [0, 0, 0]));
  assert.equal(result.width, 8);
  assert.equal(result.height, 10);
  assert.equal(result.sizeMismatch, true);
});

test('crop, resize and side by side keep their sizes', () => {
  const a = solid(20, 10, [5, 5, 5]);
  assert.equal(crop(a, 2, 1, 6, 4).data.length, 6 * 4 * 4);
  assert.equal(resize(a, 40, 20).width, 40);
  const both = sideBySide([a, a], 4);
  assert.equal(both.width, 44);
  assert.equal(both.height, 10);
});
