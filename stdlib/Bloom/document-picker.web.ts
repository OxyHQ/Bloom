// `Documents.bloom`'s picker on the web (`document-picker.ts` elsewhere): a hidden
// `<input type="file">`, clicked from the person's gesture. Each file is read through a `blob:`
// URL; closing the dialog picks none. An app's installed picker (`DocumentPicker.install`) wins.

type Installed = { uri: string; name: string; size?: number | null; mimeType?: string | null };

type Picker = (types: readonly string[], multiple: boolean) => Promise<readonly Installed[]>;

let installed: Picker | undefined;

export function documentsInstall(picker: unknown): void {
  installed = picker as Picker;
}

function flatten(documents: readonly Installed[]): string[] {
  const out: string[] = [];
  for (const d of documents) {
    out.push(d.uri, d.name, d.size == null ? '' : String(d.size), d.mimeType ?? '');
  }
  return out;
}

/** The input's `accept`: the MIME types, none for "any document" (`*\/*`). */
export function acceptOf(types: readonly string[]): string {
  return types.includes('*/*') ? '' : types.join(',');
}

export async function documentsPick(
  types: readonly string[],
  multiple: boolean,
): Promise<string[]> {
  if (installed) return flatten(await installed(types, multiple));
  const doc = (globalThis as { document?: Document }).document;
  if (!doc?.body) throw new Error('Bloom: no document picker here (no DOM)');
  return new Promise<string[]>((resolve) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = acceptOf(types);
    input.multiple = multiple;
    input.style.display = 'none';
    const done = (files: readonly File[]) => {
      input.remove();
      resolve(
        flatten(
          files.map((file) => ({
            uri: URL.createObjectURL(file),
            name: file.name,
            size: file.size,
            mimeType: file.type || null,
          })),
        ),
      );
    };
    input.addEventListener('change', () => done(Array.from(input.files ?? [])), { once: true });
    // Closing the dialog: browsers that tell it (`cancel`) pick none.
    input.addEventListener('cancel', () => done([]), { once: true });
    doc.body.appendChild(input);
    input.click();
  });
}

/** `PickedDocument.release()`: the page lets go of a picked file's `blob:` URL. */
export function documentsRelease(url: string): void {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url);
}

/** A blob as a `data:` URL: the file's own bytes, base64, under the blob's MIME type (or `mimeType`). */
function readAsDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Bloom: the file could not be read'));
    reader.readAsDataURL(blob);
  });
}

/**
 * `FileData.dataURL(of:)`: the file at `url` (a `blob:` URL the picker or the camera gave) as a `data:` URL. With `maxSide` > 0 an
 * image whose longer side is more is drawn into a canvas at that side (upright, as the browser decodes it with the EXIF orientation)
 * and written as a JPEG at `quality` (a percentage), on white; anything else is the file's own bytes.
 */
export async function documentDataURL(
  url: string,
  mimeType: string,
  maxSide: number,
  quality: number,
): Promise<string> {
  const blob = await (await fetch(url)).blob();
  const type = mimeType || blob.type || 'application/octet-stream';
  const bitmapOf = (globalThis as { createImageBitmap?: typeof createImageBitmap })
    .createImageBitmap;
  if (maxSide > 0 && type.startsWith('image/') && bitmapOf) {
    const bitmap = await bitmapOf(blob, { imageOrientation: 'from-image' });
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest > maxSide) {
      const scale = maxSide / longest;
      const canvas = (globalThis as { document: Document }).document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close?.();
        return canvas.toDataURL('image/jpeg', Math.min(100, Math.max(1, quality)) / 100);
      }
    }
    bitmap.close?.();
  }
  const read = await readAsDataURL(blob);
  // `FileReader` writes the blob's own type; a given one replaces it.
  return mimeType ? read.replace(/^data:[^;,]*/, `data:${mimeType}`) : read;
}

/**
 * `saveFile(data:name:type:)`: the text as a file the browser downloads under `name` (an `<a download>` over a `blob:` URL, clicked from the
 * person's gesture), always true once handed to it: a browser says nothing of where the person put it.
 */
export async function documentSave(text: string, name: string, mimeType: string): Promise<boolean> {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc?.body) throw new Error('Bloom: nowhere to save a file here (no DOM)');
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = doc.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  doc.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking at once can cancel the download the click has only just queued.
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return true;
}

/**
 * `printDocument(html:title:)` on the web: the document in a hidden frame, sandboxed so nothing in it runs (`allow-same-origin` lets this
 * page call the frame's `print()`, and no `allow-scripts`), printed once it has loaded; the frame goes after the dialog, which is modal in
 * every browser. A blank window opened for it shares the app's origin, so markup written there (an `onerror` in a mail) would run as the app.
 */
export async function documentPrint(html: string, title: string): Promise<void> {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc?.body) throw new Error('Bloom: nowhere to print here (no DOM)');
  const frame = doc.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('tabindex', '-1');
  frame.title = title;
  // Out of the page's layout and out of sight: a frame of no size, fixed so it moves nothing.
  frame.style.cssText =
    'position:fixed;width:0;height:0;border:0;right:0;bottom:0;visibility:hidden';
  await new Promise<void>((resolve) => {
    frame.onload = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      setTimeout(() => frame.remove(), 1000);
      resolve();
    };
    frame.srcdoc = html;
    doc.body.appendChild(frame);
  });
}
