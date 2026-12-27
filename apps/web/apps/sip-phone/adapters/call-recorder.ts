/**
 * The browser's own recording of a call, for the visitor: their microphone, the key tones they
 * press and the far end's audio, mixed in the browser and kept in memory. Nothing is uploaded.
 * The recordings Asterisk makes for the owner don't depend on it.
 *
 * The visitor picks a codec and a container separately, from the pairs that work together.
 * Most go through the browser's own MediaRecorder, as far as the browser supports them. PCM in
 * WAV, which browsers don't record, goes through extendable-media-recorder and its WAV encoder,
 * loaded only when a WAV recording starts (they start a worker as soon as they load). Pairs
 * that would need an encoder of our own (MP3, FLAC and Vorbis in most browsers) aren't built.
 *
 * @packageDocumentation
 */

import type * as WavLibrary from 'extendable-media-recorder';
import { playDtmf } from './dtmf-tone';

/** The audio codec the copy is encoded with. */
export type RecordingCodec = 'opus' | 'vorbis' | 'aac' | 'mp3' | 'flac' | 'pcm';

/** The file the encoded audio is kept in. */
export type RecordingContainer = 'webm' | 'ogg' | 'mp4' | 'mpeg' | 'flac' | 'wav';

/** Mono mixes both sides; stereo puts the visitor on the left and the far end on the right. */
export type RecordingChannels = 'mono' | 'stereo';

/** How the visitor wants their own copy recorded. */
export interface RecordingSettings {
  /** Whether the browser keeps a copy at all. */
  readonly keep: boolean;
  /** The codec. */
  readonly codec: RecordingCodec;
  /** The container; see {@link recordingPairs} for those that go with each codec. */
  readonly container: RecordingContainer;
  /** Whether both sides share one channel or get one each. */
  readonly channels: RecordingChannels;
  /** The encoder's bitrate in kilobits per second, for the lossy codecs. */
  readonly bitrate: number;
  /** The sample rate the two sides are mixed at, in hertz. */
  readonly sampleRate: number;
}

/** A codec and container that work together, and how to record them. */
export interface RecordingPair {
  /** The codec. */
  readonly codec: RecordingCodec;
  /** The container. */
  readonly container: RecordingContainer;
  /** The media type the recorder is asked for. */
  readonly mimeType: string;
  /** `browser` is the browser's MediaRecorder; `wav` is the WAV library. */
  readonly encoder: 'browser' | 'wav';
}

/** Every codec and container pair the settings offer. */
export const recordingPairs: readonly RecordingPair[] = [
  { codec: 'opus', container: 'webm', mimeType: 'audio/webm;codecs=opus', encoder: 'browser' },
  { codec: 'opus', container: 'ogg', mimeType: 'audio/ogg;codecs=opus', encoder: 'browser' },
  { codec: 'opus', container: 'mp4', mimeType: 'audio/mp4;codecs=opus', encoder: 'browser' },
  { codec: 'vorbis', container: 'webm', mimeType: 'audio/webm;codecs=vorbis', encoder: 'browser' },
  { codec: 'vorbis', container: 'ogg', mimeType: 'audio/ogg;codecs=vorbis', encoder: 'browser' },
  { codec: 'aac', container: 'mp4', mimeType: 'audio/mp4;codecs=mp4a.40.2', encoder: 'browser' },
  { codec: 'mp3', container: 'mpeg', mimeType: 'audio/mpeg', encoder: 'browser' },
  { codec: 'mp3', container: 'mp4', mimeType: 'audio/mp4;codecs=mp3', encoder: 'browser' },
  { codec: 'flac', container: 'flac', mimeType: 'audio/flac', encoder: 'browser' },
  { codec: 'flac', container: 'ogg', mimeType: 'audio/ogg;codecs=flac', encoder: 'browser' },
  { codec: 'pcm', container: 'wav', mimeType: 'audio/wav', encoder: 'wav' },
  { codec: 'pcm', container: 'webm', mimeType: 'audio/webm;codecs=pcm', encoder: 'browser' },
];

