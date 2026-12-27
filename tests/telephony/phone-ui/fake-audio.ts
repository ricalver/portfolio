/**
 * A fake Web Audio `AudioContext` for tests, which jsdom lacks: its analyser reports whatever
 * level the test sets.
 *
 * @packageDocumentation
 */

/** The parts of a `MediaStreamAudioSourceNode` the level hook uses. */
export interface FakeSource {
  /** Feeds the source into an analyser. */
  connect(): void;
  /** Stops feeding it. */
  disconnect(): void;
}

/** The parts of an `AnalyserNode` the level hook uses. */
export interface FakeAnalyser {
  /** Samples per read. */
  fftSize: number;
  /** Fills `samples` with the current waveform. */
  getFloatTimeDomainData(samples: Float32Array): void;
}

/** A fake `AudioContext` whose analysers read {@link FakeAudioContext.amplitude}. */
export class FakeAudioContext {
  /** The peak of the square wave every analyser reads, from 0 (silence) to 1 (full scale). */
  static amplitude = 0;
  /** Every context made, in order. */
  static readonly made: FakeAudioContext[] = [];
  /** The streams given to `createMediaStreamSource`. */
  readonly sources: MediaStream[] = [];
  /** True once `close` was called. */
  closed = false;
  /** The frequency of every oscillator started, such as a key's two tones. */
  readonly tones: number[] = [];
  /** The frequency of every oscillator stopped. */
  readonly stopped: number[] = [];
  /** The clock, which stays still. */
  readonly currentTime = 0;
  /** Where sound goes out. */
  readonly destination = {};

  constructor() {
    FakeAudioContext.made.push(this);
  }

  /**
   * Starts reading a stream.
   *
   * @param stream - The stream to read.
   * @returns A source that connects to an analyser.
   */
  createMediaStreamSource(stream: MediaStream): FakeSource {
    this.sources.push(stream);
    return { connect: () => undefined, disconnect: () => undefined };
  }

  /** @returns A gain node that takes any level and connects anywhere. */
  createGain() {
    return {
      gain: { value: 1, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined },
      connect: () => undefined,
      disconnect: () => undefined,
    };
  }

  /** @returns An oscillator whose frequency is noted in {@link FakeAudioContext.tones} as it starts. */
  createOscillator() {
    const { tones, stopped } = this;
    return {
      frequency: { value: 0 },
      connect: () => undefined,
      start() {
        tones.push(this.frequency.value);
      },
      stop() {
        stopped.push(this.frequency.value);
      },
    };
  }

  /** @returns An analyser whose samples alternate between plus and minus the amplitude. */
  createAnalyser(): FakeAnalyser {
    return {
      fftSize: 2048,
      getFloatTimeDomainData(samples: Float32Array) {
        samples.forEach((_, index) => {
          samples[index] =
            index % 2 === 0 ? FakeAudioContext.amplitude : -FakeAudioContext.amplitude;
        });
      },
    };
  }

  /** Stops the context. */
  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }

  /** Forgets every context and goes back to silence. */
  static reset(): void {
    FakeAudioContext.amplitude = 0;
    FakeAudioContext.made.length = 0;
  }
}
