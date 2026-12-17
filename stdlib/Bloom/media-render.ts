// `MediaRender.bloom` on the web (the DOM renderer), the same contract as Android's. The views decorate their content's own element
// (a wrapper would take it out of its parent's layout): `SnapshotView` keeps it and `ViewSnapshot.image` draws it as the page does: each element cloned with its
// computed style, its pictures, canvases and video frames inlined, the page's fonts embedded, into an SVG `foreignObject` scaled to the
// size asked and drawn on a canvas, a PNG `blob:` URL. `Filtered` draws its content through an SVG `feColorMatrix` (CSS `filter`), `Placed`
// through a CSS transform. `probe` reads a picture (`createImageBitmap`) or a video's first frame (a detached `<video>`); `compose` draws
// the frame on a canvas: the ground's gradient, the media placed by the same matrix as Android's through the colour matrix, the overlay
// over it; a picture is a JPEG, a video is played once into the canvas frame by frame and recorded with its sound by `MediaRecorder`
// (MP4 where the browser records it, else WebM). `transcode` plays a video once into a canvas of its new size (its short side
// capped) and records it the same way at the bitrate asked. A boomerang and a join (the native camera's) give none here.

import { mount } from '@oxy.so/bloom-language/dom';

/** A view as the DOM runtime hands it: its node, or a function that builds it. */
type Content = unknown;

const contentNode = (content: Content): Node => {
  const built = typeof content === 'function' ? (content as () => unknown)() : content;
  return (built ?? (globalThis as { document?: Document }).document?.createTextNode('')) as Node;
};

/** What the page keeps of one `SnapshotView`: the element round its content. */
interface SnapshotSession {
  /** The content's element. */
  box?: HTMLElement;
}

export function snapshotSession(): SnapshotSession {
  return {};
}

export function snapshotSurface(session: SnapshotSession, content: Content): Node {
  // The content itself is recorded: a wrapper would take it out of its parent's layout.
  const node = contentNode(content);
  if (node instanceof HTMLElement) session.box = node;
  return node;
}

