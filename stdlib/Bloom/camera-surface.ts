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
  detachTrack?: () => void;
  facing?: string;
  /** The recording running, its chunks and when it began. */
  recorder?: MediaRecorder;
  chunks?: Blob[];
  startedAt?: number;
}

export function cameraSession(): Session {
  return {};
}

const stop = (session: Session) => {
  session.detachTrack?.();
  session.detachTrack = undefined;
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
  if (!doc || !box) {
    queueMicrotask(() => onState('unavailable'));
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
  // A replaced surface may finish requesting permission or dispose after
  // its successor has mounted. Only the current video can update this session.
  stop(session);
  session.video = video;
  session.facing = facing;
  const current = () => session.video === video;
  // The view going away (a sheet closing, a screen leaving, the arguments changing) stops the stream.
  $effect(
    () => () => {
      if (current()) cameraRelease(session);
      else video.srcObject = null;
    },
    () => [],
  );
  if (!devices?.getUserMedia) {
    queueMicrotask(() => {
      if (current()) onState('unavailable');
    });
    return box;
  }
  queueMicrotask(() => {
    if (current()) onState('starting');
  });
  devices
    .getUserMedia({
      video: { facingMode: facing === 'front' ? 'user' : 'environment' },
      audio: false,
    })
    .then(async (stream) => {
      if (!current()) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      session.stream = stream;
      const track = stream.getVideoTracks()[0];
      // Unplugging the lens or revoking access ends a track even if the
      // sheet stays up. Invalidate pending play() before it can say ready.
      const ended = () => {
        if (!current()) return;
        cameraRelease(session);
        onState('unavailable');
      };
      if (!track || track.readyState === 'ended') {
        ended();
        return;
      }
      track.addEventListener('ended', ended);
      session.detachTrack = () => track.removeEventListener('ended', ended);
      video.srcObject = stream;
      const capabilities = (track.getCapabilities?.() ?? {}) as {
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
        await track.applyConstraints({ advanced } as MediaTrackConstraints).catch(() => {});
      if (!current()) return;
      await video.play();
      if (!current()) return;
      video.setAttribute('data-playing', '');
      onState('ready');
    })
    .catch((error: { name?: string }) => {
      if (!current()) return;
      stop(session);
      video.srcObject = null;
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

/**
 * Starts recording the preview's stream (`MediaRecorder`, the video alone: the preview asks for no microphone on the web); false
 * when there is no stream, no recorder in this browser, or a recording is running.
 */
export async function cameraStartRecording(session: Session, _audio: boolean): Promise<boolean> {
  const Recorder = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
  if (!session.stream || !Recorder || session.recorder) return false;
  try {
    const recorder = new Recorder(session.stream);
    session.chunks = [];
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) session.chunks?.push(event.data);
    };
    recorder.start(250);
    session.recorder = recorder;
    session.startedAt = Date.now();
    return true;
  } catch {
    return false;
  }
}

/** Stops the recording: its URL, name, size, MIME type and length in seconds; empty when nothing was recorded. */
export async function cameraStopRecording(session: Session): Promise<string[]> {
  const recorder = session.recorder;
  if (!recorder) return [];
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.stop();
  await stopped;
  session.recorder = undefined;
  const chunks = session.chunks ?? [];
  session.chunks = undefined;
  const seconds = (Date.now() - (session.startedAt ?? Date.now())) / 1000;
  if (chunks.length === 0) return [];
  const type = recorder.mimeType || 'video/webm';
  const blob = new Blob(chunks, { type });
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const extension = type.includes('mp4') ? 'mp4' : 'webm';
  return [
    URL.createObjectURL(blob),
    `VID_${stamp}.${extension}`,
    String(blob.size),
    type,
    String(seconds),
  ];
}

export function cameraRelease(session: Session): void {
  if (session.video) {
    session.video.srcObject = null;
    session.video.removeAttribute('data-playing');
    session.video = undefined;
  }
  if (session.recorder && session.recorder.state !== 'inactive') session.recorder.stop();
  session.recorder = undefined;
  stop(session);
}
