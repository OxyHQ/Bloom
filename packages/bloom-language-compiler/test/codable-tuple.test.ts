/**
 * A `Codable` tuple (shared types' `[lng, lat]`): a JSON array of its items, TS's
 * `readonly [number, number]`. Its labels are Bloom's alone; an array of another length, or an
 * item of the wrong type, does not decode, and the error names the item.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

interface GeoPoint {
  readonly type: string;
  readonly coordinates: readonly [lng: number, lat: number];
}

interface Track {
  readonly name: string;
  readonly points: readonly (readonly [number, number])[];
  readonly bounds: readonly [number, number, number, number] | undefined;
  readonly label: readonly [string, number, boolean];
}

const m = require('./packages/format-app/Sources/App/CodableTuples.bloom') as {
  decodePoint: (text: string) => GeoPoint;
  encodePoint: (point: GeoPoint) => string;
  latitude: (point: GeoPoint) => number;
  decodeTrack: (text: string) => Track;
  trackRoundTrip: (text: string) => string;
};

/** The message of what `run` throws. */
function thrown(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as { message: string }).message;
  }
  return '';
}

it('decodes and encodes a tuple as a JSON array', () => {
  const point = m.decodePoint('{"type":"Point","coordinates":[2.17,41.38]}');
  expect(point.coordinates).toEqual([2.17, 41.38]);
  expect(m.latitude(point)).toBe(41.38);
  expect(JSON.parse(m.encodePoint({ type: 'Point', coordinates: [1, 2] }))).toEqual({
    type: 'Point',
    coordinates: [1, 2],
  });
  const track = '{"name":"t","points":[[1,2],[3,4]],"bounds":[0,0,5,5],"label":["a",1,true]}';
  expect(JSON.parse(m.trackRoundTrip(track))).toEqual(JSON.parse(track));
  expect(m.decodeTrack('{"name":"t","points":[],"label":["a",1,false]}').bounds).toBeUndefined();
});

it('rejects an array of another length, or an item of the wrong type', () => {
  expect(thrown(() => m.decodePoint('{"type":"Point","coordinates":[1,2,3]}'))).toBe(
    'GeoPoint.coordinates: expected an array of 2, found an array of 3',
  );
  expect(thrown(() => m.decodePoint('{"type":"Point","coordinates":{"lng":1}}'))).toBe(
    'GeoPoint.coordinates: expected an array of 2, found an object',
  );
  expect(thrown(() => m.decodeTrack('{"name":"t","points":[[1,"2"]],"label":["a",1,true]}'))).toBe(
    'Track.points[1]: expected a number, found a string',
  );
});
