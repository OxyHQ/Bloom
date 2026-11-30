/**
 * The standard library's `Pasteboard` (UIKit's `UIPasteboard.general`): text set is text read.
 * With no expo-clipboard installed (a test, a server), the pasteboard is in memory.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/Pasteboards.bloom') as {
  copyThenPaste: (text: string) => Promise<string | undefined>;
  holdsText: () => Promise<boolean>;
};

it('reads back what it copied', async () => {
  expect(await m.copyThenPaste('https://mention.org/@ada')).toBe('https://mention.org/@ada');
  expect(await m.holdsText()).toBe(true);
});
