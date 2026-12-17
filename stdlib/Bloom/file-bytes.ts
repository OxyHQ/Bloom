// `FileBytes` and `FileWriter` (Documents.bloom) on the web: a file's bytes a slice at a time (`Blob.slice`, never the whole file
// copied into script), a resource fetched into a `blob:` URL the app owns, a file saved through `<a download>`, and a file written a
// slice at a time into a Blob. Bytes cross as standard base64 (with padding). No React.

/** Bytes as standard base64, with padding. */
export function base64Of(bytes: Uint8Array): string {
  let text = '';
  // `String.fromCharCode` takes its arguments on the stack: a chunk at a time.
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

/** The slices held in script before they join a Blob, which the browser may keep on disk. */
const PENDING_BYTES = 8 * 1024 * 1024;

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** Standard base64 (with padding) as bytes; throws on anything else. */
export function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  if (!BASE64.test(base64)) throw new Error('Bloom: the bytes are not base64');
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

function aborted(): Error {
  return Object.assign(new Error('aborted'), { name: 'AbortError' });
}

/** The file at `url` as a Blob: a `blob:` or `data:` URL's (or any the page can fetch). */
async function blobAt(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok && response.status !== 0) {
    throw new Error(`Bloom: the file could not be read (${response.status})`);
  }
  return response.blob();
}

/** `FileBytes.read`: at most `length` bytes from `offset`, as base64; fewer at the end, "" past it. */
export async function fileBytesRead(url: string, offset: number, length: number): Promise<string> {
  const blob = await blobAt(url);
  if (offset >= blob.size || length <= 0) return '';
  const slice = blob.slice(offset, Math.min(blob.size, offset + length));
  return base64Of(new Uint8Array(await slice.arrayBuffer()));
}

/** `FileBytes.size(of:)`: the file's size in bytes. */
export async function fileBytesSize(url: string): Promise<number> {
  return (await blobAt(url)).size;
}

let made = 0;

/** A file name the platform is never asked for twice. */
function nextId(): string {
  made += 1;
  return `file-${Date.now().toString(36)}-${made.toString(36)}`;
}

/** The four strings of a document: its URL, name, size and MIME type. */
function documentOf(blob: Blob, name: string, mimeType: string): string[] {
  return [URL.createObjectURL(blob), name, String(blob.size), mimeType];
}

/**
 * `FileBytes.fetch`: a GET of `url` with `headers` (flat: name, value, …), its body read as it arrives into a Blob the app owns (a
 * `blob:` URL), `onProgress` hearing the bytes received; a status outside 200–299 (`blob:` and `data:` answer 200), a failed read or an
 * aborted `signal` throws. The type is `mimeType`, else the answer's.
 */
export async function fileBytesFetch(
  url: string,
  headers: readonly string[],
  name: string,
  mimeType: string,
  signal: AbortSignal | undefined,
  onProgress: (received: number) => void,
): Promise<string[]> {
  const sent: Record<string, string> = {};
  for (let i = 0; i + 1 < headers.length; i += 2)
    sent[headers[i] as string] = headers[i + 1] as string;
  if (signal?.aborted) throw aborted();
  const response = await fetch(url, { headers: sent, signal });
  if (response.status < 200 || response.status > 299) {
    throw new Error(`Bloom: the file could not be fetched (${response.status})`);
  }
  const type = mimeType || response.headers.get('content-type')?.split(';')[0]?.trim() || '';
  onProgress(0);
  const reader = response.body?.getReader();
  let blob: Blob;
  if (reader) {
    // What has arrived joins a Blob every few megabytes (which the browser may keep on disk), never one array of the whole body.
    let held = new Blob([], { type });
    let parts: BlobPart[] = [];
    let partBytes = 0;
    let received = 0;
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => undefined);
        throw aborted();
      }
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      partBytes += value.length;
      received += value.length;
      if (partBytes >= PENDING_BYTES) {
        held = new Blob([held, ...parts], { type });
        parts = [];
        partBytes = 0;
      }
      onProgress(received);
    }
    blob = new Blob([held, ...parts], { type });
  } else {
    const whole = await response.blob();
    blob = type && whole.type !== type ? new Blob([whole], { type }) : whole;
    onProgress(blob.size);
  }
  if (signal?.aborted) throw aborted();
  return documentOf(blob, name, type);
}

