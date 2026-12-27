/**
 * Tests of the ring for a call coming in: the host app's recorded ring, looped, with the ring
 * made in the browser as the fallback.
 */

import { startRingTone } from '@/apps/sip-phone/adapters/ring-tone';

/** A fake audio context: records the sources and tones it made. */
function fakeContext(decodes: (bytes: ArrayBuffer) => boolean) {
  const sources: { loop: boolean; started: boolean; stopped: boolean }[] = [];
  const tones: { started: boolean; stopped: boolean }[] = [];
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const context = {
    currentTime: 0,
    decodeAudioData: vi.fn(async (bytes: ArrayBuffer) => {
      if (!decodes(bytes)) throw new DOMException('Unable to decode', 'EncodingError');
      return { duration: 2 } as AudioBuffer;
    }),
    createBufferSource: () => {
      const source = { ...node(), buffer: null, loop: false, started: false, stopped: false };
      sources.push(source);
      return Object.assign(source, {
        start: () => (source.started = true),
        stop: () => (source.stopped = true),
      });
    },
    createGain: () => ({
      ...node(),
      gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    }),
    createOscillator: () => {
      const tone = { ...node(), frequency: { value: 0 }, started: false, stopped: false };
      tones.push(tone);
      return Object.assign(tone, {
        start: () => (tone.started = true),
        stop: () => (tone.stopped = true),
      });
    },
  };
  return { context: context as unknown as BaseAudioContext, sources, tones };
}

/** Serves each file as bytes that name it, or a 404 for `missing`. */
function serve(missing: readonly string[] = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (file: string) =>
      missing.includes(file)
        ? new Response(null, { status: 404 })
        : new Response(new TextEncoder().encode(file)),
    ),
  );
}

const named = (bytes: ArrayBuffer) => new TextDecoder().decode(bytes);
const destination = {} as AudioNode;

afterEach(() => vi.unstubAllGlobals());

describe('startRingTone', () => {
  it('loops the first file the browser decodes, and stops it when told', async () => {
    serve();
    const { context, sources, tones } = fakeContext((bytes) => named(bytes).endsWith('.m4a'));
    const stop = startRingTone(context, destination, ['/ring.ogg', '/ring.m4a']);
    await vi.waitFor(() => expect(sources).toHaveLength(1));
    expect(sources[0]).toMatchObject({ loop: true, started: true });
    expect(tones).toHaveLength(0);
    stop();
    expect(sources[0]?.stopped).toBe(true);
  });

  it('skips a file that is not there', async () => {
    serve(['/ring.ogg']);
    const { context, sources } = fakeContext(() => true);
    startRingTone(context, destination, ['/ring.ogg', '/ring.m4a']);
    await vi.waitFor(() => expect(sources).toHaveLength(1));
    expect(context.decodeAudioData).toHaveBeenCalledTimes(1);
  });

  it('rings the made ring when no file decodes', async () => {
    serve();
    const { context, sources, tones } = fakeContext(() => false);
    const stop = startRingTone(context, destination, ['/ring.ogg']);
    await vi.waitFor(() => expect(tones).toHaveLength(2));
    expect(sources).toHaveLength(0);
    stop();
    expect(tones.every((tone) => tone.stopped)).toBe(true);
  });

  it('rings the made ring at once without files', () => {
    const { context, tones } = fakeContext(() => true);
    startRingTone(context, destination, []);
    expect(tones).toHaveLength(2);
  });

  it('starts nothing once stopped before the file loaded', async () => {
    serve();
    const { context, sources } = fakeContext(() => true);
    startRingTone(context, destination, ['/ring.ogg'])();
    await new Promise((done) => setTimeout(done, 10));
    expect(sources).toHaveLength(0);
  });
});
