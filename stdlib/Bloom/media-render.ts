// `MediaRender.bloom` on the web (the DOM renderer): `SnapshotView` draws its content as it is (it records nothing: `image` gives none),
// `Filtered` draws it through an SVG `feColorMatrix` (CSS `filter: url(#…)`), `Placed` through a CSS transform. `probe` reads a
// picture (`createImageBitmap`) or a video's first frame (a detached `<video>`) into a small canvas; `compose` draws a picture's frame on
// a canvas (`OffscreenCanvas` where there is one): the ground's gradient, the picture placed by the same matrix as Android's and its
// pixels through the colour matrix, the overlay over it, written as a JPEG `blob:` URL. A video, a boomerang and a join need an encoder
// the page does not have: they give none (the app shares the parts instead).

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

type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Surface = { canvas: HTMLCanvasElement | OffscreenCanvas; context: Canvas2D };

const doc = () => (globalThis as { document?: Document }).document;

/** A canvas of `width` × `height` and its 2D context: an `OffscreenCanvas` where there is one. */
function surface(width: number, height: number): Surface | undefined {
  const Offscreen = (globalThis as { OffscreenCanvas?: typeof OffscreenCanvas }).OffscreenCanvas;
  if (Offscreen) {
    const canvas = new Offscreen(width, height);
    const context = canvas.getContext('2d');
    return context ? { canvas, context } : undefined;
  }
  const canvas = doc()?.createElement('canvas');
  if (!canvas) return undefined;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  return context ? { canvas, context } : undefined;
}

/** The picture at `url`, upright (its EXIF orientation applied). */
async function picture(url: string): Promise<ImageBitmap | undefined> {
  const bitmapOf = (globalThis as { createImageBitmap?: typeof createImageBitmap })
    .createImageBitmap;
  if (!bitmapOf) return undefined;
  try {
    const blob = await (await fetch(url)).blob();
    return await bitmapOf(blob, { imageOrientation: 'from-image' });
  } catch {
    return undefined;
  }
}

/** A video's first frame, drawn from a detached `<video>`. */
async function firstFrame(
  url: string,
): Promise<{ source: CanvasImageSource; width: number; height: number } | undefined> {
  const video = doc()?.createElement('video');
  if (!video) return undefined;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.src = url;
  const ready = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 8000);
    video.onloadeddata = () => {
      clearTimeout(timer);
      resolve(true);
    };
    video.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
  });
  if (!ready || video.videoWidth <= 0) return undefined;
  return { source: video, width: video.videoWidth, height: video.videoHeight };
}

const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** The average colour of the rows `from` to `to` of `data` (`width` across). */
function average(data: Uint8ClampedArray, width: number, from: number, to: number): string {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = from * width * 4; i < to * width * 4; i += 4) {
    r += data[i] ?? 0;
    g += data[i + 1] ?? 0;
    b += data[i + 2] ?? 0;
    n++;
  }
  return n === 0 ? '#000000' : hex(r / n, g / n, b / n);
}

async function blobOf(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  type: string,
  quality: number,
): Promise<Blob | undefined> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve) =>
    (canvas as HTMLCanvasElement).toBlob((b) => resolve(b ?? undefined), type, quality),
  );
}

export async function mediaProbe(url: string, video: boolean): Promise<string[]> {
  const media = video
    ? await firstFrame(url)
    : await picture(url).then((b) =>
        b ? { source: b, width: b.width, height: b.height } : undefined,
      );
  if (!media) return [];
  const across = Math.min(320, media.width);
  const down = Math.max(1, Math.round((media.height * across) / media.width));
  const small = surface(across, down);
  if (!small) return [];
  small.context.drawImage(media.source, 0, 0, across, down);
  const data = small.context.getImageData(0, 0, across, down).data;
  const band = Math.max(1, Math.floor(down / 4));
  const still = await blobOf(small.canvas, 'image/jpeg', 0.85);
  return [
    String(media.width),
    String(media.height),
    average(data, across, 0, band),
    average(data, across, down - band, down),
    still ? URL.createObjectURL(still) : '',
  ];
}

export async function mediaCompose(
  url: string,
  video: boolean,
  frame: readonly number[],
  ground: readonly string[],
  filter: readonly number[],
  overlay: string,
  _onProgress: (share: number) => void,
): Promise<string[]> {
  // A video is encoded on the device only where an encoder is: the app shares its parts instead.
  if (video) return [];
  const width = Math.max(2, Math.round(frame[0] ?? 1080));
  const height = Math.max(2, Math.round(frame[1] ?? 1920));
  const [x, y, scale, rotation, fill] = [
    frame[2] ?? 0.5,
    frame[3] ?? 0.5,
    frame[4] ?? 1,
    frame[5] ?? 0,
    (frame[6] ?? 0) > 0.5,
  ];
  const out = surface(width, height);
  if (!out) return [];
  const gradient = out.context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, ground[0] ?? '#000000');
  gradient.addColorStop(1, ground[1] ?? ground[0] ?? '#000000');
  out.context.fillStyle = gradient;
  out.context.fillRect(0, 0, width, height);
  if (url) {
    const image = await picture(url);
    if (!image) return [];
    // The media on its own layer, through the colour matrix, then over the ground.
    const layer = surface(width, height);
    if (!layer) return [];
    const base = fill
      ? Math.max(width / image.width, height / image.height)
      : Math.min(width / image.width, height / image.height);
    const s = base * scale;
    layer.context.imageSmoothingQuality = 'high';
    layer.context.translate(x * width, y * height);
    layer.context.rotate((rotation * Math.PI) / 180);
    layer.context.scale(s, s);
    layer.context.drawImage(image, -image.width / 2, -image.height / 2);
    if (filter.length === 20) {
      const pixels = layer.context.getImageData(0, 0, width, height);
      const d = pixels.data;
      const m = filter;
      for (let i = 0; i < d.length; i += 4) {
        const r = (d[i] ?? 0) / 255;
        const g = (d[i + 1] ?? 0) / 255;
        const b = (d[i + 2] ?? 0) / 255;
        const a = (d[i + 3] ?? 0) / 255;
        d[i] =
          255 *
          ((m[0] ?? 1) * r + (m[1] ?? 0) * g + (m[2] ?? 0) * b + (m[3] ?? 0) * a + (m[4] ?? 0));
        d[i + 1] =
          255 *
          ((m[5] ?? 0) * r + (m[6] ?? 1) * g + (m[7] ?? 0) * b + (m[8] ?? 0) * a + (m[9] ?? 0));
        d[i + 2] =
          255 *
          ((m[10] ?? 0) * r +
            (m[11] ?? 0) * g +
            (m[12] ?? 1) * b +
            (m[13] ?? 0) * a +
            (m[14] ?? 0));
        d[i + 3] =
          255 *
          ((m[15] ?? 0) * r +
            (m[16] ?? 0) * g +
            (m[17] ?? 0) * b +
            (m[18] ?? 1) * a +
            (m[19] ?? 0));
      }
      layer.context.putImageData(pixels, 0, 0);
    }
    out.context.drawImage(layer.canvas, 0, 0);
  }
  if (overlay) {
    const over = await picture(overlay);
    if (over) out.context.drawImage(over, 0, 0, width, height);
  }
  const blob = await blobOf(out.canvas, 'image/jpeg', 0.92);
  if (!blob) return [];
  const name = `story-${Date.now()}.jpg`;
  return [URL.createObjectURL(blob), name, String(blob.size), 'image/jpeg', '0'];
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
