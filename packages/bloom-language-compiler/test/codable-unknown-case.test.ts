/**
 * `@unknownCase(other)` on a String-raw Codable enum (shared types' wire enums): a raw value the
 * enum does not list decodes to `.other`, logged once per value (`.debug`, category "codable"),
 * so a new server value does not fail the whole object. Encoding `.other` throws an
 * `EncodingError`. TS's type is the union of the known raw values (core31's ruling), and
 * `allCases` leaves `.other` out.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type PostKind = 'post' | 'reply' | 'quote_post';

interface WirePost {
  readonly id: string;
  readonly kind: PostKind;
  readonly kinds: readonly PostKind[];
}

const m = require('./packages/format-app/Sources/App/UnknownCases.bloom') as {
  decodeWirePost: (text: string) => WirePost;
  encodeWirePost: (post: WirePost) => string;
  kindOf: (post: WirePost) => string;
  isUnknownKind: (post: WirePost) => boolean;
  pickerKinds: () => readonly string[];
  kindLabel: (post: WirePost) => string;
  unknownPost: (id: string) => WirePost;
};

// The standard library's runtime, the instance the program's std modules log through.
const runtime = require('./packages/format-app/.bloom/std/Bloom/runtime') as {
  setLogSink: (
    sink:
      | ((level: string, subsystem: string, category: string, message: string) => void)
      | undefined,
  ) => void;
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

const globals = globalThis as { __DEV__?: boolean };

afterEach(() => {
  runtime.setLogSink(undefined);
  delete globals.__DEV__;
});

it('decodes a listed raw value as its case, and an unlisted one as the unknown case', () => {
  const lines: string[] = [];
  globals.__DEV__ = true;
  runtime.setLogSink((level, subsystem, category, message) =>
    lines.push(`${level} ${subsystem}:${category} ${message}`),
  );
  const known = m.decodeWirePost('{"id":"p1","kind":"quote_post","kinds":["post","reply"]}');
  expect(known).toEqual({ id: 'p1', kind: 'quote_post', kinds: ['post', 'reply'] });
  expect(m.isUnknownKind(known)).toBe(false);
  const unknown = m.decodeWirePost('{"id":"p2","kind":"story","kinds":["story","post","poll"]}');
  expect(unknown).toEqual({ id: 'p2', kind: 'other', kinds: ['other', 'post', 'other'] });
  expect(m.isUnknownKind(unknown)).toBe(true);
  expect(m.kindOf(unknown)).toBe('other');
  // Once per value: "story" twice, "poll" once.
  expect(lines).toEqual([
    'debug bloom:codable WirePost.kind: "story" is no case of PostKind, decoded as its unknown case',
    'debug bloom:codable WirePost.kinds: "poll" is no case of PostKind, decoded as its unknown case',
  ]);
});

it('still rejects what is no string', () => {
  expect(thrown(() => m.decodeWirePost('{"id":"p3","kind":3,"kinds":[]}'))).toBe(
    'WirePost.kind: expected one of "post", "reply", "quote", "other", found a number',
  );
});

it('throws an EncodingError for the unknown case, and encodes the others', () => {
  expect(JSON.parse(m.encodeWirePost({ id: 'p4', kind: 'quote_post', kinds: ['reply'] }))).toEqual({
    id: 'p4',
    kind: 'quote_post',
    kinds: ['reply'],
  });
  expect(
    thrown(() => m.encodeWirePost({ id: 'p5', kind: 'other' as string as PostKind, kinds: [] })),
  ).toBe('PostKind: `.other` is the unknown case, with no value of its own to encode');
});

it('lists the known kinds only, and matches and builds the unknown one', () => {
  expect(m.pickerKinds()).toEqual(['post', 'reply', 'quote_post']);
  const unknown = m.unknownPost('p6');
  expect(unknown).toEqual({ id: 'p6', kind: 'other', kinds: ['post', 'other'] });
  expect(m.kindLabel(unknown)).toBe('Something new');
  expect(m.kindLabel(m.decodeWirePost('{"id":"p7","kind":"reply","kinds":[]}'))).toBe('Reply');
});
