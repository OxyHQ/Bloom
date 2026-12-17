/**
 * @jest-environment node
 *
 * `FileBytes.share` (stdlib/Bloom/Documents.bloom) on the web: the file itself to the browser's share sheet where it shares files,
 * the person's closing it said as `dismissed`; where it does not, the file in a new tab (`opened`), else downloaded (`saved`).
 */
import { fileBytesShare } from '../../stdlib/Bloom/file-bytes';

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const realFetch = globalThis.fetch;
const realOpen = (globalThis as { open?: unknown }).open;
const realDocument = (globalThis as { document?: unknown }).document;

function withNavigator(nav: Partial<Navigator>): void {
  Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
}

beforeEach(() => {
  globalThis.fetch = (async () =>
    new Response(new Blob(['%PDF-1.7'], { type: 'application/pdf' }))) as typeof fetch;
});

afterEach(() => {
  if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
  globalThis.fetch = realFetch;
  (globalThis as { open?: unknown }).open = realOpen;
  (globalThis as { document?: unknown }).document = realDocument;
});

it('hands the file itself, named and typed, to a share sheet that shares files', async () => {
  const shared: ShareData[] = [];
  withNavigator({
    share: async (data?: ShareData) => void shared.push(data ?? {}),
    canShare: () => true,
  });
  expect(await fileBytesShare('blob:test/1', 'lease.pdf', 'application/pdf', 'Lease')).toBe(
    'shared',
  );
  const file = shared[0]?.files?.[0];
  expect(file?.name).toBe('lease.pdf');
  expect(file?.type).toBe('application/pdf');
  expect(shared[0]?.title).toBe('Lease');
  expect(await file?.text()).toBe('%PDF-1.7');
});

it('says when the person closes the sheet', async () => {
  withNavigator({
    share: async () => Promise.reject(Object.assign(new Error('closed'), { name: 'AbortError' })),
    canShare: () => true,
  });
  expect(await fileBytesShare('blob:test/1', 'lease.pdf', 'application/pdf', '')).toBe('dismissed');
});

it('opens the file in a new tab where the browser shares no files, cut off from this page', async () => {
  const opened: string[] = [];
  const tab = { opener: {} as unknown };
  withNavigator({ share: async () => undefined, canShare: () => false });
  (globalThis as { open?: unknown }).open = (url: string) => {
    opened.push(url);
    return tab;
  };
  expect(await fileBytesShare('blob:test/1', 'lease.pdf', 'application/pdf', '')).toBe('opened');
  expect(opened).toEqual(['blob:test/1']);
  expect(tab.opener).toBeNull();
});

it('downloads the file where no tab opens, and fails where there is nowhere to put it', async () => {
  withNavigator({});
  (globalThis as { open?: unknown }).open = () => null;
  const clicked: { href: string; download: string }[] = [];
  const link = {
    href: '',
    download: '',
    style: {} as Record<string, string>,
    click() {
      clicked.push({ href: this.href, download: this.download });
    },
    remove() {},
  };
  (globalThis as { document?: unknown }).document = {
    body: { appendChild: () => undefined },
    createElement: () => link,
  };
  expect(await fileBytesShare('blob:test/1', 'lease.pdf', 'application/pdf', '')).toBe('saved');
  expect(clicked).toEqual([{ href: 'blob:test/1', download: 'lease.pdf' }]);
  (globalThis as { document?: unknown }).document = undefined;
  expect(await fileBytesShare('blob:test/1', 'lease.pdf', 'application/pdf', '')).toBe('failed');
});
