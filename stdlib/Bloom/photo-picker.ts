// `PhotoPicker` (Media.bloom) on the web: a hidden `<input type="file" accept="image/*,video/*">` (or only one of them, by the filter) (with `capture` for the camera) clicked from the person's
// gesture, each file read through a `blob:` URL (`PickedDocument.release()` lets it go); closing the dialog picks none.
// Four strings per file, in order: URL, name, size, MIME type (as `documentsPick`'s).

/** `PhotoPicker.pick(limit:filter:)`: up to `limit` files (0: as many as the person picks), pictures, videos or both. */
export function mediaPick(limit: number, images: boolean, videos: boolean): Promise<string[]> {
  const accept = [images ? 'image/*' : '', videos ? 'video/*' : ''].filter(Boolean).join(',');
  return pickFiles(accept || 'image/*,video/*', limit);
}

/**
 * `PhotoPicker.pick(source: .camera)` (`.videoCamera`): the same input asking for the camera (`capture="environment"`, the camera
 * facing away), a photo or a video: a phone's browser opens its camera, a desktop's the file dialog.
 */
export function mediaCapture(video: boolean): Promise<string[]> {
  return pickFiles(video ? 'video/*' : 'image/*', 1, 'environment');
}

/**
 * `PhotoLibrary.save` on the web: the file downloaded as `name` (a link to it clicked); a browser keeps no photo library. A browser
 * downloads only its own origin's files by a link (`download` is ignored on another origin's), so another origin's address is fetched
 * first and downloaded from the page's own copy (a `blob:` URL); false when it cannot be read.
 */
export async function mediaSave(url: string, name: string, mimeType: string): Promise<boolean> {
  if (!/^https?:/i.test(url) || sameOrigin(url)) return download(url, name);
  try {
    const answer = await fetch(url);
    if (!answer.ok) return false;
    return downloadBlob(await answer.blob(), name, mimeType);
  } catch {
    return false;
  }
}

/** `PhotoLibrary.save(bytes:name:mimeType:)` on the web: the bytes downloaded as `name`. */
export function mediaSaveBytes(
  bytes: readonly number[],
  name: string,
  mimeType: string,
): Promise<boolean> {
  return Promise.resolve(
    downloadBlob(new Blob([Uint8Array.from(bytes)], { type: mimeType }), name, mimeType),
  );
}

function sameOrigin(url: string): boolean {
  const here = (globalThis as { location?: Location }).location;
  try {
    return !!here && new URL(url, here.href).origin === here.origin;
  } catch {
    return false;
  }
}

function downloadBlob(blob: Blob, name: string, mimeType: string): boolean {
  const typed = blob.type || !mimeType ? blob : new Blob([blob], { type: mimeType });
  const url = URL.createObjectURL(typed);
  const done = download(url, name);
  // The click has handed the file to the browser; the page's copy is let go after it.
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return done;
}

function download(url: string, name: string): boolean {
  const document = (globalThis as { document?: Document }).document;
  if (!document?.body) return false;
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

/** `PhotoLibrary.recent` on the web: a browser reads no photo library, so none. */
export function mediaRecent(_limit: number): Promise<string[]> {
  return Promise.resolve([]);
}

function pickFiles(accept: string, limit: number, capture?: string): Promise<string[]> {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc?.body) return Promise.reject(new Error('Bloom: no photo picker here (no DOM)'));
  return new Promise<string[]>((resolve) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = limit !== 1;
    if (capture) input.setAttribute('capture', capture);
    input.style.display = 'none';
    const done = (files: readonly File[]) => {
      input.remove();
      const out: string[] = [];
      for (const file of limit > 0 ? files.slice(0, limit) : files) {
        out.push(URL.createObjectURL(file), file.name, String(file.size), file.type);
      }
      resolve(out);
    };
    input.addEventListener('change', () => done(Array.from(input.files ?? [])), { once: true });
    input.addEventListener('cancel', () => done([]), { once: true });
    doc.body.appendChild(input);
    input.click();
  });
}
