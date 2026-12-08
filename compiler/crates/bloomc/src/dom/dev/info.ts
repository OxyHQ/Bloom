// What the dev page knows of the project it runs: where its files are and how to open one in an
// editor (`/@dev/info`, from `bloom dev web`).

interface Info {
  /** The directory an origin (`Sources/Shell/WelcomeHome.bloom:14:7`) is relative to. */
  readonly root: string;
  /** The editor's URL for a file (`vscode://file/{file}:{line}:{column}`). */
  readonly editor: string;
}

let known: Promise<Info> | undefined;

export const info = (): Promise<Info> => (known ??= fetch('/@dev/info').then((r) => r.json()));

/** `file:line:column` of an origin, the file made absolute under the project's root. */
export async function locate(
  origin: string,
): Promise<{ file: string; line: string; column: string }> {
  const { root } = await info();
  const match = /^(.*):(\d+):(\d+)$/.exec(origin);
  const [, file = origin, line = '1', column = '1'] = match ?? [];
  return { file: file.startsWith('/') ? file : `${root}/${file}`, line, column };
}

/** Opens the origin in the person's editor: the live preview's, when the page is in one (`preview.ts`). */
export async function openInEditor(origin: string): Promise<void> {
  const preview = (globalThis as { __bloomPreview?: (origin: string) => Promise<void> })
    .__bloomPreview;
  if (preview) return preview(origin);
  const { editor } = await info();
  const at = await locate(origin);
  const url = editor
    .replaceAll('{file}', encodeURI(at.file))
    .replaceAll('{line}', at.line)
    .replaceAll('{column}', at.column);
  window.open(url, '_self');
}

/** Copies the origin's absolute path (`/…/WelcomeHome.bloom:14:7`). */
export async function copyOrigin(origin: string): Promise<string> {
  const at = await locate(origin);
  const text = `${at.file}:${at.line}:${at.column}`;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  return text;
}
