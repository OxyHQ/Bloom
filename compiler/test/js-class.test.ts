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
  JsTicket: {
    new (owner: string): { readonly id: number; readonly owner: string };
    made(): number;
  };
  makeTicket: (owner: string) => { readonly id: number; readonly owner: string };
  JsCounter: new (start: number) => { readonly count: number; bump(): number };
  makeCounter: (start: number) => { readonly count: number; bump(): number };
  Mailer: new () => { send(path: string): string };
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

it('runs field defaults once per object, made by new or by Bloom', () => {
  const before = m.JsTicket.made();
  const first = new m.JsTicket('ada');
  const second = m.makeTicket('lin');
  const third = new m.JsTicket('kay');
  expect([first.id, second.id, third.id]).toEqual([before + 1, before + 2, before + 3]);
  expect(m.JsTicket.made()).toBe(before + 3);
  expect(first.owner).toBe('ada');
  expect(second).toBeInstanceOf(m.JsTicket);
});

it('makes an @Observable one, by new or by Bloom', () => {
  const counter = new m.JsCounter(1);
  expect(counter).toBeInstanceOf(m.JsCounter);
  expect(counter.bump()).toBe(2);
  expect(counter.count).toBe(2);
  const made = m.makeCounter(5);
  expect(made).toBeInstanceOf(m.JsCounter);
  expect(made.bump()).toBe(6);
});

it('calls the public form of a name that also has a private one', () => {
  expect(new m.Mailer().send('/inbox')).toBe('sent 12');
});
