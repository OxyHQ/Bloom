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

export async function pasteboardSet(text: string): Promise<void> {
  if (installed) await installed.setStringAsync(text);
  else memory = text;
}

export async function pasteboardGet(): Promise<string | undefined> {
  if (!installed) return memory;
  const text = await installed.getStringAsync();
  return text === '' && !(await installed.hasStringAsync()) ? undefined : text;
}

export async function pasteboardHasString(): Promise<boolean> {
  return installed ? installed.hasStringAsync() : memory !== undefined;
}
