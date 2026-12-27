/**
 * The phone's ring for a call coming in, such as the call return app's callback, made in the
 * browser: North America's ring, 440 and 480 Hz together, two seconds on and four off
 * (ANSI T1.401).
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