/** `url` read as a `data:` URL; empty when it cannot be read (a picture another site does not share). */
async function dataUrl(url: string): Promise<string> {
  if (!url || url.startsWith('data:')) return url;
  try {
    const blob = await (await fetch(url, { mode: 'cors' })).blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

/** The page's `@font-face` rules, each source inlined, for the families `used` names. */
async function fontFaces(used: Set<string>): Promise<string> {
  const rules: string[] = [];
  for (const sheet of Array.from(doc()?.styleSheets ?? [])) {
    let list: CSSRuleList;
    try {
      list = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(list)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim();
      if (!used.has(family.toLowerCase())) continue;
      let text = rule.cssText;
      for (const match of text.matchAll(/url\((["']?)([^"')]+)\1\)/g)) {
        const source = new URL(match[2] ?? '', sheet.href ?? location.href).href;
        const inlined = await dataUrl(source);
        if (inlined) text = text.replace(match[0], `url("${inlined}")`);
      }
      rules.push(text);
    }
  }
  return rules.join('\n');
}

/** `source` cloned with its computed style written on it, its pictures, canvases and video frames inlined; the families it uses noted. */
async function inlined(source: Element, used: Set<string>): Promise<Node> {
  const document = doc() as Document;
  const view = document.defaultView as Window;
  const style = view.getComputedStyle(source);
  if (style.display === 'none') return document.createTextNode('');
  let clone: Element;
  if (source instanceof HTMLCanvasElement || source instanceof HTMLVideoElement) {
    const picture = document.createElement('img');
    try {
      if (source instanceof HTMLCanvasElement) picture.src = source.toDataURL('image/png');
      else {
        const still = document.createElement('canvas');
        still.width = source.videoWidth || 1;
        still.height = source.videoHeight || 1;
        still.getContext('2d')?.drawImage(source, 0, 0);
        picture.src = still.toDataURL('image/png');
      }
    } catch {}
    clone = picture;
  } else {
    clone = source.cloneNode(false) as Element;
  }
  let css = '';
  for (let i = 0; i < style.length; i++) {
    const property = style.item(i);
    css += `${property}:${style.getPropertyValue(property)};`;
  }
  clone.setAttribute('style', css);
  for (const family of style.fontFamily.split(','))
    used.add(family.replace(/["']/g, '').trim().toLowerCase());
  if (source instanceof HTMLImageElement) {
    (clone as HTMLImageElement).src = await dataUrl(source.currentSrc || source.src);
    clone.removeAttribute('srcset');
  }
  if (style.backgroundImage.includes('url(')) {
    let background = style.backgroundImage;
    for (const match of background.matchAll(/url\((["']?)([^"')]+)\1\)/g)) {
      background = background.replace(match[0], `url("${await dataUrl(match[2] ?? '')}")`);
    }
    (clone as HTMLElement).style.backgroundImage = background;
  }
  if (source instanceof HTMLTextAreaElement || source instanceof HTMLInputElement)
    clone.textContent = source.value;
  if (!(source instanceof HTMLCanvasElement || source instanceof HTMLVideoElement)) {
    for (const child of Array.from(source.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) clone.appendChild(child.cloneNode(false));
      else if (child.nodeType === Node.ELEMENT_NODE)
        clone.appendChild(await inlined(child as Element, used));
    }
  }
  return clone;
}

export async function snapshotCapture(
  session: SnapshotSession,
  width: number,
  height: number,
): Promise<string[]> {
  const root = session.box;
  const document = doc();
  if (!root || !document) return [];
  const bounds = root.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return [];
  const used = new Set<string>();
  const clone = (await inlined(root, used)) as HTMLElement;
  // The root stands at the picture's corner whatever placed it on the page.
  clone.style.margin = '0';
  clone.style.position = 'relative';
  clone.style.left = '0';
  clone.style.top = '0';
  clone.style.transform = 'none';
  clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const fonts = await fontFaces(used);
  const markup = new XMLSerializer().serializeToString(clone);
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${bounds.width} ${bounds.height}">` +
    `<style>${fonts}</style><foreignObject x="0" y="0" width="${bounds.width}" height="${bounds.height}">${markup}</foreignObject></svg>`;
  const picture = new Image();
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  try {
    await picture.decode();
  } catch {
    return [];
  }
  const out = surface(w, h);
  if (!out) return [];
  out.context.drawImage(picture, 0, 0, w, h);
  const blob = await blobOf(out.canvas, 'image/png', 1);
  if (!blob) return [];
  return [
    URL.createObjectURL(blob),
    `layer-${Date.now()}.png`,
    String(blob.size),
    'image/png',
    '0',
  ];
}

/** How long a view drawn off screen changes nothing before it is captured, and the longest it is waited for. */
const OFFSCREEN_QUIET_MS = 100;
const OFFSCREEN_LIMIT_MS = 2000;

/** Resolves once `frame` has changed nothing for `quiet` ms (its pictures loaded, its fonts in), or after `limit` ms. */
async function settled(frame: HTMLElement, quiet: number, limit: number): Promise<void> {
  const document = frame.ownerDocument;
  const started = Date.now();
  let changedAt = Date.now();
  const watcher =
    typeof MutationObserver === 'function'
      ? new MutationObserver(() => {
          changedAt = Date.now();
        })
      : undefined;
  watcher?.observe(frame, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  try {
    await (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready;
    for (const picture of Array.from(frame.querySelectorAll('img'))) {
      try {
        await picture.decode();
      } catch {}
    }
    while (Date.now() - changedAt < quiet && Date.now() - started < limit) {
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
  } finally {
    watcher?.disconnect();
  }
}

/**
 * `ViewSnapshot.render`: `content` mounted in a frame of `width` × `height` CSS pixels the page never shows (fixed at the page's
 * corner, transparent, inert and hidden from assistive technology, taking no room), centred in it, then captured as `image` captures a
 * `SnapshotView` once it has settled, and unmounted.
 */
export async function snapshotRender(
  content: Content,
  width: number,
  height: number,
): Promise<string[]> {
  const document = doc();
  if (!document?.body || !(width > 0) || !(height > 0)) return [];
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.setAttribute('inert', '');
  host.setAttribute('data-bloom-offscreen', '');
  host.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;opacity:0;pointer-events:none;overflow:hidden;contain:strict`;
  const session: SnapshotSession = {};
  document.body.appendChild(host);
  const unmount = mount(() => {
    // The frame is what is captured: the content centred in it, the picture exactly the frame.
    const frame = document.createElement('div');
    frame.style.cssText = `display:grid;place-items:center;width:${w}px;height:${h}px`;
    frame.appendChild(contentNode(content));
    session.box = frame;
    return frame;
  }, host);
  try {
    if (!session.box) return [];
    await settled(session.box, OFFSCREEN_QUIET_MS, OFFSCREEN_LIMIT_MS);
    return await snapshotCapture(session, w, h);
  } finally {
    unmount();
    host.remove();
  }
}

let filters = 0;

/** The page's one SVG `filter` for each matrix, made the first time it is asked for. */
const filterIds = new Map<string, string>();

function matrixFilter(matrix: readonly number[]): string | undefined {
  const document = doc();
  if (!document?.body || matrix.length !== 20) return undefined;
  if (matrix.every((v, i) => v === (i === 0 || i === 6 || i === 12 || i === 18 ? 1 : 0)))
    return undefined;
  const key = matrix.join(' ');
  const known = filterIds.get(key);
  if (known) return known;
  const id = `bl-filter-${++filters}`;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  const filter = document.createElementNS(ns, 'filter');
  filter.setAttribute('id', id);
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  const colour = document.createElementNS(ns, 'feColorMatrix');
  colour.setAttribute('type', 'matrix');
  colour.setAttribute('values', key);
  filter.appendChild(colour);
  svg.appendChild(filter);
  document.body.appendChild(svg);
  filterIds.set(key, id);
  return id;
}

export function filteredSurface(matrix: readonly number[], content: Content): Node {
  // The filter is the content's own style: a wrapper would take it out of its parent's layout.
  const node = contentNode(content);
  const id = matrixFilter(matrix);
  if (node instanceof HTMLElement || node instanceof SVGElement)
    node.style.filter = id ? `url(#${id})` : '';
  return node;
}

export function placedSurface(placement: readonly number[], content: Content): Node {
  // The content's own transform, about its middle: a wrapper would take it out of its parent's layout.
  const node = contentNode(content);
  if (!(node instanceof HTMLElement) || placement.length < 4) return node;
  const x = placement[0] ?? 0.5;
  const y = placement[1] ?? 0.5;
  const scale = placement[2] ?? 1;
  const rotation = placement[3] ?? 0;
  node.style.transformOrigin = '50% 50%';
  node.style.transform = `translate(${(x - 0.5) * 100}%, ${(y - 0.5) * 100}%) rotate(${rotation}deg) scale(${scale})`;
  return node;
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
  if (video) return composeVideo(url, frame, ground, filter, overlay, _onProgress);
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

/** The type a recording is written as: MP4 where the browser records it, else WebM. */
function recordingType(): string | undefined {
  const Recorder = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
  if (!Recorder) return undefined;
  for (const type of [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ]) {
    if (Recorder.isTypeSupported(type)) return type;
  }
  return undefined;
}

/** The video at `url` in a detached `<video>` with its sound, once its first frame is loaded; none when it cannot be read. */
async function loadedVideo(url: string): Promise<HTMLVideoElement | undefined> {
  const video = doc()?.createElement('video');
  if (!video || !url) return undefined;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.src = url;
  const loaded = await new Promise<boolean>((resolve) => {
    video.onloadeddata = () => resolve(true);
    video.onerror = () => resolve(false);
  });
  return loaded && video.videoWidth > 0 ? video : undefined;
}

/**
 * `video` played once from its start, `draw` painting each of its frames into `canvas`, recorded as `type` at `bitrate` bits a second
 * with the video's sound: the file's URL, name (`prefix` and the time), size, MIME type and length in seconds.
 */
async function recordPlayback(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  draw: () => void,
  type: string,
  bitrate: number,
  prefix: string,
  onProgress: (share: number) => void,
): Promise<string[]> {
  // The sound through the page's audio graph, heard by the recording only.
  const stream = canvas.captureStream(30);
  let audio: AudioContext | undefined;
  try {
    audio = new AudioContext();
    const destination = audio.createMediaStreamDestination();
    audio.createMediaElementSource(video).connect(destination);
    for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
    await audio.resume();
  } catch {}
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  draw();
  recorder.start(1000);
  let playing = true;
  const tick = () => {
    if (!playing) return;
    draw();
    if (video.duration > 0) onProgress(Math.min(1, video.currentTime / video.duration));
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  };
  try {
    await video.play();
  } catch {
    recorder.stop();
    audio?.close();
    return [];
  }
  tick();
  await new Promise<void>((resolve) => {
    video.onended = () => resolve();
  });
  playing = false;
  draw();
  recorder.stop();
  await stopped;
  audio?.close();
  const blob = new Blob(chunks, { type: type.split(';')[0] });
  if (blob.size === 0) return [];
  onProgress(1);
  const extension = type.startsWith('video/mp4') ? 'mp4' : 'webm';
  return [
    URL.createObjectURL(blob),
    `${prefix}-${Date.now()}.${extension}`,
    String(blob.size),
    blob.type,
    String(video.duration || 0),
  ];
}

/** A video's frame made on the page: played once into a canvas (ground, the video placed and filtered, the overlay) and recorded. */
async function composeVideo(
  url: string,
  frame: readonly number[],
  ground: readonly string[],
  filter: readonly number[],
  overlay: string,
  onProgress: (share: number) => void,
): Promise<string[]> {
  const document = doc();
  const type = recordingType();
  if (!document || !type || !url) return [];
  const width = Math.max(2, Math.round(frame[0] ?? 1080));
  const height = Math.max(2, Math.round(frame[1] ?? 1920));
  const [x, y, scale, rotation, fill] = [
    frame[2] ?? 0.5,
    frame[3] ?? 0.5,
    frame[4] ?? 1,
    frame[5] ?? 0,
    (frame[6] ?? 0) > 0.5,
  ];
  const video = await loadedVideo(url);
  if (!video) return [];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return [];
  const over = overlay ? await picture(overlay) : undefined;
  const id = matrixFilter(filter);
  const draw = () => {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, ground[0] ?? '#000000');
    gradient.addColorStop(1, ground[1] ?? ground[0] ?? '#000000');
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.filter = 'none';
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    const w = video.videoWidth;
    const h = video.videoHeight;
    const s = (fill ? Math.max(width / w, height / h) : Math.min(width / w, height / h)) * scale;
    context.translate(x * width, y * height);
    context.rotate((rotation * Math.PI) / 180);
    context.scale(s, s);
    if (id) context.filter = `url(#${id})`;
    context.drawImage(video, -w / 2, -h / 2);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.filter = 'none';
    if (over) context.drawImage(over, 0, 0, width, height);
  };
  return recordPlayback(video, canvas, draw, type, 8_000_000, 'story', onProgress);
}

/**
 * The size a video of `width` × `height` is encoded again at: its short side brought down to `maxShortSide` (never up), its aspect
 * kept, each side even (an H.264 encoder's 4:2:0 needs it) and at least 2. Android's `transcodeSize` is the same.
 */
export function transcodeSize(
  width: number,
  height: number,
  maxShortSide: number,
): [number, number] {
  const short = Math.min(width, height);
  const scale = maxShortSide > 0 && short > maxShortSide ? maxShortSide / short : 1;
  const even = (side: number) => Math.max(2, Math.floor(Math.round(side * scale) / 2) * 2);
  return [even(width), even(height)];
}

/** The video at `url` played once into a canvas of its new size and recorded at `bitrate`, its sound kept. */
export async function mediaTranscode(
  url: string,
  maxShortSide: number,
  bitrate: number,
  onProgress: (share: number) => void,
): Promise<string[]> {
  const document = doc();
  const type = recordingType();
  if (!document || !type || !url) return [];
  const video = await loadedVideo(url);
  if (!video) return [];
  const [width, height] = transcodeSize(video.videoWidth, video.videoHeight, maxShortSide);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return [];
  context.imageSmoothingQuality = 'high';
  const draw = () => context.drawImage(video, 0, 0, width, height);
  return recordPlayback(
    video,
    canvas,
    draw,
    type,
    Math.max(1, Math.round(bitrate)),
    'video',
    onProgress,
  );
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
  _music: readonly string[],
  _musicSpan: readonly number[],
  _onProgress: (share: number) => void,
): Promise<string[]> {
  return [];
}
