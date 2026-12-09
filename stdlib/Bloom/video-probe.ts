// `VideoProbe` (Media.bloom) on the web: a detached `<video>` that loads only the file's metadata (`preload="metadata"`, muted, never
// drawn), whose `videoWidth` and `videoHeight` are the frame as it plays (the browser applies the file's rotation) and `duration` its
// length. No React.

/** `[width, height, duration]` of the video at `url`, or `[]` when it cannot be read within `timeoutMs`. */
export function videoMetadata(url: string, timeoutMs: number): Promise<number[]> {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc) return Promise.resolve([]);
  return new Promise<number[]>((resolve) => {
    const video = doc.createElement('video');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = (values: number[]) => {
      if (timer !== undefined) clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      resolve(values);
    };
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () =>
      done([
        video.videoWidth,
        video.videoHeight,
        Number.isFinite(video.duration) ? video.duration : 0,
      ]);
    video.onerror = () => done([]);
    if (timeoutMs > 0) timer = setTimeout(() => done([]), timeoutMs);
    video.src = url;
  });
}
