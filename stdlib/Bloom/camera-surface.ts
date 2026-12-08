// `CameraPreview` (Camera.bloom) on the web (the DOM renderer): a `<video>` fed by `getUserMedia`, filling its box cropped
// (`object-fit: cover`), the stream's tracks stopped when the view goes away (a sheet that holds it closing), the torch and
// the zoom through the track's constraints where the device has them, and `capture` a frame of the video drawn to a canvas.
// The front camera's preview is mirrored, its photo is not. No React: it builds the element itself, and the DOM runtime
// puts it where the view is. A page with no camera (Node, a device without one, a refusal) says so through `onState`.

import { $effect } from '@oxy.so/bloom-language/dom';

/** What the runtime keeps of one camera: the element showing it and the stream feeding it. */
interface Session {
  video?: HTMLVideoElement;
  stream?: MediaStream;
  facing?: string;
}

export function cameraSession(): Session {
  return {};
}

const stop = (session: Session) => {
  for (const track of session.stream?.getTracks() ?? []) track.stop();
  session.stream = undefined;
};

export function cameraSurface(
  session: Session,
  facing: string,
  flash: string,
  torch: boolean,
  zoom: number,
  onState: (state: string) => void,
): Node {
  const doc = (globalThis as { document?: Document }).document;
  const devices = (globalThis as { navigator?: Navigator }).navigator?.mediaDevices;
  const box = doc?.createElement('div');
  // The state is told after the view is built, never while it is: a program that reads what it was told would draw the view again.
  const tell = (state: string) => queueMicrotask(() => onState(state));
  if (!doc || !box) {
    tell('unavailable');
    return doc?.createTextNode('') ?? ({} as Node);
  }
  box.className = 'bl-camera';
  const video = doc.createElement('video');
  video.autoplay = true;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.className = facing === 'front' ? 'bl-camera-video bl-camera-mirrored' : 'bl-camera-video';
  box.appendChild(video);
  session.video = video;
  session.facing = facing;
  if (!devices) {
    tell('unavailable');
    return box;
  }
  let gone = false;
  // The view going away (a sheet closing, a screen leaving, the arguments changing) stops the stream.
  $effect(
    () => () => {
      gone = true;
      stop(session);
      video.srcObject = null;
      if (session.video === video) session.video = undefined;
    },
    () => [],
  );
  stop(session);
  devices
    .getUserMedia({
      video: { facingMode: facing === 'front' ? 'user' : 'environment' },
      audio: false,
    })
    .then(async (stream) => {
      if (gone) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      session.stream = stream;
      video.srcObject = stream;
      const track = stream.getVideoTracks()[0];
      const capabilities = (track?.getCapabilities?.() ?? {}) as {
        torch?: boolean;
        zoom?: { min: number; max: number };
      };
      const advanced: Record<string, unknown>[] = [];
      if (capabilities.torch && (torch || flash === 'on')) advanced.push({ torch: true });
      if (capabilities.zoom) {
        advanced.push({
          zoom: Math.min(Math.max(zoom, capabilities.zoom.min), capabilities.zoom.max),
        });
      }
      if (advanced.length > 0)
        await track?.applyConstraints({ advanced } as MediaTrackConstraints).catch(() => {});
      await video.play().catch(() => {});
      onState('ready');
    })
    .catch((error: { name?: string }) => {
      onState(
        error?.name === 'NotAllowedError' || error?.name === 'SecurityError'
          ? 'needsPermission'
          : 'unavailable',
      );
    });
  return box;
}

/** A canvas as a JPEG blob. */
const jpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

/** The frame the video shows, as a photo (URL, name, size, MIME type) and a thumbnail 256 across at most. */
export async function cameraCapture(session: Session): Promise<string[]> {
  const video = session.video;
  const doc = (globalThis as { document?: Document }).document;
  if (!video || !doc || !session.stream || video.videoWidth === 0) return [];
  const canvas = doc.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d')?.drawImage(video, 0, 0);
  const photo = await jpeg(canvas, 0.92);
  if (!photo) return [];
  const scale = Math.min(1, 256 / Math.max(canvas.width, canvas.height));
  const small = doc.createElement('canvas');
  small.width = Math.max(1, Math.round(canvas.width * scale));
  small.height = Math.max(1, Math.round(canvas.height * scale));
  small.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height);
  const thumbnail = await jpeg(small, 0.8);
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return [
    URL.createObjectURL(photo),
    `IMG_${stamp}.jpg`,
    String(photo.size),
    'image/jpeg',
    thumbnail ? URL.createObjectURL(thumbnail) : '',
  ];
}

export function cameraRelease(session: Session): void {
  stop(session);
}
