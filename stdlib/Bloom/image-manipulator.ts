// `ImageManipulator` (ImageManipulator.bloom) on the web: the image decoded upright (`createImageBitmap`, its EXIF orientation applied),
// each action drawn into a canvas of its own size (`OffscreenCanvas`, else a `<canvas>`), and the last one written as a blob (`toBlob`,
// `convertToBlob`) the app reads through a `blob:` URL and releases when it is done. Pure: no React.
//
// The actions arrive flat, five numbers each: the kind (1 crop, 2 resize, 3 fit, 4 rotate, 5 flip) and its four values, -1 where one is
// not given. `nextFrame` is the geometry each platform shares (Android's `ImageGeometry.kt`, iOS's `ImageManipulator.swift`).

/** Where an action puts the image: the new size, and for a crop the rectangle it keeps. */
export interface Frame {
  width: number;
  height: number;
  /** A crop's rectangle in the image before it. */
  crop?: { x: number; y: number; width: number; height: number };
}

/** The size (and crop) an action of `kind` with `values` leaves an image of `width` by `height` at; throws on a crop wholly outside it. */
export function nextFrame(
  kind: number,
  values: readonly number[],
  width: number,
  height: number,
): Frame {
  const [a = -1, b = -1, c = -1, d = -1] = values;
  switch (kind) {
    case 1: {
      const x0 = Math.max(0, Math.round(a));
      const y0 = Math.max(0, Math.round(b));
      const x1 = Math.min(width, Math.round(a + c));
      const y1 = Math.min(height, Math.round(b + d));
      if (x1 <= x0 || y1 <= y0) throw new Error('Bloom: the crop is outside the image');
      const crop = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
      return { width: crop.width, height: crop.height, crop };
    }
    case 2: {
      if (a <= 0 && b <= 0) return { width, height };
      const w = a > 0 ? a : (width * b) / height;
      const h = b > 0 ? b : (height * a) / width;
      return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
    }
    case 3: {
      const longest = Math.max(width, height);
      if (a <= 0 || longest <= a) return { width, height };
      const scale = a / longest;
      return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
      };
    }
    case 4: {
      const turn = ((a % 360) + 360) % 360;
      if (turn === 0 || turn === 180) return { width, height };
      if (turn === 90 || turn === 270) return { width: height, height: width };
      const radians = (turn * Math.PI) / 180;
      const cos = Math.abs(Math.cos(radians));
      const sin = Math.abs(Math.sin(radians));
      return {
        width: Math.max(1, Math.round(width * cos + height * sin)),
        height: Math.max(1, Math.round(width * sin + height * cos)),
      };
    }
    default:
      return { width, height };
  }
}

type Surface = HTMLCanvasElement | OffscreenCanvas;
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Source = CanvasImageSource;

function surface(width: number, height: number): Surface {
  const g = globalThis as { OffscreenCanvas?: typeof OffscreenCanvas; document?: Document };
  if (g.OffscreenCanvas) return new g.OffscreenCanvas(width, height);
  if (!g.document) throw new Error('Bloom: no canvas here to draw the image');
  const canvas = g.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context(canvas: Surface): Context {
  const drawn = canvas.getContext('2d') as Context | null;
  if (!drawn) throw new Error('Bloom: the canvas cannot draw');
  return drawn;
}

/** The image `source` (`width` by `height`) with one action drawn: a canvas of the size `nextFrame` gives. */
function draw(
  source: Source,
  width: number,
  height: number,
  kind: number,
  values: readonly number[],
): { canvas: Surface; width: number; height: number } {
  const frame = nextFrame(kind, values, width, height);
  const canvas = surface(frame.width, frame.height);
  const c = context(canvas);
  if (frame.crop) {
    const { x, y, width: w, height: h } = frame.crop;
    c.drawImage(source, x, y, w, h, 0, 0, w, h);
  } else if (kind === 4) {
    c.translate(frame.width / 2, frame.height / 2);
    c.rotate(((values[0] ?? 0) * Math.PI) / 180);
    c.drawImage(source, -width / 2, -height / 2, width, height);
  } else if (kind === 5) {
    const horizontal = values[0] === 1;
    c.translate(horizontal ? frame.width : 0, horizontal ? 0 : frame.height);
    c.scale(horizontal ? -1 : 1, horizontal ? 1 : -1);
    c.drawImage(source, 0, 0, width, height);
  } else {
    c.drawImage(source, 0, 0, frame.width, frame.height);
  }
  return { canvas, width: frame.width, height: frame.height };
}

async function decode(url: string): Promise<ImageBitmap> {
  const bitmapOf = (globalThis as { createImageBitmap?: typeof createImageBitmap })
    .createImageBitmap;
  if (!bitmapOf) throw new Error('Bloom: no image decoder here');
  const response = await fetch(url);
  if (!response.ok && response.status !== 0)
    throw new Error(`Bloom: the image could not be read (${response.status})`);
  return bitmapOf(await response.blob(), { imageOrientation: 'from-image' });
}

function encode(canvas: Surface, type: string, quality: number): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Bloom: the image could not be written'))),
      type,
      quality,
    ),
  );
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function fileName(type: string): string {
  const id = Math.random().toString(36).slice(2, 10);
  return `image-${Date.now().toString(36)}${id}.${EXTENSIONS[type] ?? 'img'}`;
}

