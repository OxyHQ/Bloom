/**
 * `@jsClass` (ADR 0004 G3): a Bloom class is a real JS class to TS. `new` runs its `init`, its
 * public methods and computed properties are on the prototype, a static member is a static
 * method, and Bloom's own calls (`requestTwice`) work on the same object.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type Client = {
  readonly base: string;
  sent: number;
  request(path: string): string;
  readonly summary: string;
};

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/JsClasses.bloom') as {
  HttpClient: { new (base: string): Client; local(): Client };
  TokenLane: new () => { mint(): Promise<number> };
  requestTwice: (client: Client) => string[];
};

it('constructs with init and calls its methods on the prototype', () => {
  const client = new m.HttpClient('https://api.oxy.so');
  expect(client).toBeInstanceOf(m.HttpClient);
  expect(client.base).toBe('https://api.oxy.so');
  expect(client.request('/users/1')).toBe('https://api.oxy.so/users/1');
  expect(client.sent).toBe(1);
  expect(client.summary).toBe('https://api.oxy.so sent 1');
  expect(m.requestTwice(client)).toEqual(['https://api.oxy.so/a', 'https://api.oxy.so/b']);
  expect(client.sent).toBe(3);
  expect(m.HttpClient.local().base).toBe('http://localhost');
  expect(m.HttpClient.local()).toBeInstanceOf(m.HttpClient);
});

it('makes an actor a class whose methods are its isolated calls', async () => {
  const lane = new m.TokenLane();
  expect(await Promise.all([lane.mint(), lane.mint()])).toEqual([1, 2]);
});
