// `MediaRender.bloom` on the web (the DOM renderer): `SnapshotView` draws its content as it is, `Filtered` draws it through an SVG
// `feColorMatrix` (CSS `filter: url(#…)`), and the files `MediaRender` makes are the native editor's alone: each gives none here.

/** A view as the DOM runtime hands it: its node, or a function that builds it. */
type Content = unknown;

const contentNode = (content: Content): Node => {
  const built = typeof content === 'function' ? (content as () => unknown)() : content;
  return (built ?? (globalThis as { document?: Document }).document?.createTextNode('')) as Node;
};

export function snapshotSession(): Record<string, never> {
  return {};
}

export function snapshotSurface(_session: unknown, content: Content): Node {
  return contentNode(content);
}

export async function snapshotCapture(
  _session: unknown,
  _width: number,
  _height: number,
): Promise<string[]> {
  return [];
}

let filters = 0;

export function filteredSurface(matrix: readonly number[], content: Content): Node {
  const doc = (globalThis as { document?: Document }).document;
  const node = contentNode(content);
  if (!doc || matrix.length !== 20) return node;
  const box = doc.createElement('div');
  box.style.display = 'contents';
  const id = `bl-filter-${++filters}`;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  const filter = doc.createElementNS(ns, 'filter');
  filter.setAttribute('id', id);
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  const colour = doc.createElementNS(ns, 'feColorMatrix');
  colour.setAttribute('type', 'matrix');
  colour.setAttribute('values', matrix.join(' '));
  filter.appendChild(colour);
  svg.appendChild(filter);
  box.appendChild(svg);
  if (node instanceof HTMLElement || node instanceof SVGElement) node.style.filter = `url(#${id})`;
  box.appendChild(node);
  return box;
}

export function placedSurface(placement: readonly number[], content: Content): Node {
  const doc = (globalThis as { document?: Document }).document;
  const node = contentNode(content);
  if (!doc || placement.length < 4) return node;
  const box = doc.createElement('div');
  const x = placement[0] ?? 0.5;
  const y = placement[1] ?? 0.5;
  const scale = placement[2] ?? 1;
  const rotation = placement[3] ?? 0;
  box.style.cssText = `width:100%;height:100%;transform:translate(${(x - 0.5) * 100}%, ${(y - 0.5) * 100}%) rotate(${rotation}deg) scale(${scale})`;
  box.appendChild(node);
  return box;
}

export async function mediaProbe(_url: string, _video: boolean): Promise<string[]> {
  return [];
}

export async function mediaCompose(
  _url: string,
  _video: boolean,
  _frame: readonly number[],
  _ground: readonly string[],
  _filter: readonly number[],
  _overlay: string,
  _onProgress: (share: number) => void,
): Promise<string[]> {
  return [];
}

export async function mediaBoomerang(
  _url: string,
  _seconds: number,
  _loops: number,
): Promise<string[]> {
  return [];
}

export async function mediaJoin(
  _urls: readonly string[],
  _starts: readonly number[],
  _ends: readonly number[],
  _speeds: readonly number[],
  _onProgress: (share: number) => void,
): Promise<string[]> {
  return [];
}
