/**
 * Both ends of a browser call's audio. The caller's side replaces what the microphone hears with
 * audio the test plays; the other side measures what arrives with the browser's own FFT
 * (`AnalyserNode`).
 *
 * @packageDocumentation
 */

import { expect } from '@playwright/test';
import type { JSHandle, Page } from '@playwright/test';

/** What the tests add to the page before the site's own code runs. */
interface CallAudioWindow extends Window {
  /** The stand-in microphone: what is connected here is what the caller sends. */
  testMicrophone?: MediaStreamAudioDestinationNode;
  /** The page's peer connections, to see which path the audio took. */
  testConnections?: RTCPeerConnection[];
}

/**
 * Prepares the page's audio. Call it before opening the page.
 *
 * The page still asks for a microphone and gets the browser's fake one, so the permission step is
 * real. Only its sound is replaced: Firefox's fake microphone can't play a file, and Chromium's
 * plays one from the moment it opens, while the caller here has to wait for the menu to finish.
 *
 * @param page - The page that will call.
 */
export async function installCallAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scope: CallAudioWindow = window;
    const { mediaDevices } = navigator;
    const realGetUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
    mediaDevices.getUserMedia = async (constraints) => {
      const real = await realGetUserMedia(constraints);
      for (const track of real.getTracks()) track.stop();
      const context = new AudioContext();
      scope.testMicrophone = context.createMediaStreamDestination();
      // A real microphone never stops sending, even in a silent room. Without a source the
      // stand-in would, and the browser sends dial pad keys only along with audio.
      const silence = new ConstantSourceNode(context, { offset: 0 });
      silence.connect(scope.testMicrophone);
      silence.start();
      return scope.testMicrophone.stream;
    };

    const connections: RTCPeerConnection[] = [];
    scope.testConnections = connections;
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(configuration?: RTCConfiguration) {
        super(configuration);
        connections.push(this);
      }
    };
  });
}

/**
 * Plays a WAV file into the call and waits until it ends.
 *
 * @param page - The calling page.
 * @param wav - What the caller says.
 */
export async function playToCall(page: Page, wav: Buffer): Promise<void> {
  await page.evaluate(async (base64) => {
    const microphone = (window as CallAudioWindow).testMicrophone;
    if (microphone === undefined) throw new Error('the page never asked for the microphone');
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const source = microphone.context.createBufferSource();
    source.buffer = await microphone.context.decodeAudioData(bytes.buffer);
    source.connect(microphone);
    await new Promise((resolve) => {
      source.onended = resolve;
      source.start();
    });
  }, wav.toString('base64'));
}

/**
 * Runs `during` while a steady tone plays into the call.
 *
 * @param page - The calling page.
 * @param hertz - The tone's frequency.
 * @param during - What to do while it plays.
 */
export async function whileToneToCall(
  page: Page,
  hertz: number,
  during: () => Promise<void>,
): Promise<void> {
  const tone = await page.evaluateHandle((frequency) => {
    const microphone = (window as CallAudioWindow).testMicrophone;
    if (microphone === undefined) throw new Error('the page never asked for the microphone');
    const { context } = microphone;
    const oscillator = new OscillatorNode(context as AudioContext, { frequency });
    oscillator.connect(new GainNode(context, { gain: 0.5 })).connect(microphone);
    oscillator.start();
    return oscillator;
  }, hertz);
  try {
    await during();
  } finally {
    await tone.evaluate((oscillator) => oscillator.stop());
    await tone.dispose();
  }
}

/**
 * The kinds of address the call's audio is using, from WebRTC's own statistics.
 *
 * @param page - The calling page.
 * @returns The local candidate type of each connected pair in use; `['relay']` through the TURN
 * relay.
 */
