/**
 * The standard library's `Pasteboard` (UIKit's `UIPasteboard.general`): text set is text read.
 * With no native module and no installed clipboard (a test, a server), the pasteboard is in
 * memory; once the app installs its own (`Pasteboard.install`, during a port), it is that one.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/Pasteboards.bloom') as {
  copyThenPaste: (text: string) => Promise<string | undefined>;
  holdsText: () => Promise<boolean>;
  useAppClipboard: (clipboard: unknown) => void;
};

it('reads back what it copied, in memory', async () => {
  expect(await m.copyThenPaste('https://mention.org/@ada')).toBe('https://mention.org/@ada');
  expect(await m.holdsText()).toBe(true);
});

it("uses the app's installed clipboard", async () => {
  let held = '';
  m.useAppClipboard({
    setStringAsync: async (text: string) => {
      held = `app:${text}`;
      return true;
    },
    getStringAsync: async () => held,
    hasStringAsync: async () => held !== '',
  });
  expect(await m.copyThenPaste('x')).toBe('app:x');
  expect(held).toBe('app:x');
});

describe('the web pasteboard', () => {
  const web = require('../../stdlib/Bloom/system-clipboard.web') as {
    pasteboardGet(): Promise<string | undefined>;
    pasteboardHasString(): Promise<boolean>;
    pasteboardInstall(clipboard: unknown): void;
  };
  const nav = globalThis as { navigator?: unknown };
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  afterEach(() => {
    if (saved) Object.defineProperty(globalThis, 'navigator', saved);
    else delete nav.navigator;
  });

  it('reads a clipboard holding no text (an image) as none, so a paste never empties a draft', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { clipboard: { readText: async () => '', writeText: async () => {} } },
      configurable: true,
    });
    await expect(web.pasteboardGet()).resolves.toBeUndefined();
  });

  it('asks an installed clipboard whether it holds text without reading it', async () => {
    const getStringAsync = jest.fn(async () => 'secret');
    web.pasteboardInstall({
      setStringAsync: async () => true,
      getStringAsync,
      hasStringAsync: async () => true,
    });
    await expect(web.pasteboardHasString()).resolves.toBe(true);
    expect(getStringAsync).not.toHaveBeenCalled();
  });
});
