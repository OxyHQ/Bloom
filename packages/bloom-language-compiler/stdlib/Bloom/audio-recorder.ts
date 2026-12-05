// `AudioRecorder` (Audio.bloom) on the web: `getUserMedia` and `MediaRecorder` (Opus in WebM; Safari's `audio/mp4`), the voice's level read from an
// `AnalyserNode` about 25 times a second (dBFS over a -60 floor, 0 to 1). Pure: no React. The clip is a `blob:` URL the app releases when it is done.

interface Session {
  maxDurationMs: number;
  stream?: MediaStream;
  recorder?: MediaRecorder;
  context?: AudioContext;
  timer?: ReturnType<typeof setInterval>;
  limit?: ReturnType<typeof setTimeout>;
  chunks: Blob[];
  startedAt: number;
}

export function recorderSession(maxDurationMs: number): Session {
  return { maxDurationMs, chunks: [], startedAt: 0 };
}

/** 0 to 1 from samples (−1 to 1): the RMS as dBFS over a −60 floor. */
export function levelOfSamples(samples: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  if (rms <= 0) return 0;
  return Math.min(1, Math.max(0, (20 * Math.log10(rms) + 60) / 60));
}

const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];

const teardown = (session: Session) => {
  if (session.timer !== undefined) clearInterval(session.timer);
  if (session.limit !== undefined) clearTimeout(session.limit);
  session.timer = session.limit = undefined;
  for (const track of session.stream?.getTracks() ?? []) track.stop();
  session.stream = undefined;
  void session.context?.close?.();
  session.context = undefined;
};

export async function recorderStart(
  session: Session,
  onLevel: (level: number) => void,
): Promise<void> {
  const g = globalThis as {
    navigator?: Navigator;
    MediaRecorder?: typeof MediaRecorder;
    AudioContext?: typeof AudioContext;
  };
  const devices = g.navigator?.mediaDevices;
  if (!devices?.getUserMedia || !g.MediaRecorder) throw new Error('Bloom: no microphone here');
  teardown(session);
  const stream = await devices.getUserMedia({ audio: true });
  const mimeType = TYPES.find((type) => g.MediaRecorder?.isTypeSupported?.(type));
  const recorder = new g.MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  session.stream = stream;
  session.recorder = recorder;
  session.chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) session.chunks.push(event.data);
  };
  if (g.AudioContext) {
    const context = new g.AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    session.context = context;
    session.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      onLevel(levelOfSamples(samples));
    }, 40);
  }
  recorder.start();
  session.startedAt = Date.now();
  if (session.maxDurationMs > 0)
    session.limit = setTimeout(
      () => session.recorder?.state === 'recording' && session.recorder.stop(),
      session.maxDurationMs,
    );
}

/** The clip: its URL, name, size, MIME type and duration in milliseconds. */
export async function recorderStop(session: Session): Promise<string[]> {
  const recorder = session.recorder;
  if (!recorder) throw new Error('not recording');
  const duration = Date.now() - session.startedAt;
  const ended = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  if (recorder.state !== 'inactive') recorder.stop();
  await ended;
  const type = (recorder.mimeType || 'audio/webm').split(';')[0]!;
  session.recorder = undefined;
  teardown(session);
  const blob = new Blob(session.chunks, { type });
  session.chunks = [];
  if (blob.size === 0) throw new Error('nothing was recorded');
  const extension = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm';
  return [
    URL.createObjectURL(blob),
    `recording.${extension}`,
    String(blob.size),
    type,
    String(duration),
  ];
}

export function recorderCancel(session: Session): void {
  const recorder = session.recorder;
  session.recorder = undefined;
  if (recorder && recorder.state !== 'inactive') {
    recorder.onstop = null;
    recorder.stop();
  }
  teardown(session);
  session.chunks = [];
}
