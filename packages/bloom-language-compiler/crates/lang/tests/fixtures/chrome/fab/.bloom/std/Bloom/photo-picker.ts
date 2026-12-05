// `PhotoPicker` (Media.bloom) on the web: a hidden `<input type="file" accept="image/*,video/*">` clicked from the person's
// gesture, each file read through a `blob:` URL (`PickedDocument.release()` lets it go); closing the dialog picks none.
// Four strings per file, in order: URL, name, size, MIME type (as `documentsPick`'s).

export async function mediaPick(limit: number): Promise<string[]> {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc?.body) throw new Error('Bloom: no photo picker here (no DOM)');
  return new Promise<string[]>((resolve) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,video/*';
    input.multiple = limit > 1;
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
