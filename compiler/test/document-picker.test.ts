/**
 * @jest-environment node
 *
 * `DocumentPicker` (stdlib/Bloom/Documents.bloom): an installed picker is called with the MIME
 * types and gives `PickedDocument`s; the web's hidden `<input type="file">` takes the types as
 * its `accept`, gives each file through a `blob:` URL, and picks none when the dialog closes.
 */
import {
  acceptOf,
  documentsRelease as webRelease,
  documentsPick as webPick,
} from '../../stdlib/Bloom/document-picker.web';

// Required, not imported: see bloom.cost.test.tsx.
const d = require('./packages/format-app/Sources/App/DocumentPicks.bloom') as {
  useAppPicker: (picker: unknown) => void;
  pickedNames: (multiple: boolean) => Promise<string[]>;
  mimeOf: (text: string) => string;
};

it("calls the app's installed picker with the MIME types", async () => {
  const calls: unknown[] = [];
  d.useAppPicker(async (types: readonly string[], multiple: boolean) => {
    calls.push([types, multiple]);
    return [
      { uri: 'content://docs/1', name: 'card.pdf', size: 1200, mimeType: 'application/pdf' },
      { uri: 'file:///tmp/a.png', name: 'a.png' },
      { uri: 'not a url', name: 'skipped' },
    ];
  });
  await expect(d.pickedNames(true)).resolves.toEqual([
    'card.pdf 1200 application/pdf content',
    'a.png -1 ? file',
  ]);
  expect(calls).toEqual([[['application/pdf', 'image/*'], true]]);
});

it('reads a MIME type as a UTType', () => {
  expect(d.mimeOf('Application/EPUB+zip')).toBe('application/epub+zip');
  expect(d.mimeOf('pdf')).toBe('none');
});

describe('the web picker', () => {
  type Listener = () => void;
  function fakeDocument(files: File[] | 'cancel') {
    const listeners: Record<string, Listener> = {};
    const input = {
      type: '',
      accept: '',
      multiple: false,
      style: { display: '' },
      files: files === 'cancel' ? null : files,
      addEventListener: (event: string, listener: Listener) => {
        listeners[event] = listener;
      },
      remove: jest.fn(),
      click: () => listeners[files === 'cancel' ? 'cancel' : 'change']?.(),
    };
    const doc = { body: { appendChild: jest.fn() }, createElement: () => input };
    (globalThis as { document?: unknown }).document = doc;
    return input;
  }
  afterEach(() => {
    delete (globalThis as { document?: unknown }).document;
  });

  it('accepts the types, or anything for */*', () => {
    expect(acceptOf(['application/pdf', 'image/*'])).toBe('application/pdf,image/*');
    expect(acceptOf(['*/*'])).toBe('');
  });

  it('gives each picked file through a blob: URL', async () => {
    const input = fakeDocument([new File(['hello'], 'a.txt', { type: 'text/plain' })]);
    const picked = await webPick(['text/plain'], false);
    expect(input.accept).toBe('text/plain');
    expect(input.type).toBe('file');
    expect(picked[0]).toMatch(/^blob:/);
    expect(picked.slice(1)).toEqual(['a.txt', '5', 'text/plain']);
    expect(input.remove).toHaveBeenCalled();
  });

  it("releases a picked file's blob: URL, and nothing else", async () => {
    fakeDocument([new File(['x'], 'b.txt', { type: 'text/plain' })]);
    const [url] = await webPick(['*/*'], false);
    const revoke = jest.spyOn(URL, 'revokeObjectURL');
    webRelease(url as string);
    webRelease('https://mention.org/a.pdf');
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith(url);
    revoke.mockRestore();
  });

  it('picks none when the dialog closes', async () => {
    fakeDocument('cancel');
    await expect(webPick(['*/*'], true)).resolves.toEqual([]);
  });
});