/** The codecs, in the order the settings list them. */
export const recordingCodecs: readonly RecordingCodec[] = [
  'opus',
  'vorbis',
  'aac',
  'mp3',
  'flac',
  'pcm',
];

/** The codecs whose bitrate can be set; the others are lossless. */
export const lossyCodecs: readonly RecordingCodec[] = ['opus', 'vorbis', 'aac', 'mp3'];

/** The bitrates offered, in kilobits per second. */
export const recordingBitrates: readonly number[] = [16, 32, 64, 96, 128, 192];

/** The sample rates offered, in hertz. */
export const recordingSampleRates: readonly number[] = [8000, 16000, 24000, 44100, 48000];

/** What a new visitor gets: stereo Opus in WebM, small and keeping the sides apart. */
export const defaultRecordingSettings: RecordingSettings = {
  keep: true,
  codec: 'opus',
  container: 'webm',
  channels: 'stereo',
  bitrate: 64,
  sampleRate: 48000,
};

/** Whether this browser can record a media type; tests pass their own. */
export type TypeSupport = (mimeType: string) => boolean;

/**
 * The browser's own answer: its MediaRecorder's, and for WAV, whether the WAV library can run
 * (it needs an AudioWorklet). No on the server.
 *
 * @param mimeType - The media type.
 * @returns Whether this browser can record it.
 */
export function browserTypeSupport(mimeType: string): boolean {
  if (mimeType === 'audio/wav') return typeof AudioWorkletNode !== 'undefined';
  return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mimeType);
}

/**
 * Whether `pair` can be recorded here.
 *
 * @param pair - The codec and container.
 * @param supports - Whether the browser records a media type.
 * @returns True when the browser or the WAV library can record it.
 */
export function canRecord(pair: RecordingPair, supports: TypeSupport = browserTypeSupport) {
  return supports(pair.mimeType);
}

/**
 * The pair `settings` names, or, where this browser can't record it, the first pair it can, so
 * a choice made in another browser still records something.
 *
 * @param settings - The codec and container chosen.
 * @param supports - Whether the browser records a media type.
 * @returns The pair to record, or `undefined` when the browser records nothing at all.
 */
export function pairFor(
  settings: Pick<RecordingSettings, 'codec' | 'container'>,
  supports: TypeSupport = browserTypeSupport,
): RecordingPair | undefined {
  const chosen = recordingPairs.find(
    (pair) => pair.codec === settings.codec && pair.container === settings.container,
  );
  if (chosen !== undefined && canRecord(chosen, supports)) return chosen;
  return recordingPairs.find((pair) => canRecord(pair, supports));
}

/** A finished recording. */
export interface CallRecording {
  /** The audio. */
  readonly blob: Blob;
  /** How it was mixed. */
  readonly channels: RecordingChannels;
  /** The codec and container it was recorded in, which may differ from the choice. */
  readonly pair?: Pick<RecordingPair, 'codec' | 'container'>;
  /** The bitrate asked for, in kilobits per second, for a lossy codec. */
  readonly bitrate?: number;
  /** The sample rate it was mixed at, in hertz. */
  readonly sampleRate?: number;
}

