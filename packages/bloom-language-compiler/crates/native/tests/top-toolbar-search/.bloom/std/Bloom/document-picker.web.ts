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
