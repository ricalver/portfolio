/**
 * The browser's own recording of a call, for the visitor: their microphone and the far end's
 * audio, mixed in the browser and kept in memory. Nothing is uploaded. The recordings Asterisk
 * makes for the owner don't depend on it.
 *
 * Opus goes through the browser's own MediaRecorder (Safari records AAC in MP4 instead). WAV,
 * which browsers don't record, goes through extendable-media-recorder and its WAV encoder, loaded
 * only when a WAV recording starts (they start a worker as soon as they load).
 *
 * @packageDocumentation
 */

import type * as WavLibrary from 'extendable-media-recorder';

/** The file the recording is kept as. */
export type RecordingFormat = 'opus' | 'wav';

/** Mono mixes both sides; stereo puts the visitor on the left and the far end on the right. */
export type RecordingChannels = 'mono' | 'stereo';

/** How the visitor wants their own copy recorded. */
export interface RecordingSettings {
  /** Whether the browser keeps a copy at all. */
  readonly keep: boolean;
  /** The file the copy is kept as. */
  readonly format: RecordingFormat;
  /** Whether both sides share one channel or get one each. */
  readonly channels: RecordingChannels;
}

/** What a new visitor gets: a stereo Opus copy, the smallest that still keeps the sides apart. */
export const defaultRecordingSettings: RecordingSettings = {
  keep: true,
  format: 'opus',
  channels: 'stereo',
};

/** A finished recording. */
export interface CallRecording {
  /** The audio. */
  readonly blob: Blob;
  /** How it was mixed. */
  readonly channels: RecordingChannels;
}

/** A recording under way. */
export interface CallRecorder {
  /** Stops recording and resolves to the audio, then releases everything it used. */
  readonly stop: () => Promise<CallRecording>;
}

/** The parts of a MediaRecorder the phone uses, from the browser or from the WAV library. */
export interface RecorderLike {
  /** The type of the audio it records. */
  readonly mimeType: string;
  /** Starts recording. */
  start(): void;
  /** Stops, after which it hands over its last data and fires `stop`. */
  stop(): void;
  /** Listens for `dataavailable` and `stop`. */
  addEventListener(type: 'dataavailable' | 'stop', listener: (event: Event) => void): void;
}

/** What {@link startCallRecording} needs from the browser; tests pass fakes. */
export interface RecorderDeps {
  /** Makes the AudioContext that mixes the two sides. */
  readonly createContext: () => AudioContext;
  /** Makes a recorder of the mixed stream in `format`. */
  readonly createRecorder: (stream: MediaStream, format: RecordingFormat) => Promise<RecorderLike>;
}

/** The Opus containers to try, in order: Chrome and Firefox take WebM, Safari only MP4. */
const opusTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

let wavLibrary: Promise<typeof WavLibrary> | undefined;

/** Loads the WAV-capable recorder and registers its encoder, once. */
function loadWav() {
  wavLibrary ??= Promise.all([
    import('extendable-media-recorder'),
    import('extendable-media-recorder-wav-encoder'),
  ]).then(async ([recorder, encoder]) => {
    await recorder.register(await encoder.connect());
    return recorder;
  });
  return wavLibrary;
}

/**
 * Makes the browser's recorder for `format`.
 *
 * @param stream - The mixed audio.
 * @param format - The file it is kept as.
 * @returns A recorder that hasn't started.
 */
export async function browserRecorder(
  stream: MediaStream,
  format: RecordingFormat,
): Promise<RecorderLike> {
  if (format === 'wav') {
    const { MediaRecorder: WavCapableRecorder } = await loadWav();
    return new WavCapableRecorder(stream, { mimeType: 'audio/wav' });
  }
  const mimeType = opusTypes.find((type) => MediaRecorder.isTypeSupported(type));
  return new MediaRecorder(stream, mimeType === undefined ? {} : { mimeType });
}

/** The browser's own AudioContext and recorders. */
export const browserRecorderDeps: RecorderDeps = {
  createContext: () => new AudioContext(),
  createRecorder: browserRecorder,
};

/**
 * Starts recording a call: `local` (the visitor) and `remote` (the far end), each folded to one
 * channel, then mixed into one channel or set side by side.
 *
 * @param local - The visitor's microphone, or the silence sent in its place.
 * @param remote - The far end's audio.
 * @param settings - The format and channels to record.
 * @param deps - The browser's parts; see {@link browserRecorderDeps}.
 * @returns The recording under way.
 */
export async function startCallRecording(
  local: MediaStream,
  remote: MediaStream,
  settings: Pick<RecordingSettings, 'format' | 'channels'>,
  deps: RecorderDeps = browserRecorderDeps,
): Promise<CallRecorder> {
  const context = deps.createContext();
  const destination = context.createMediaStreamDestination();
  const sides = [local, remote].map((stream) => {
    const source = context.createMediaStreamSource(stream);
    // Folds a side to one channel, so a stereo far end still lands on its own side only.
    const fold = context.createGain();
    fold.channelCount = 1;
    fold.channelCountMode = 'explicit';
    fold.channelInterpretation = 'speakers';
    source.connect(fold);
    return fold;
  });
  if (settings.channels === 'stereo') {
    const merger = context.createChannelMerger(2);
    sides.forEach((side, input) => side.connect(merger, 0, input));
    destination.channelCount = 2;
    merger.connect(destination);
  } else {
    destination.channelCount = 1;
    for (const side of sides) side.connect(destination);
  }
  const recorder = await deps.createRecorder(destination.stream, settings.format);
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => {
    const { data } = event as BlobEvent;
    if (data.size > 0) chunks.push(data);
  });
  recorder.start();
  let stopped: Promise<CallRecording> | undefined;
  return {
    stop: () => {
      stopped ??= new Promise<CallRecording>((resolve) => {
        recorder.addEventListener('stop', () => {
          void context.close();
          resolve({
            blob: new Blob(chunks, { type: recorder.mimeType }),
            channels: settings.channels,
          });
        });
        recorder.stop();
      });
      return stopped;
    },
  };
}
