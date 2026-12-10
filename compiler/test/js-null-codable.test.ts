/**
 * `@jsNull` on a Codable field (shared types' `T | null`): `none` is encoded as `null`, not left
 * out; `null` or an absent key decodes as `none`, which TS reads as `null`. A plain optional is
 * still left out.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

interface DeletableNote {
  readonly id: string;
  readonly deletedAt: Date | null;
  readonly editedBy?: string | null;
  readonly tags?: readonly string[];
}

const m = require('./packages/format-app/Sources/App/JsNullCodable.bloom') as {
  decodeNote: (text: string) => DeletableNote;
  encodeNote: (note: DeletableNote) => string;
  noteRoundTrip: (text: string) => string;
};

it('writes none as null and reads null or absent as none', () => {
  const absent = m.decodeNote('{"id":"n1"}');
  expect(absent.deletedAt).toBeNull();
  expect(absent.editedBy).toBeNull();
  expect(absent.tags).toBeUndefined();
  expect(JSON.parse(m.encodeNote(absent))).toEqual({ id: 'n1', deletedAt: null, editedBy: null });
  expect(JSON.parse(m.noteRoundTrip('{"id":"n2","deletedAt":null,"editedBy":null}'))).toEqual({
    id: 'n2',
    deletedAt: null,
    editedBy: null,
  });
  const full = '{"id":"n3","deletedAt":"2026-12-01T10:00:00.000Z","editedBy":"ana","tags":["a"]}';
  expect(JSON.parse(m.noteRoundTrip(full))).toEqual(JSON.parse(full));
  expect(m.decodeNote(full).deletedAt).toEqual(new Date('2026-12-01T10:00:00.000Z'));
});
