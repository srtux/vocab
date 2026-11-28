import {base64ToBytes, bytesToBase64} from './encoding.ts';

export {base64ToBytes, bytesToBase64} from './encoding.ts';

/**
 * Synthesized sound effects (Web Audio API, zero audio asset files) plus the
 * bidirectional 16 kHz mic capture / 24 kHz PCM playback engine for Gemini Live.
 */

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export class SoundEffects {
  enabled = true;
  private ctx: AudioContext | null = null;

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;
    try {
      const Ctor = getAudioContextCtor();
      if (!Ctor) return null;
      if (!this.ctx) this.ctx = new Ctor();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType = 'triangle',
    vol = 0.14,
    delay = 0,
    slideTo: number | null = null,
  ): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  click(): void {
    this.tone(520, 0.045, 'sine', 0.07, 0, 620);
  }

  reveal(): void {
    this.tone(360, 0.09, 'triangle', 0.1, 0, 540);
    this.tone(540, 0.09, 'triangle', 0.08, 0.05, 680);
  }

  correct(streak = 1): void {
    const boost = Math.min(streak - 1, 8) * 35;
    this.tone(523.25 + boost, 0.11, 'triangle', 0.14, 0);
    this.tone(659.25 + boost, 0.13, 'triangle', 0.14, 0.07);
    this.tone(783.99 + boost, 0.18, 'sine', 0.13, 0.14);
  }

  wrong(): void {
    this.tone(240, 0.14, 'sawtooth', 0.08, 0, 180);
    this.tone(175, 0.2, 'triangle', 0.1, 0.09, 130);
  }

  fanfare(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.22, 'triangle', 0.15, i * 0.085);
    });
  }

  /** Closes the Web Audio context when shutting down the page. */
  dispose(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'closed') {
        void this.ctx.close().catch(() => {});
      }
      this.ctx = null;
    }
  }
}

/** Converts float32 audio samples [-1, 1] into little-endian 16-bit PCM bytes. */
export function float32ToPcm16Bytes(samples: Float32Array): Uint8Array {
  const buf = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

/** Downsamples mono float32 audio from `sourceRate` to `targetRate` via linear interpolation. */
export function downsampleMono(
  input: Float32Array,
  sourceRate: number,
  targetRate: number,
): Float32Array {
  if (sourceRate === targetRate || input.length === 0) return input;
  const ratio = sourceRate / targetRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * ratio;
    const lo = Math.floor(srcIdx);
    const hi = Math.min(lo + 1, input.length - 1);
    const frac = srcIdx - lo;
    out[i] = input[lo] * (1 - frac) + input[hi] * frac;
  }
  return out;
}

/** Parses sample rate from a MIME string like `audio/pcm;rate=24000`, defaulting to 24000. */
export function parsePcmSampleRate(
  mimeType?: string,
  fallback = 24000,
): number {
  if (!mimeType) return fallback;
  const match = mimeType.match(/rate=(\d+)/i);
  if (!match) return fallback;
  const rate = Number(match[1]);
  return Number.isFinite(rate) && rate >= 8000 && rate <= 96000
    ? rate
    : fallback;
}

