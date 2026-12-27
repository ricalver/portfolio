/**
 * DTMF key tones made in the browser, for the visitor's own recording and for them to hear as
 * they press a key. The call itself sends keys as RFC 4733 events, which carry no sound, so
 * neither would have them otherwise.
 *
 * @packageDocumentation
 */

/** Each key's low and high frequency, in hertz (ITU-T Q.23). */
export const dtmfFrequencies: Readonly<Record<string, readonly [number, number]>> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  A: [697, 1633],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  B: [770, 1633],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  C: [852, 1633],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
  D: [941, 1633],
};

/** How long the tone the visitor hears lasts, in seconds. The key sent to the call is separate. */
export const dtmfToneSeconds = 0.1;

/** Each frequency's level, low enough that both together stay well under full scale. */
const toneLevel = 0.18;

/** The fade at each end, in seconds, so a tone doesn't click. */
const fadeSeconds = 0.005;

/**
 * Plays `key`'s tone into `destination`, starting now. Unknown keys play nothing.
 *
 * @param context - The audio context `destination` belongs to.
 * @param destination - Where the tone goes, such as a recording's input or the speakers.
 * @param key - The key, such as `5` or `#`.
 * @param seconds - How long the tone lasts.
 * @returns Whether a tone was played.
 */
export function playDtmf(
  context: BaseAudioContext,
  destination: AudioNode,
  key: string,
  seconds: number = dtmfToneSeconds,
): boolean {
  const pair = dtmfFrequencies[key.toUpperCase()];
  if (pair === undefined) return false;
  const start = context.currentTime;
  const end = start + seconds;
  const level = context.createGain();
  level.gain.setValueAtTime(0, start);
  level.gain.linearRampToValueAtTime(toneLevel, start + fadeSeconds);
  level.gain.setValueAtTime(toneLevel, end - fadeSeconds);
  level.gain.linearRampToValueAtTime(0, end);
  level.connect(destination);
  for (const frequency of pair) {
    const tone = context.createOscillator();
    tone.frequency.value = frequency;
    tone.connect(level);
    tone.start(start);
    tone.stop(end);
  }
  return true;
}
