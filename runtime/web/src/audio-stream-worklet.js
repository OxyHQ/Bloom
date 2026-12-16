// `AudioStream`'s two AudioWorklet processors (`audio-stream.ts`, AudioStream.bloom): the microphone made into PCM16 frames at the
// stream's rate, and the stream's audio played from a jitter buffer. Plain JavaScript with no imports, as a worklet module runs in the
// AudioWorkletGlobalScope (`sampleRate`, `currentTime`, `registerProcessor`). The build serves it from the app's own origin
// (`bloom-audio-stream.js`), never a `blob:` URL, so a page whose policy allows only its own scripts loads it. Every number arrives in
// `processorOptions`, so the file stays the same while the stream's settings change.

/**
 * The microphone: each render quantum (128 samples at the context's rate) resampled to `streamSampleRate` by linear interpolation
 * across quanta, and each `frameSamples` samples posted as one PCM16 frame (its `ArrayBuffer`, transferred). A context at the stream's
 * own rate copies the samples as they are.
 */
class BloomAudioCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { streamSampleRate, frameSamples } = options.processorOptions;
    this.step = sampleRate / streamSampleRate;
    this.frameSamples = frameSamples;
    this.frame = new Int16Array(frameSamples);
    this.filled = 0;
    // Where the next output sample falls, in input samples from the start of the current quantum (-1 is the last quantum's last sample).
    this.at = 0;
    this.previous = 0;
  }

  push(sample) {
    const s = Math.min(1, Math.max(-1, sample));
    this.frame[this.filled++] = s < 0 ? s * 0x8000 : s * 0x7fff;
    if (this.filled === this.frameSamples) {
      const done = this.frame;
      this.port.postMessage(done.buffer, [done.buffer]);
      this.frame = new Int16Array(this.frameSamples);
      this.filled = 0;
    }
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input || input.length === 0) return true;
    const n = input.length;
    while (this.at <= n - 1) {
      const i = Math.floor(this.at);
      const f = this.at - i;
      const a = i < 0 ? this.previous : input[i];
      const b = i + 1 < n ? input[i + 1] : a;
      this.push(f === 0 ? a : a + (b - a) * f);
      this.at += this.step;
    }
    this.at -= n;
    this.previous = input[n - 1];
    return true;
  }
}

/**
 * The speaker: chunks of `streamSampleRate` floats, each of an item (an answer, a sentence: the app's name for it), played in order at the
 * context's rate. A burst waits until `prebufferMs` of it is queued, or until nothing more has come for `prebufferIdleMs`, so the network's
 * jitter does not stutter it; a queue that runs dry says `idle` and waits for the next burst the same way.
 *
 * Messages in: `chunk` (`itemId`, `samples`), `flush` (everything queued dropped at once, answered by `flushed` with how much of the item
 * playing was heard), `hold` (silence without consuming, while the stream is interrupted) and `gain` (ducked under another sound).
 * Messages out: `started` (the first sample of an item is playing), `progress` (about 20 times a second: the item, how much of it was
 * played, and the RMS of what was played since the last one), `idle` and `flushed`.
 */
class BloomAudioPlayback extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { streamSampleRate, prebufferMs, prebufferIdleMs } = options.processorOptions;
    this.streamSampleRate = streamSampleRate;
    this.prebuffer = (streamSampleRate * prebufferMs) / 1000;
    this.idleSeconds = prebufferIdleMs / 1000;
    this.step = streamSampleRate / sampleRate;
    this.queue = [];
    this.queued = 0;
    // Where the next output sample falls in the head chunk, in stream samples.
    this.at = 0;
    this.buffering = true;
    this.lastChunkAt = 0;
    this.item = null;
    this.played = 0;
    this.held = false;
    this.gain = 1;
    this.sinceReport = 0;
    this.sumSquares = 0;
    this.count = 0;
    this.port.onmessage = (event) => this.receive(event.data);
  }

  receive(message) {
    switch (message.type) {
      case 'chunk':
        if (message.samples.length === 0) return;
        this.queue.push({ itemId: message.itemId, samples: message.samples });
        this.queued += message.samples.length;
        this.lastChunkAt = currentTime;
        return;
      case 'flush':
        this.port.postMessage({
          type: 'flushed',
          itemId: this.item,
          playedMs: this.item === null ? null : this.playedMs(),
        });
        this.queue = [];
        this.queued = 0;
        this.at = 0;
        this.buffering = true;
        this.item = null;
        this.played = 0;
        this.sumSquares = 0;
        this.count = 0;
        return;
      case 'hold':
        this.held = message.on === true;
        return;
      case 'gain':
        this.gain = message.gain;
    }
  }

  playedMs() {
    return (this.played / this.streamSampleRate) * 1000;
  }

  report(force) {
    if (!force && this.sinceReport < sampleRate / 20) return;
    const rms = this.count === 0 ? 0 : Math.sqrt(this.sumSquares / this.count);
    this.port.postMessage({ type: 'progress', itemId: this.item, playedMs: this.playedMs(), rms });
    this.sinceReport = 0;
    this.sumSquares = 0;
    this.count = 0;
  }

  silence(outputs) {
    for (const channel of outputs[0]) channel.fill(0);
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;
    if (this.held) {
      this.silence(outputs);
      return true;
    }
    if (this.buffering) {
      const ready =
        this.queued >= this.prebuffer ||
        (this.queued > 0 && currentTime - this.lastChunkAt >= this.idleSeconds);
      if (!ready) {
        this.silence(outputs);
        return true;
      }
      this.buffering = false;
    }
    for (let k = 0; k < out.length; k++) {
      const head = this.queue[0];
      if (!head) {
        out[k] = 0;
        if (!this.buffering) {
          this.buffering = true;
          this.report(true);
          this.port.postMessage({ type: 'idle' });
        }
        continue;
      }
      if (head.itemId !== this.item) {
        this.item = head.itemId;
        this.played = 0;
        this.port.postMessage({ type: 'started', itemId: head.itemId });
      }
      const i = Math.floor(this.at);
      const f = this.at - i;
      const a = head.samples[i];
      const b =
        i + 1 < head.samples.length ? head.samples[i + 1] : (this.queue[1]?.samples[0] ?? a);
      const s = (f === 0 ? a : a + (b - a) * f) * this.gain;
      out[k] = s;
      this.sumSquares += s * s;
      this.count++;
      this.at += this.step;
      // Whole samples passed: counted as played, and a chunk used up gives way to the next, the fraction carried over.
      const whole = Math.floor(this.at);
      if (whole > 0) {
        let left = whole;
        while (left > 0 && this.queue.length > 0) {
          const chunk = this.queue[0];
          const take = Math.min(left, chunk.samples.length);
          if (chunk.itemId === this.item) this.played += take;
          this.queued -= take;
          left -= take;
          if (take === chunk.samples.length) this.queue.shift();
          else chunk.samples = chunk.samples.subarray(take);
        }
        this.at -= whole;
      }
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    this.sinceReport += out.length;
    this.report(false);
    return true;
  }
}

registerProcessor('bloom-audio-capture', BloomAudioCapture);
registerProcessor('bloom-audio-playback', BloomAudioPlayback);
