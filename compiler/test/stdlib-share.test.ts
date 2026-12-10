/**
 * @jest-environment node
 *
 * `share(url:title:text:)` (stdlib/Bloom/Browser.bloom) on the web: the browser's share sheet where it has one and takes the link, the
 * person's closing it said as `dismissed`, and where there is none (or it fails) the text and the link copied, said as `copied`.
 */
import { shareOut } from '../../stdlib/Bloom/browser-window';

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function withNavigator(nav: Partial<Navigator>): void {
  Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
}

afterEach(() => {
  if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
});

it('hands the link, its title and its text to the share sheet', async () => {
  const shared: ShareData[] = [];
  withNavigator({
    share: async (data?: ShareData) => void shared.push(data ?? {}),
    canShare: () => true,
  });
  expect(await shareOut('https://mention.org/p/1', 'Ada on Mention', 'Ada: hello')).toBe('shared');
  expect(shared).toEqual([
    { url: 'https://mention.org/p/1', title: 'Ada on Mention', text: 'Ada: hello' },
  ]);
});

it('says when the person closes the sheet, and copies when the sheet fails', async () => {
  const copied: string[] = [];
  const clipboard = { writeText: async (text: string) => void copied.push(text) } as Clipboard;
  withNavigator({
    share: async () => Promise.reject(Object.assign(new Error('closed'), { name: 'AbortError' })),
    clipboard,
  });
  expect(await shareOut('https://a.b/c', '', '')).toBe('dismissed');
  expect(copied).toEqual([]);
  withNavigator({
    share: async () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })),
    clipboard,
  });
  expect(await shareOut('https://a.b/c', 'T', 'Look')).toBe('copied');
  expect(copied).toEqual(['Look\n\nhttps://a.b/c']);
});

it('copies the link where the browser has no share sheet, and fails where it has no clipboard either', async () => {
  const copied: string[] = [];
  withNavigator({
    clipboard: { writeText: async (text: string) => void copied.push(text) } as Clipboard,
  });
  expect(await shareOut('https://a.b/c', '', '')).toBe('copied');
  expect(copied).toEqual(['https://a.b/c']);
  withNavigator({});
  expect(await shareOut('https://a.b/c', '', '')).toBe('failed');
});
