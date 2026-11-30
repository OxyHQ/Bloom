// `Pasteboard.bloom`'s pasteboard on the web (`system-clipboard.ts` elsewhere): `navigator.clipboard`. Reading asks the person
// first, and a refusal is no text (`none`), as is a browser without the API.

let memory: string | undefined;

function clipboard(): Clipboard | undefined {
  return (globalThis as { navigator?: { clipboard?: Clipboard } }).navigator?.clipboard;
}

export async function pasteboardSet(text: string): Promise<void> {
  const web = clipboard();
  if (web) await web.writeText(text);
  else memory = text;
}

export async function pasteboardGet(): Promise<string | undefined> {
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
