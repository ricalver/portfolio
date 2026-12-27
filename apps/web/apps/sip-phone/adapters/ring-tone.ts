/**
 * The phone's ring for a call coming in, such as the call return app's callback: a recorded
 * ring the host app supplies, looped, or else one made in the browser, North America's ring,
 * 440 and 480 Hz together, two seconds on and four off (ANSI T1.401). That one sounds like a
 * call going out, so it is only the fallback.
 *
 * @packageDocumentation
 */

/** The ring's two frequencies, in hertz. */
export const ringFrequencies = [440, 480] as const;

/** How long each ring sounds, in seconds. */
export const ringOnSeconds = 2;

/** The quiet between rings, in seconds. */
export const ringOffSeconds = 4;

/** Each frequency's level, low enough that both together stay well under full scale. */
const ringLevel = 0.15;

/** The fade at each end of a ring, so it doesn't click. */
const fadeSeconds = 0.02;

/**
 * Rings into `destination` until the returned function is called: a ring now, then one every
 * {@link ringOnSeconds} plus {@link ringOffSeconds}.
 *
 * @param context - The audio context `destination` belongs to.
 * @param destination - Where the ring goes, such as a gain node before the speakers.
 * @returns Stops the ring at once.
 */
export function startRinging(context: BaseAudioContext, destination: AudioNode): () => void {
  const level = context.createGain();
  level.gain.value = 0;
  level.connect(destination);
  const tones = ringFrequencies.map((frequency) => {
    const tone = context.createOscillator();
    tone.frequency.value = frequency;
    tone.connect(level);
    tone.start();
    return tone;
  });
  const ring = () => {
    const start = context.currentTime;
    const end = start + ringOnSeconds;
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(ringLevel, start + fadeSeconds);
    level.gain.setValueAtTime(ringLevel, end - fadeSeconds);
    level.gain.linearRampToValueAtTime(0, end);
  };
  ring();
  const timer = setInterval(ring, (ringOnSeconds + ringOffSeconds) * 1000);
  return () => {
    clearInterval(timer);
    for (const tone of tones) tone.stop();
    level.disconnect();
  };
}

/**
 * Rings into `destination` with a recorded ring, looped, until the returned function is called.
 * It tries each file in turn, since browsers decode different formats (Safari has no Vorbis),
 * and rings with {@link startRinging} while they load, if none decodes, or if there are none.
 *
 * @param context - The audio context `destination` belongs to.
 * @param destination - Where the ring goes, such as a gain node before the speakers.
 * @param files - The ring's addresses, such as `/sounds/ring.ogg` then `/sounds/ring.m4a`.
 * @returns Stops the ring at once.
 */
export function startRingTone(
  context: BaseAudioContext,
  destination: AudioNode,
  files: readonly string[],
): () => void {
  let stopped = false;
  let stop = () => undefined as void;
  const load = async () => {
    for (const file of files) {
      try {
        const response = await fetch(file);
        if (!response.ok) continue;
        return await context.decodeAudioData(await response.arrayBuffer());
      } catch {
        // Not found, or a format this browser can't decode: the next file, if any.
      }
    }
    return undefined;
  };
  if (files.length === 0) return startRinging(context, destination);
  void load().then((ring) => {
    if (stopped) return;
    if (ring === undefined) {
      stop = startRinging(context, destination);
      return;
    }
    const source = context.createBufferSource();
    source.buffer = ring;
    source.loop = true;
    source.connect(destination);
    source.start();
    stop = () => {
      source.stop();
      source.disconnect();
    };
  });
  return () => {
    stopped = true;
    stop();
  };
}