export async function audioPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const types: string[] = [];
    for (const connection of (window as CallAudioWindow).testConnections ?? []) {
      const reports = new Map<string, Record<string, unknown>>();
      (await connection.getStats()).forEach((report: { id: string }) =>
        reports.set(report.id, { ...report }),
      );
      for (const report of reports.values()) {
        if (report.type !== 'candidate-pair' || report.nominated !== true) continue;
        if (report.state !== 'succeeded') continue;
        types.push(String(reports.get(String(report.localCandidateId))?.candidateType));
      }
    }
    return types;
  });
}

/** What the page-side meter offers; see {@link CallListener}. */
interface Meter {
  /** The loudest frequency right now, in hertz, or 0 when it is quiet. */
  readonly peak: () => number;
  /** Forgets what was heard so far. */
  readonly reset: () => void;
  /** Whether something was heard since the last reset. */
  readonly heard: () => boolean;
  /** Milliseconds since something was last heard. */
  readonly quietFor: () => number;
}

/** A pause this long means a prompt is over: longer than Piper pauses between sentences. */
const promptGapMs = 1000;

/** Longer than any of the IVR's prompts. */
const promptTimeoutMs = 30_000;

/** Listens to what the phone plays, by its frequency spectrum. */
export class CallListener {
  private constructor(private readonly meter: JSHandle<Meter>) {}

  /**
   * Starts listening to the call the phone is on. The call has to be answered.
   *
   * @param page - The calling page.
   */
  static async start(page: Page): Promise<CallListener> {
    // A CSS selector, because the phone's audio element is hidden and has no role: its buttons
    // and slider are its controls.
    const phoneAudio = page.locator('audio');
    await expect
      .poll(() => phoneAudio.evaluate((audio: HTMLAudioElement) => audio.srcObject !== null))
      .toBe(true);
    const meter = await phoneAudio.evaluateHandle((audio: HTMLAudioElement): Meter => {
      const context = new AudioContext();
      const analyser = new AnalyserNode(context, { fftSize: 4096, smoothingTimeConstant: 0 });
      context.createMediaStreamSource(audio.srcObject as MediaStream).connect(analyser);
      const bins = new Float32Array(analyser.frequencyBinCount);
      // Speech peaks around -30 dB here and silence is far below this.
      const quietBelowDb = -60;
      const peak = () => {
        analyser.getFloatFrequencyData(bins);
        let loudest = 0;
        bins.forEach((level, bin) => {
          if (level > (bins[loudest] ?? -Infinity)) loudest = bin;
        });
        if ((bins[loudest] ?? -Infinity) < quietBelowDb) return 0;
        return (loudest * context.sampleRate) / analyser.fftSize;
      };
      let lastHeard: number | undefined;
      setInterval(() => {
        if (peak() > 0) lastHeard = performance.now();
      }, 50);
      return {
        peak,
        reset: () => {
          lastHeard = undefined;
        },
        heard: () => lastHeard !== undefined,
        quietFor: () => performance.now() - (lastHeard ?? performance.now()),
      };
    });
    return new CallListener(meter);
  }

  /** Waits until the IVR has said something and then stopped, so it is the caller's turn. */
  async promptToEnd(): Promise<void> {
    await expect
      .poll(() => this.meter.evaluate((meter) => meter.heard()), {
        message: 'the browser hears the IVR',
        timeout: promptTimeoutMs,
      })
      .toBe(true);
    await expect
      .poll(() => this.meter.evaluate((meter) => meter.quietFor()), {
        message: 'the IVR finishes its prompt',
        intervals: [100],
        timeout: promptTimeoutMs,
      })
      .toBeGreaterThan(promptGapMs);
    await this.meter.evaluate((meter) => meter.reset());
  }

  /**
   * Checks that a tone is the loudest thing arriving, by the FFT of the received audio.
   *
   * @param hertz - The tone's frequency.
   */
  async expectTone(hertz: number): Promise<void> {
    await expect
      .poll(async () => Math.abs((await this.meter.evaluate((meter) => meter.peak())) - hertz), {
        message: `the browser hears ${hertz} Hz`,
        intervals: [100],
        timeout: 10_000,
      })
      // Two FFT bins at 48 kHz.
      .toBeLessThan(24);
  }
}