/**
 * `ImageManipulator.manipulate`: the image at `url` with `actions` (five numbers each) drawn in order, written as `format` (`jpeg`,
 * `png`, `webp`) at `quality` (0 to 1). Six strings: its `blob:` URL, its name, width, height, size in bytes and MIME type (the one
 * written: where WebP cannot be, a JPEG).
 */
export async function imageManipulate(
  url: string,
  actions: readonly number[],
  format: string,
  quality: number,
): Promise<string[]> {
  const bitmap = await decode(url);
  let source: Source = bitmap;
  let width = bitmap.width;
  let height = bitmap.height;
  try {
    for (let i = 0; i + 4 < actions.length; i += 5) {
      const step = draw(source, width, height, actions[i]!, actions.slice(i + 1, i + 5));
      source = step.canvas;
      width = step.width;
      height = step.height;
    }
    const type = `image/${format === 'png' || format === 'webp' ? format : 'jpeg'}`;
    const last = surface(width, height);
    const c = context(last);
    // A JPEG has no transparency: what is clear is white.
    if (type === 'image/jpeg') {
      c.fillStyle = '#fff';
      c.fillRect(0, 0, width, height);
    }
    c.drawImage(source, 0, 0, width, height);
    let blob = await encode(last, type, quality);
    // A browser that cannot write WebP writes a PNG: a JPEG at the same quality instead, as on iOS.
    if (type === 'image/webp' && blob.type && blob.type !== type) {
      const flat = surface(width, height);
      const f = context(flat);
      f.fillStyle = '#fff';
      f.fillRect(0, 0, width, height);
      f.drawImage(last, 0, 0, width, height);
      blob = await encode(flat, 'image/jpeg', quality);
    }
    const written = blob.type || type;
    return [
      URL.createObjectURL(blob),
      fileName(written),
      String(width),
      String(height),
      String(blob.size),
      written,
    ];
  } finally {
    bitmap.close?.();
  }
}

/** `ImageManipulator.size(of:)`: the image's width and height, upright. */
export async function imageSize(url: string): Promise<number[]> {
  const bitmap = await decode(url);
  const size = [bitmap.width, bitmap.height];
  bitmap.close?.();
  return size;
}

/** `ManipulatedImage.release()`: the page lets go of the image's `blob:` URL. */
export function imageRelease(url: string): void {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url);
}

/** The side an image `width` by `height` is scaled to so that its longer side is at most `maxSide` (never up, never under 1). */
export function scaledSize(width: number, height: number, maxSide: number): [number, number] {
  const longest = Math.max(width, height);
  if (maxSide <= 0 || longest <= maxSide) return [width, height];
  const scale = maxSide / longest;
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/**
 * `BlurHash.encode`'s pixels: the image at `url`, upright, scaled down so that its longer side is at most `maxSide`, as its width, its
 * height and then four numbers per pixel (red, green, blue, alpha; 0 to 255), row by row from the top left.
 */
export async function imagePixels(url: string, maxSide: number): Promise<number[]> {
  const bitmap = await decode(url);
  try {
    const [width, height] = scaledSize(bitmap.width, bitmap.height, maxSide);
    const canvas = surface(width, height);
    const c = context(canvas);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(bitmap, 0, 0, width, height);
    const data = c.getImageData(0, 0, width, height).data;
    const out = new Array<number>(2 + data.length);
    out[0] = width;
    out[1] = height;
    for (let i = 0; i < data.length; i++) out[2 + i] = data[i] as number;
    return out;
  } finally {
    bitmap.close?.();
  }
}
