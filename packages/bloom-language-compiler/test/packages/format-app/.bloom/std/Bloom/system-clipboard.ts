// `Pasteboard.bloom`'s pasteboard off the web (`system-clipboard.web.ts` there). In a `bloom
// build`, Bloom's own native module (`BloomPasteboard`). During a port only, the app's own
// clipboard (`Pasteboard.install`). Elsewhere (a test, a server), a pasteboard in memory.

declare const require: (id: string) => unknown;

type Clipboard = {
  setStringAsync(text: string): Promise<unknown>;
  getStringAsync(): Promise<string>;
  hasStringAsync(): Promise<boolean>;
};

let installed: Clipboard | undefined;
let native: boolean | undefined;
let memory: string | undefined;

function onNative(): boolean {
  return (globalThis as { navigator?: { product?: string } }).navigator?.product === 'ReactNative';
}

/** Whether Bloom's native module is in this build (a `bloom build`). */
export function pasteboardNative(): boolean {
  if (native === undefined) {
    native = false;
    if (onNative()) {
      try {
        native = (
          require('./NativeBloomPasteboardBridge') as { isAvailable(): boolean }
        ).isAvailable();
      } catch {
        native = false;
      }
    }
  }
  return native;
}

/** The app's own clipboard, during a port. */
export function pasteboardInstall(clipboard: unknown): void {
  installed = clipboard as Clipboard;
}

/** The generated bridge of `extern native "BloomPasteboard"` (PasteboardNative.bloom). */
type Bridge = {
  setString(text: string): Promise<boolean>;
  string(): Promise<string | null | undefined>;
  hasStrings(): Promise<boolean>;
};

function bridge(): Bridge | undefined {
  return pasteboardNative() ? (require('./NativeBloomPasteboardBridge') as Bridge) : undefined;
}

export async function pasteboardSet(text: string): Promise<void> {
  const native = bridge();
  if (native) await native.setString(text);
  else if (installed) await installed.setStringAsync(text);
  else memory = text;
}

export async function pasteboardGet(): Promise<string | undefined> {
  const native = bridge();
  if (native) return (await native.string()) ?? undefined;
  if (!installed) return memory;
  const text = await installed.getStringAsync();
  return text === '' && !(await installed.hasStringAsync()) ? undefined : text;
}

export async function pasteboardHasString(): Promise<boolean> {
  const native = bridge();
  if (native) return native.hasStrings();
  return installed ? installed.hasStringAsync() : memory !== undefined;
}
