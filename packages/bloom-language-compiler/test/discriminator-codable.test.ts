/**
 * `@discriminator("type")` (shared types' tagged unions): a case is its struct's object with the
 * tag beside its fields, on the wire and in TS (`{ type: "photo", url, width }`), decoded by its
 * tag and encoded back; an unknown tag is a decoding error naming the tags.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type Attachment =
  | { readonly type: 'photo'; readonly url: string; readonly width?: number }
  | { readonly type: 'clip'; readonly url: string; readonly seconds: number };

const m = require('./packages/format-app/Sources/App/Discriminated.bloom') as {
  attachmentsRoundTrip: (text: string) => string;
  photo: (url: string) => Attachment;
  urlOf: (attachment: Attachment) => string;
  unknownTag: () => string;
};

it('codes a discriminated enum flat', () => {
  const wire = [
    { type: 'photo', url: 'p.jpg', width: 320 },
    { type: 'clip', url: 'c.mp4', seconds: 2.5 },
    { type: 'photo', url: 'q.jpg' },
  ];
  expect(JSON.parse(m.attachmentsRoundTrip(JSON.stringify(wire)))).toEqual(wire);
  // The tag is written first.
  expect(m.attachmentsRoundTrip('[{"url":"c","seconds":1,"type":"clip"}]')).toBe(
    '[{"type":"clip","url":"c","seconds":1}]',
  );
  expect(m.photo('a.jpg')).toEqual({ type: 'photo', url: 'a.jpg', width: 640 });
  // A value TS built reads as Bloom's.
  expect(m.urlOf({ type: 'clip', url: 'z.mp4', seconds: 3 })).toBe('z.mp4');
  expect(m.unknownTag()).toContain('a "type" of "photo", "clip"');
});
