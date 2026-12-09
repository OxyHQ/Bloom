/**
 * `Validatable` (ADR 0007): constraints declared on a struct's fields, derived at compile time as
 * plain Bloom. `T.validate(value)` checks any value; `T.decode` of a `Decodable` type reads every
 * field and throws one `ValidationError` holding every issue, each with its path.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

interface Signup {
  readonly name: string;
  readonly handle: string;
}

const m = require('./packages/format-app/Sources/App/Validation.bloom') as {
  decodeSignup: (text: string) => Signup;
  signupIssues: (text: string) => readonly string[];
  signupError: (text: string) => string;
  validateSignup: (signup: Signup) => readonly string[];
  validateDraft: (draft: unknown) => readonly string[];
  draft: (title: string, stars: number, tag: string | undefined) => unknown;
  signup: (name: string, password: string, confirm: string) => Signup;
  messagesAt: (text: string, path: string) => readonly string[];
};

const runtime = require('./packages/format-app/.bloom/std/Bloom/runtime') as {
  registerCatalog: (locale: string, catalog: unknown) => void;
  setPreferredLocale: (locale: string) => void;
  localize: (
    key: string,
    args: Record<string, string>,
    count: number | undefined,
    locale?: string,
    defaultValue?: string,
  ) => string;
};

const GOOD = {
  name: 'Ana',
  handle: 'ana_1',
  email: 'ana@example.com',
  age: 30,
  pw: 'long-enough',
  confirm: 'long-enough',
  interests: ['bloom'],
  tags: [{ label: 'a' }],
  labels: { first: { label: 'b' } },
};

const decode = (value: unknown) => m.decodeSignup(JSON.stringify(value));
const issues = (value: unknown) => m.signupIssues(JSON.stringify(value));

it('decodes a value that holds, with its defaults and optional fields', () => {
  const signup = decode(GOOD) as Signup & { likes: number; address?: unknown; weight?: number };
  expect(signup.name).toBe('Ana');
  expect(signup.handle).toBe('ana_1');
  expect(signup.likes).toBe(0);
  expect(signup.address).toBeUndefined();
  expect(issues(GOOD)).toEqual([]);
});

it('reports every problem at once, each with its path and code', () => {
  expect(
    issues({
      ...GOOD,
      name: 'A',
      email: 'nope',
      age: 17,
      weight: 0.1,
      pw: 'short',
      confirm: 'other',
      interests: [],
      site: 'not a url',
      handle: 'Bad Handle',
    }),
  ).toEqual([
    'name|min_length|Length must be at least 2',
    'handle|pattern|Lowercase letters, digits and _',
    'email|email|Invalid email address',
    'age|min|Must be at least 18',
    'weight|min|Too light',
    'pw|weak|Too weak',
    'interests|min_count|Count must be at least 1',
    'site|url|Invalid URL',
    'confirm|refine|Passwords differ',
  ]);
});

it('keeps reading past a field of the wrong type, and says required for what is missing', () => {
  const { name, age, ...rest } = GOOD;
  expect(issues({ ...rest, age: 'old', handle: 3, interests: 'x' })).toEqual([
    'name|required|Required',
    'handle|invalid_type|Expected a string, found a number',
    'age|invalid_type|Expected an integer, found a string',
    'interests|invalid_type|Expected an array, found a string',
  ]);
  expect(name).toBe('Ana');
  expect(age).toBe(30);
});

it('names the element a problem is in, through lists, dictionaries and nested types', () => {
  expect(
    issues({
      ...GOOD,
      address: { street: '', zip: '1234' },
      tags: [{ label: 'ok' }, { label: '' }, { label: 'far too long' }, { label: 4 }],
      labels: { b: { label: 'x'.repeat(9) } },
      interests: ['a', 2, 'c'],
    }),
  ).toEqual([
    'interests[1]|invalid_type|Expected a string, found a number',
    'address.street|min_length|Length must be at least 1',
    'address.zip|pattern|Invalid format',
    'tags[1].label|min_length|Length must be at least 1',
    'tags[2].label|max_length|Length must be at most 8',
    'tags[3].label|invalid_type|Expected a string, found a number',
    'labels.b.label|max_length|Length must be at most 8',
  ]);
});

it('reports a value that is no object at the root', () => {
  expect(m.signupIssues('[]')).toEqual(['|invalid_type|Expected an object, found an array']);
  expect(m.signupIssues('null')).toEqual(['|invalid_type|Expected an object, found null']);
});

it('throws one error whose message names them all, and finds the messages at a path', () => {
  const text = JSON.stringify({ ...GOOD, name: 'A', age: 1 });
  expect(m.signupError(text)).toBe(
    '2 issues: name: Length must be at least 2; age: Must be at least 18',
  );
  expect(m.messagesAt(text, 'age')).toEqual(['Must be at least 18']);
  expect(m.messagesAt(text, 'name')).toEqual(['Length must be at least 2']);
  expect(m.messagesAt(text, 'email')).toEqual([]);
});

it('validates a value built in code, with the same paths (a coding key names the field)', () => {
  const ok = m.signup('Ana', 'long-enough', 'long-enough');
  expect(m.validateSignup(ok)).toEqual([]);
  const bad = m.signup('A', 'short', 'long');
  expect(m.validateSignup(bad)).toEqual([
    'name|min_length|Length must be at least 2',
    'pw|weak|Too weak',
    'confirm|refine|Passwords differ',
  ]);
});

it('validates a form model that is never decoded', () => {
  expect(m.validateDraft(m.draft('Hello', 3, 'a'))).toEqual([]);
  expect(m.validateDraft(m.draft('Hi', 11, 'way too long'))).toEqual([
    'title|min_length|Title is too short',
    'stars|max|Must be at most 10',
    'tag.label|max_length|Length must be at most 8',
  ]);
  expect(m.validateDraft(m.draft('Hello', 3, undefined))).toEqual([]);
});

it('writes the messages from the catalog when it has the key, with its placeholders filled', () => {
  runtime.registerCatalog('es', {
    'validation.min_length': 'La longitud mínima es {min}',
    'validation.email': 'Correo no válido',
  });
  runtime.setPreferredLocale('es');
  try {
    expect(issues({ ...GOOD, name: 'A', email: 'x', age: 2 })).toEqual([
      'name|min_length|La longitud mínima es 2',
      'email|email|Correo no válido',
      'age|min|Must be at least 18',
    ]);
  } finally {
    runtime.setPreferredLocale('en');
  }
});

it("a package's key under its name reads the package's own entry, else the key alone", () => {
  runtime.registerCatalog('xx', {
    'notifications.title': 'Activity',
    'Account::notifications.title': 'Notifications',
    'account.next': 'Next',
  });
  expect(runtime.localize('Account::notifications.title', {}, undefined, 'xx')).toBe(
    'Notifications',
  );
  expect(runtime.localize('notifications.title', {}, undefined, 'xx')).toBe('Activity');
  expect(runtime.localize('Account::account.next', {}, undefined, 'xx')).toBe('Next');
  expect(runtime.localize('Account::gone', {}, undefined, 'xx')).toBe('gone');
  expect(runtime.localize('Account::gone', {}, undefined, 'xx', 'Fallback')).toBe('Fallback');
});
