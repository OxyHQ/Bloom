// `Pasteboard.bloom`'s pasteboard on Android and iOS: expo-clipboard, required where it is first
// used, so a module that never copies loads none. Where there is none (a test, a server), a
// pasteboard in memory. The web's is `system-clipboard.web.ts`.

type ClipboardModule = {
  setStringAsync(text: string): Promise<boolean>;
  getStringAsync(): Promise<string>;
  hasStringAsync(): Promise<boolean>;
};

let loaded: ClipboardModule | null | undefined;
let memory: string | undefined;

function clipboard(): ClipboardModule | null {
  if (loaded === undefined) {
    try {
      loaded = require('expo-clipboard') as ClipboardModule;
    } catch {
      loaded = null;
    }
  }
  return loaded;
}

export async function pasteboardSet(text: string): Promise<void> {
  const native = clipboard();
  if (native) await native.setStringAsync(text);
  else memory = text;
}

export async function pasteboardGet(): Promise<string | undefined> {
  const native = clipboard();
  if (!native) return memory;
  const text = await native.getStringAsync();
  return text === '' && !(await native.hasStringAsync()) ? undefined : text;
}

export async function pasteboardHasString(): Promise<boolean> {
  const native = clipboard();
  return native ? native.hasStringAsync() : memory !== undefined;
}
