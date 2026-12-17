// `Documents.bloom`'s picker off the web (`document-picker.web.ts` there). In a `bloom build`, Bloom's
// own native module (`BloomDocuments`: the Storage Access Framework on Android,
// `UIDocumentPickerViewController` on iOS). During a port only, an app on React Native without
// Bloom's native layer installs its own picker (`DocumentPicker.install`), which `pick` calls.

declare const require: (id: string) => unknown;

/** A document as an installed picker gives it. */
type Installed = { uri: string; name: string; size?: number | null; mimeType?: string | null };

type Picker = (types: readonly string[], multiple: boolean) => Promise<readonly Installed[]>;

let installed: Picker | undefined;
let native: boolean | undefined;

function onNative(): boolean {
  return (globalThis as { navigator?: { product?: string } }).navigator?.product === 'ReactNative';
}

/** Whether Bloom's native module is in this build (a `bloom build`). */
export function documentsNative(): boolean {
  if (native === undefined) {
    native = false;
    if (onNative()) {
      try {
        native = (
          require('./NativeBloomDocumentsBridge') as { isAvailable(): boolean }
        ).isAvailable();
      } catch {
        native = false;
      }
    }
  }
  return native;
}

/** The app's own picker, during a port. */
export function documentsInstall(picker: unknown): void {
  installed = picker as Picker;
}

/** Four strings per document: its URL, name, size and MIME type (`""` when unknown). */
export function flatten(documents: readonly Installed[]): string[] {
  const out: string[] = [];
  for (const d of documents) {
    out.push(d.uri, d.name, d.size == null ? '' : String(d.size), d.mimeType ?? '');
  }
  return out;
}

export async function documentsPick(
  types: readonly string[],
  multiple: boolean,
): Promise<string[]> {
  if (documentsNative()) {
    // The generated bridge of `extern native "BloomDocuments"` (DocumentPickerNative.bloom).
    const bridge = require('./NativeBloomDocumentsBridge') as {
      pick(types: readonly string[], multiple: boolean): Promise<readonly string[]>;
    };
    return [...(await bridge.pick(types, multiple))];
  }
  if (!installed) {
    throw new Error(
      'Bloom: no document picker in this build (a `bloom build` links BloomDocuments; during a port, call DocumentPicker.install)',
    );
  }
  return flatten(await installed(types, multiple));
}

/** `PickedDocument.release()`: a native document needs nothing (Android's grant and iOS's
 * temporary copy are the system's to clear); a `blob:` URL an installed picker made is revoked. */
export function documentsRelease(url: string): void {
  const revoke = (globalThis as { URL?: { revokeObjectURL?(url: string): void } }).URL
    ?.revokeObjectURL;
  if (url.startsWith('blob:') && revoke) revoke(url);
}

/** `FileData.dataURL(of:)` where Bloom has no reader (React Native without the native layer): the web's and Android's are the build's. */
export async function documentDataURL(
  _url: string,
  _mimeType: string,
  _maxSide: number,
  _quality: number,
): Promise<string> {
  throw new Error('Bloom: no file reader in this build');
}

/** `saveFile(data:name:type:)` where Bloom has no file saver (React Native without the native layer): the web's and Android's are the build's. */
export async function documentSave(
  _text: string,
  _name: string,
  _mimeType: string,
): Promise<boolean> {
  throw new Error(
    'Bloom: no file saver in this build (the web downloads, Android asks where to save)',
  );
}

/** `printDocument(html:title:)` where Bloom has no printing (React Native without the native layer): the web's and Android's are the build's. */
export async function documentPrint(_html: string, _title: string): Promise<void> {
  throw new Error(
    'Bloom: no printing in this build (the web prints from a sandboxed frame, Android through PrintManager)',
  );
}
