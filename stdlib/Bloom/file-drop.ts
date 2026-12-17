// `FileDrop` (FileDrop.bloom) on the web: the content's own element listens for a drag of files over it and their drop, and for a paste
// of files into it (a wrapper would take it out of its parent's layout), each file handed back as its `blob:` URL, name, size and MIME
// type.

type Content = unknown;

/** The content's element: the view built (a function of it is called), or a text node where there is no document. */
function built(content: Content): Node | undefined {
  const made = typeof content === 'function' ? (content as () => unknown)() : content;
  const document = (globalThis as { document?: Document }).document;
  return (made ?? document?.createTextNode('')) as Node | undefined;
}

/** Each file as four strings: its `blob:` URL, its name, its size and its MIME type. */
function flatten(files: readonly File[]): string[] {
  const flat: string[] = [];
  for (const file of files)
    flat.push(URL.createObjectURL(file), file.name, String(file.size), file.type);
  return flat;
}

export function fileDropSurface(onDrop: (flat: string[]) => void, content: Content): Node {
  const node = built(content) as Node;
  if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return node;
  const box = node;
  const carriesFiles = (event: DragEvent) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');
  box.addEventListener('dragover', (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  box.addEventListener('drop', (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    const flat = flatten(Array.from(event.dataTransfer?.files ?? []));
    if (flat.length > 0) onDrop(flat);
  });
  return box;
}

/**
 * `FileDrop(onPaste:)`: a paste into the content (it bubbles from the focused field) that carries files hands every one of them over,
 * a picture or any other file, and the browser writes none of them into the field. A paste with no file (words, or words and markup)
 * is left to the field. A paste that carries words beside a picture (copied from a page) gives the picture and keeps the words out,
 * as the drop does: the files are what was meant.
 */
export function filePasteSurface(onPaste: (flat: string[]) => void, content: Content): Node {
  const node = built(content) as Node;
  if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return node;
  node.addEventListener('paste', (event) => {
    const files: File[] = [];
    for (const item of Array.from(event.clipboardData?.items ?? [])) {
      if (item.kind !== 'file') continue;
      const file = item.getAsFile();
      if (file !== null) files.push(file);
    }
    if (files.length === 0) return;
    event.preventDefault();
    onPaste(flatten(files));
  });
  return node;
}
