// `FileDrop` (FileDrop.bloom) on the web: the content's own element listens for a drag of files over it and their drop (a wrapper would
// take it out of its parent's layout), each file handed back as its `blob:` URL, name, size and MIME type.

type Content = unknown;

export function fileDropSurface(onDrop: (flat: string[]) => void, content: Content): Node {
  const built = typeof content === 'function' ? (content as () => unknown)() : content;
  const document = (globalThis as { document?: Document }).document;
  const node = (built ?? document?.createTextNode('')) as Node;
  if (!document || !(node instanceof HTMLElement)) return node;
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
    const flat: string[] = [];
    for (const file of Array.from(event.dataTransfer?.files ?? [])) {
      flat.push(URL.createObjectURL(file), file.name, String(file.size), file.type);
    }
    if (flat.length > 0) onDrop(flat);
  });
  return box;
}
