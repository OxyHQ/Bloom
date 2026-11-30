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