/**
 * `FileBytes.save`: the file at `url` handed to the browser's download under `name` (an `<a download>` over the URL, clicked from the
 * person's gesture), always true once handed: a browser says nothing of where the person put it. `mimeType` is the file's own already.
 */
export async function fileBytesSave(
  url: string,
  name: string,
  _mimeType: string,
): Promise<boolean> {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc?.body) throw new Error('Bloom: nowhere to save a file here (no DOM)');
  const link = doc.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  doc.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

/**
 * `FileBytes.share`: the browser's share sheet with the file itself (`navigator.share({ files })`) where it shares files, else the
 * file in a new tab (`opened`), else downloaded (`saved`). `dismissed` when the person closes the sheet; a sheet that fails otherwise
 * (no press around the call) falls back as a browser without one does.
 */
export async function fileBytesShare(
  url: string,
  name: string,
  mimeType: string,
  title: string,
): Promise<string> {
  const nav = (globalThis as { navigator?: Navigator }).navigator;
  if (
    typeof nav?.share === 'function' &&
    typeof nav.canShare === 'function' &&
    typeof File === 'function'
  ) {
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], name, { type: mimeType || blob.type });
      const data: ShareData = { files: [file], ...(title ? { title } : {}) };
      if (nav.canShare(data)) {
        await nav.share(data);
        return 'shared';
      }
    } catch (error) {
      if ((error as { name?: string } | undefined)?.name === 'AbortError') return 'dismissed';
    }
  }
  const open = (globalThis as { open?: (url: string, target: string) => Window | null }).open;
  const tab = typeof open === 'function' ? open(url, '_blank') : null;
  if (tab) {
    // The tab shows the file and never reaches back into this page.
    tab.opener = null;
    return 'opened';
  }
  try {
    await fileBytesSave(url, name, mimeType);
    return 'saved';
  } catch {
    return 'failed';
  }
}

/** A file being written: what is written so far is a Blob, the latest slices waiting beside it. */
interface Writing {
  name: string;
  mimeType: string;
  written: Blob;
  pending: Uint8Array<ArrayBuffer>[];
  pendingBytes: number;
}

const writers = new Map<string, Writing>();

function writerOf(id: string): Writing {
  const writing = writers.get(id);
  if (!writing) throw new Error('Bloom: the file writer is finished or discarded');
  return writing;
}

/** `FileWriter.create`: a new, empty file; its id. */
export async function fileWriterCreate(name: string, mimeType: string): Promise<string> {
  const id = nextId();
  writers.set(id, {
    name,
    mimeType,
    written: new Blob([], { type: mimeType }),
    pending: [],
    pendingBytes: 0,
  });
  return id;
}

/** `FileWriter.append`: base64 bytes after what is written; throws when they are not base64. */
export async function fileWriterAppend(id: string, base64: string): Promise<void> {
  const writing = writerOf(id);
  const bytes = bytesOf(base64);
  writing.pending.push(bytes);
  writing.pendingBytes += bytes.length;
  if (writing.pendingBytes >= PENDING_BYTES) {
    writing.written = new Blob([writing.written, ...writing.pending], { type: writing.mimeType });
    writing.pending = [];
    writing.pendingBytes = 0;
  }
}

/** `FileWriter.finish`: the written file as a document (`blob:` URL, name, size, MIME type); the writer is gone after. */
export async function fileWriterFinish(id: string): Promise<string[]> {
  const writing = writerOf(id);
  writers.delete(id);
  const blob = new Blob([writing.written, ...writing.pending], { type: writing.mimeType });
  return documentOf(blob, writing.name, writing.mimeType);
}

/** `FileWriter.discard`: what was written is dropped. */
export async function fileWriterDiscard(id: string): Promise<void> {
  writers.delete(id);
}
