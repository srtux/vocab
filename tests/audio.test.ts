import {describe, expect, it} from 'vitest';
import {
  downsampleMono,
  float32ToPcm16Bytes,
  LiveAudioEngine,
  parsePcmSampleRate,
} from '../src/audio.ts';
import {base64ToBytes, bytesToBase64} from '../src/encoding.ts';

describe('audio PCM helpers and LiveAudioEngine lifecycle', () => {
  it('converts PCM16 bytes through base64 and parses MIME sample rates', () => {
    const pcm = float32ToPcm16Bytes(new Float32Array([0, 0.5, -0.5, 1, -1]));
    const roundTrip = base64ToBytes(bytesToBase64(pcm));

    expect(roundTrip.length).toBe(10);
    expect(downsampleMono(new Float32Array(480), 48000, 16000).length).toBe(
      160,
    );
    expect(parsePcmSampleRate('audio/pcm;rate=24000')).toBe(24000);
    expect(parsePcmSampleRate('audio/pcm;rate=16000')).toBe(16000);
    expect(parsePcmSampleRate(undefined, 24000)).toBe(24000);

    // URL-safe base64 without padding (used by some Live API chunks) decodes identically.
    const urlSafe = bytesToBase64(pcm)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(base64ToBytes(urlSafe)).toEqual(pcm);
  });

  it('unlocks and resumes playback AudioContext synchronously via preparePlayback()', () => {
    let createdRate: number | undefined;
    let resumeCalls = 0;
    const prevWindowDesc = Object.getOwnPropertyDescriptor(
      globalThis,
      'window',
    );

    class FakePlaybackAudioContext {
      state: AudioContextState = 'suspended';
      currentTime = 0;
      constructor(opts?: AudioContextOptions) {
        createdRate = opts?.sampleRate;
      }
      resume(): Promise<void> {
        resumeCalls += 1;
        this.state = 'running';
        return Promise.resolve();
      }
      close(): Promise<void> {
        this.state = 'closed';
        return Promise.resolve();
      }
    }

    Object.defineProperty(globalThis, 'window', {
      value: {AudioContext: FakePlaybackAudioContext},
      configurable: true,
      writable: true,
    });

    try {
      const engine = new LiveAudioEngine({onPcmChunk: () => {}});
      engine.preparePlayback(24000);
      expect(createdRate).toBe(24000);
      expect(resumeCalls).toBe(1);
      engine.stop();
    } finally {
      if (prevWindowDesc) {
        Object.defineProperty(globalThis, 'window', prevWindowDesc);
      } else {
        delete (globalThis as Record<string, unknown>).window;
      }
    }
  });

  it('stops a late getUserMedia stream immediately if stop() ran while waiting', async () => {
    let trackStops = 0;
    let resolveGum: ((stream: MediaStream) => void) | undefined;
    const fakeStream = {
      getTracks: () => [
        {
          stop: () => {
            trackStops += 1;
          },
        },
      ],
      getAudioTracks: () => [],
    } as unknown as MediaStream;

    const prevNavDesc = Object.getOwnPropertyDescriptor(
      globalThis,
      'navigator',
    );
    const prevAudioDesc = Object.getOwnPropertyDescriptor(
      globalThis,
      'AudioContext',
    );
    const prevWindowDesc = Object.getOwnPropertyDescriptor(
      globalThis,
      'window',
    );
    const fakeCtor = class {};
    const restoreProp = (
      name: string,
      desc: PropertyDescriptor | undefined,
    ) => {
      if (desc) Object.defineProperty(globalThis, name, desc);
      else delete (globalThis as Record<string, unknown>)[name];
    };
    Object.defineProperty(globalThis, 'window', {
      value: {AudioContext: fakeCtor},
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'AudioContext', {
      value: fakeCtor,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        mediaDevices: {
          getUserMedia: () =>
            new Promise<MediaStream>((res) => {
              resolveGum = res;
            }),
        },
      },
      configurable: true,
      writable: true,
    });

    try {
      const engine = new LiveAudioEngine({onPcmChunk: () => {}});
      const pending = engine.startMicrophone();
      engine.stop();
      resolveGum?.(fakeStream);
      await pending;

      expect(trackStops).toBe(1);
    } finally {
      restoreProp('navigator', prevNavDesc);
      restoreProp('AudioContext', prevAudioDesc);
      restoreProp('window', prevWindowDesc);
    }
  });
});