/** A recording under way. */
export interface CallRecorder {
  /** Adds `key`'s DTMF tone to the visitor's side, now. */
  readonly tone: (key: string) => void;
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

/** What a recorder is asked to make. */
export interface RecorderRequest {
  /** The codec and container. */
  readonly pair: RecordingPair;
  /** The bitrate in bits per second, for a lossy codec. */
  readonly bitsPerSecond?: number;
}

/** What {@link startCallRecording} needs from the browser; tests pass fakes. */
export interface RecorderDeps {
  /** Makes the AudioContext that mixes the two sides, at `sampleRate` hertz. */
  readonly createContext: (sampleRate: number) => AudioContext;
  /** Makes a recorder of the mixed stream. */
  readonly createRecorder: (stream: MediaStream, request: RecorderRequest) => Promise<RecorderLike>;
  /** Whether the browser records a media type. */
  readonly supports?: TypeSupport;
}

let wavLibrary: Promise<typeof WavLibrary> | undefined;

/** Loads the WAV-capable recorder and registers its encoder, once. */
function loadWav() {
  wavLibrary ??= Promise.all([
    import('extendable-media-recorder'),
    import('extendable-media-recorder-wav-encoder'),
  ])
    .then(async ([recorder, encoder]) => {
      await recorder.register(await encoder.connect());
      return recorder;
    })
    .catch((error: unknown) => {
      // Not kept, so the next recording tries again.
      wavLibrary = undefined;
      throw error;
    });
  return wavLibrary;
}

/**
 * Makes the browser's recorder for `request`.
 *
 * @param stream - The mixed audio.
 * @param request - The pair and bitrate.
 * @returns A recorder that hasn't started.
 */
export async function browserRecorder(
  stream: MediaStream,
  request: RecorderRequest,
): Promise<RecorderLike> {
  if (request.pair.encoder === 'wav') {
    const { MediaRecorder: WavCapableRecorder } = await loadWav();
    return new WavCapableRecorder(stream, { mimeType: request.pair.mimeType });
  }
  return new MediaRecorder(stream, {
    mimeType: request.pair.mimeType,
    ...(request.bitsPerSecond === undefined ? {} : { audioBitsPerSecond: request.bitsPerSecond }),
  });
}

/** The browser's own AudioContext and recorders. */
export const browserRecorderDeps: RecorderDeps = {
  createContext: (sampleRate) => new AudioContext({ sampleRate }),
  createRecorder: browserRecorder,
  supports: browserTypeSupport,
};

/**
 * Starts recording a call: `local` (the visitor) and `remote` (the far end), each folded to one
 * channel, then mixed into one channel or set side by side. Key tones join the visitor's side.
 *
 * @param local - The visitor's microphone, or the silence sent in its place.
 * @param remote - The far end's audio.
 * @param settings - The codec, container, channels, bitrate and sample rate to record.
 * @param deps - The browser's parts; see {@link browserRecorderDeps}.
 * @returns The recording under way.
 */
export async function startCallRecording(
  local: MediaStream,
  remote: MediaStream,
  settings: Omit<RecordingSettings, 'keep'>,
  deps: RecorderDeps = browserRecorderDeps,
): Promise<CallRecorder> {
  const pair = pairFor(settings, deps.supports);
  if (pair === undefined) throw new Error('This browser records no audio format.');
  const context = deps.createContext(settings.sampleRate);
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
  const lossy = lossyCodecs.includes(pair.codec);
  const recorder = await deps.createRecorder(destination.stream, {
    pair,
    ...(lossy ? { bitsPerSecond: settings.bitrate * 1000 } : {}),
  });
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => {
    const { data } = event as BlobEvent;
    if (data.size > 0) chunks.push(data);
  });
  recorder.start();
  let stopped: Promise<CallRecording> | undefined;
  const [visitor] = sides;
  return {
    tone: (key) => {
      if (visitor !== undefined && context.state !== 'closed') playDtmf(context, visitor, key);
    },
    stop: () => {
      stopped ??= new Promise<CallRecording>((resolve) => {
        recorder.addEventListener('stop', () => {
          void context.close();
          resolve({
            blob: new Blob(chunks, { type: recorder.mimeType }),
            channels: settings.channels,
            pair: { codec: pair.codec, container: pair.container },
            ...(lossy ? { bitrate: settings.bitrate } : {}),
            sampleRate: context.sampleRate,
          });
        });
        recorder.stop();
      });
      return stopped;
    },
  };
}