const CAPTURE_WORKLET_SOURCE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buf = new Float32Array(2048);
    this._offset = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    let read = 0;
    while (read < channel.length) {
      const take = Math.min(channel.length - read, this._buf.length - this._offset);
      this._buf.set(channel.subarray(read, read + take), this._offset);
      this._offset += take;
      read += take;
      if (this._offset >= this._buf.length) {
        const copy = this._buf.slice();
        this.port.postMessage(copy, [copy.buffer]);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
`;

export interface LiveAudioOptions {
  onPcmChunk: (base64Pcm16k: string) => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

/**
 * Handles bidirectional voice I/O for a Gemini Live session:
 * - Captures microphone audio and emits 16 kHz mono PCM16 chunks.
 * - Plays back 24 kHz mono PCM16 audio chunks seamlessly with immediate barge-in stop.
 */
export class LiveAudioEngine {
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sinkGain: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextPlayTime = 0;
  private muted = false;
  private micGeneration = 0;
  private readonly onPcmChunk: (base64Pcm16k: string) => void;
  private readonly onSpeakingChange?: (speaking: boolean) => void;

  constructor(options: LiveAudioOptions) {
    this.onPcmChunk = options.onPcmChunk;
    this.onSpeakingChange = options.onSpeakingChange;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.mediaStream) {
      for (const track of this.mediaStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  async startMicrophone(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Microphone capture is unavailable in this browser context (requires HTTPS or localhost).',
      );
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      throw new Error('Web Audio API is unavailable in this browser.');
    }

    // stop() and every newer startMicrophone() bump the generation, so after each await this call
    // can tell that it was superseded and must hand back whatever it acquired in the meantime.
    const generation = ++this.micGeneration;
    const superseded = (): boolean => generation !== this.micGeneration;

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (superseded()) {
      // stop() ran while the permission prompt was open: release the microphone right away.
      this.releaseCapture(stream, null);
      return;
    }
    this.mediaStream = stream;

    const ctx = new Ctor({sampleRate: 16000});
    this.captureCtx = ctx;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      if (!ctx.audioWorklet) {
        throw new Error(
          'AudioWorklet is unavailable in this browser context (requires HTTPS or localhost).',
        );
      }

      const workletBlob = new Blob([CAPTURE_WORKLET_SOURCE], {
        type: 'application/javascript',
      });
      const workletUrl = URL.createObjectURL(workletBlob);
      try {
        await ctx.audioWorklet.addModule(workletUrl);
      } finally {
        URL.revokeObjectURL(workletUrl);
      }
    } catch (err) {
      this.releaseCapture(stream, ctx);
      if (superseded()) return;
      throw err;
    }
    if (superseded()) {
      this.releaseCapture(stream, ctx);
      return;
    }

    const source = ctx.createMediaStreamSource(stream);
    const worklet = new AudioWorkletNode(ctx, 'pcm-capture-processor');
    // Connect through a zero-gain sink so Chrome keeps processing the graph without echo.
    const sink = ctx.createGain();
    sink.gain.value = 0;

    worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (this.muted) return;
      const samples = event.data;
      if (!(samples instanceof Float32Array) || samples.length === 0) return;
      const resampled = downsampleMono(samples, ctx.sampleRate, 16000);
      const pcmBytes = float32ToPcm16Bytes(resampled);
      this.onPcmChunk(bytesToBase64(pcmBytes));
    };

    source.connect(worklet);
    worklet.connect(sink);
    sink.connect(ctx.destination);

    this.sourceNode = source;
    this.workletNode = worklet;
    this.sinkGain = sink;
  }

  /**
   * Synchronously creates and resumes the playback AudioContext inside a user gesture
   * (e.g. clicking "Start talking" or sending a message) so browser autoplay policy
   * does not silence incoming Gemini Live audio chunks.
   */
  preparePlayback(sampleRate = 24000): void {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    if (!this.playbackCtx || this.playbackCtx.state === 'closed') {
      try {
        this.playbackCtx = new Ctor({sampleRate});
      } catch {
        this.playbackCtx = new Ctor();
      }
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
    if (this.playbackCtx.state === 'suspended') {
      void this.playbackCtx.resume().catch(() => {});
    }
  }

  playPcmChunk(base64Data: string, mimeType?: string): void {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    const sampleRate = parsePcmSampleRate(mimeType, 24000);

    if (!this.playbackCtx || this.playbackCtx.state === 'closed') {
      try {
        this.playbackCtx = new Ctor({sampleRate});
      } catch {
        this.playbackCtx = new Ctor();
      }
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
    const ctx = this.playbackCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const bytes = base64ToBytes(base64Data);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount === 0) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
    const audioBuf = ctx.createBuffer(1, sampleCount, sampleRate);
    const channel = audioBuf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      channel[i] = view.getInt16(i * 2, true) / 32768;
    }

    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.015, this.nextPlayTime);
    this.nextPlayTime = startAt + audioBuf.duration;

    const wasEmpty = this.activeSources.size === 0;
    this.activeSources.add(src);
    if (wasEmpty) this.onSpeakingChange?.(true);

    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0) {
        this.onSpeakingChange?.(false);
      }
    };
    src.start(startAt);
  }

  /** Immediately flushes queued/playing model audio (used on user barge-in). */
  interruptPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    const wasSpeaking = this.activeSources.size > 0;
    this.activeSources.clear();
    if (this.playbackCtx) {
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
    if (wasSpeaking) this.onSpeakingChange?.(false);
  }

  /** Stops a capture stream/context owned by one startMicrophone() call and forgets them if still current. */
  private releaseCapture(stream: MediaStream, ctx: AudioContext | null): void {
    for (const track of stream.getTracks()) {
      track.stop();
    }
    if (this.mediaStream === stream) this.mediaStream = null;
    if (ctx) {
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
      if (this.captureCtx === ctx) this.captureCtx = null;
    }
  }

  stop(): void {
    // Invalidate any startMicrophone() call that is still awaiting the browser.
    this.micGeneration += 1;
    this.interruptPlayback();
    try {
      this.workletNode?.port.close();
      this.workletNode?.disconnect();
      this.sourceNode?.disconnect();
      this.sinkGain?.disconnect();
    } catch {
      // Ignore disconnect errors on shutdown.
    }
    this.workletNode = null;
    this.sourceNode = null;
    this.sinkGain = null;

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.captureCtx) {
      void this.captureCtx.close().catch(() => {});
      this.captureCtx = null;
    }
    if (this.playbackCtx) {
      void this.playbackCtx.close().catch(() => {});
      this.playbackCtx = null;
    }
    this.muted = false;
  }
}
