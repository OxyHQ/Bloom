// `Pasteboard.bloom`'s pasteboard on the web (`system-clipboard.ts` elsewhere): `navigator.clipboard`. Reading asks the person
// first, and a refusal is no text (`none`), as is a browser without the API.

type Installed = {
  setStringAsync(text: string): Promise<unknown>;
  getStringAsync(): Promise<string>;
  hasStringAsync(): Promise<boolean>;
};

let memory: string | undefined;
let installed: Installed | undefined;

export function pasteboardNative(): boolean {
  return false;
}

/** An app's own clipboard (`Pasteboard.install`), which wins over the browser's. */
export function pasteboardInstall(clipboard: unknown): void {
  installed = clipboard as Installed;
}

function clipboard(): Clipboard | undefined {
  return (globalThis as { navigator?: { clipboard?: Clipboard } }).navigator?.clipboard;
}

export async function pasteboardSet(text: string): Promise<void> {
  if (installed) {
    await installed.setStringAsync(text);
    return;
  }
  const web = clipboard();
  if (web) await web.writeText(text);
  else memory = text;
}

export async function pasteboardGet(): Promise<string | undefined> {
  if (installed) {
    const text = await installed.getStringAsync();
    return text === '' && !(await installed.hasStringAsync()) ? undefined : text;
  }
  const web = clipboard();
  if (!web) return memory;
  try {
    return await web.readText();
  } catch {
    return undefined;
  }
}

export async function pasteboardHasString(): Promise<boolean> {
  return (await pasteboardGet()) !== undefined;
}
