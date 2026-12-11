/** @jest-environment jsdom */
// Structured data on a page that requires Trusted Types: a script's text must be a TrustedScript, data blocks included, so the runtime
// writes JSON-LD through its own policy (`bloom-structured-data`), which passes only JSON. Here the page's `trustedTypes` is a stand-in
// that records the policy and marks what it made, and the script's text setter refuses anything it did not make, as Chrome does.

const made = new WeakSet<object>();
const policies: string[] = [];
class TrustedScript {
  constructor(readonly text: string) {
    made.add(this);
  }
  toString() {
    return this.text;
  }
}
(globalThis as { trustedTypes?: unknown }).trustedTypes = {
  createPolicy(name: string, rules: { createScript(text: string): string }) {
    policies.push(name);
    return { createScript: (text: string) => new TrustedScript(rules.createScript(text)) };
  },
};
const setter = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!.set!;
Object.defineProperty(HTMLScriptElement.prototype, 'textContent', {
  configurable: true,
  get() {
    return Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!.get!.call(this);
  },
  set(value: unknown) {
    if (!(typeof value === 'object' && value !== null && made.has(value))) {
      throw new TypeError("This document requires 'TrustedScript' assignment.");
    }
    setter.call(this, String(value));
  },
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('JSON-LD goes through the runtime’s policy, and what is not JSON is left out instead of breaking the page', async () => {
  const { $signal, m$documentStructuredData, mount, Text } = await import('../index');
  const host = document.createElement('div');
  document.body.appendChild(host);
  const [json, setJson] = $signal<string | undefined>('{"@type":"Person"}');
  const dispose = mount((() => m$documentStructuredData(Text('x'), json)) as never, host);
  const scripts = () => [...document.head.querySelectorAll('script[type="application/ld+json"]')];
  await settle();
  expect(policies).toEqual(['bloom-structured-data']);
  expect(scripts().map((s) => s.textContent)).toEqual(['{"@type":"Person"}']);
  setJson('alert(1)');
  await settle();
  expect(scripts()).toEqual([]);
  setJson('{"@type":"Thing"}');
  await settle();
  expect(scripts().map((s) => s.textContent)).toEqual(['{"@type":"Thing"}']);
  dispose();
});
