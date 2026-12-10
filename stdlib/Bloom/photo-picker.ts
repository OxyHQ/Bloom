// `PhotoPicker` (Media.bloom) on the web: a hidden `<input type="file" accept="image/*,video/*">` (with `capture` for the camera) clicked from the person's
// gesture, each file read through a `blob:` URL (`PickedDocument.release()` lets it go); closing the dialog picks none.
// Four strings per file, in order: URL, name, size, MIME type (as `documentsPick`'s).

export function mediaPick(limit: number): Promise<string[]> {
  return pickFiles('image/*,video/*', limit);
}

/**
 * `PhotoPicker.pick(source: .camera)` (`.videoCamera`): the same input asking for the camera (`capture="environment"`, the camera
 * facing away), a photo or a video: a phone's browser opens its camera, a desktop's the file dialog.
 */
export function mediaCapture(video: boolean): Promise<string[]> {
  return pickFiles(video ? 'video/*' : 'image/*', 1, 'environment');
}

/** `PhotoLibrary.save` on the web: the file downloaded as `name` (a link to it clicked); a browser keeps no photo library. */
export function mediaSave(url: string, name: string, _mimeType: string): Promise<boolean> {
  const document = (globalThis as { document?: Document }).document;
  if (!document?.body) return Promise.resolve(false);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  return Promise.resolve(true);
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
    input.multiple = limit > 1;
    if (capture) input.setAttribute('capture', capture);
    input.style.display = 'none';
    const done = (files: readonly File[]) => {
      input.remove();
      const out: string[] = [];
      for (const file of files.slice(0, Math.max(1, limit))) {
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
