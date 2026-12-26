import { describe, expect, it } from 'vitest';
import {
  defaultRecordingSettings,
  pairFor,
  startCallRecording,
  type RecorderDeps,
  type RecorderLike,
  type RecorderRequest,
  type RecordingSettings,
} from '@/apps/sip-phone/adapters/call-recorder';

/** A Web Audio node that remembers what it is connected to. */
class FakeNode {
  readonly links: [FakeNode, number | undefined][] = [];
  channelCount = 2;
  channelCountMode = 'max';
  channelInterpretation = 'speakers';
  constructor(
    readonly kind: string,
    readonly from?: MediaStream,
  ) {}
  readonly gain = { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} };
  readonly frequency = { value: 0 };
  connect(to: FakeNode, _output?: number, input?: number) {
    this.links.push([to, input]);
    return to;
  }
  start() {}
  stop() {}
}

/** The settings a test records with, from the defaults. */
const settings = (change: Partial<RecordingSettings> = {}) => ({
  ...defaultRecordingSettings,
  ...change,
});

/** A recorder that hands over two chunks, one of them empty, when stopped. */
class FakeRecorder extends EventTarget implements RecorderLike {
  started = false;
  constructor(readonly mimeType: string) {
    super();
  }
  start() {
    this.started = true;
  }
  stop() {
    for (const data of [new Blob(['ab']), new Blob([])]) {
      this.dispatchEvent(Object.assign(new Event('dataavailable'), { data }));
    }
    this.dispatchEvent(new Event('stop'));
  }
}

function setUp(supported: readonly string[] = ['audio/webm;codecs=opus', 'audio/wav']) {
  const nodes: FakeNode[] = [];
  const made = <T extends FakeNode>(node: T) => (nodes.push(node), node);
  const destination = made(new FakeNode('destination'));
  let closed = 0;
  const recorders: { request: RecorderRequest; recorder: FakeRecorder }[] = [];
  const rates: number[] = [];
  const deps: RecorderDeps = {
    supports: (type) => supported.includes(type),
    createContext: (sampleRate) =>
      (rates.push(sampleRate),
      {
        sampleRate,
        currentTime: 0,
        state: 'running',
        createOscillator: () => made(new FakeNode('tone')),
        createMediaStreamDestination: () =>
          Object.assign(destination, { stream: { id: 'mixed' } as MediaStream }),
        createMediaStreamSource: (stream: MediaStream) => made(new FakeNode('source', stream)),
        createGain: () => made(new FakeNode('fold')),
        createChannelMerger: () => made(new FakeNode('merger')),
        close: () => {
          closed += 1;
          return Promise.resolve();
        },
      }) as unknown as AudioContext,
    createRecorder: (stream, request) => {
      expect(stream.id).toBe('mixed');
      const recorder = new FakeRecorder(request.pair.mimeType);
      recorders.push({ request, recorder });
      return Promise.resolve(recorder);
    },
  };
  const local = { id: 'local' } as MediaStream;
  const remote = { id: 'remote' } as MediaStream;
  return { nodes, destination, deps, local, remote, recorders, rates, closed: () => closed };
}

describe('the browser’s own call recording', () => {
  it('defaults to keeping a stereo Opus copy in WebM, at 64 kbps and 48 kHz', () => {
    expect(defaultRecordingSettings).toEqual({
      keep: true,
      codec: 'opus',
      container: 'webm',
      channels: 'stereo',
      bitrate: 64,
      sampleRate: 48000,
    });
  });

  it('records the pair chosen, or the first one this browser can record', () => {
    const supports = (type: string) => type === 'audio/mp4;codecs=mp4a.40.2';
    expect(pairFor({ codec: 'aac', container: 'mp4' }, supports)?.mimeType).toBe(
      'audio/mp4;codecs=mp4a.40.2',
    );
    // Safari records no Opus: the choice falls back to what it can.
    expect(pairFor({ codec: 'opus', container: 'webm' }, supports)?.codec).toBe('aac');
    expect(pairFor({ codec: 'opus', container: 'webm' }, () => false)).toBeUndefined();
  });

  it('puts the visitor on the left and the far end on the right, each folded to one channel', async () => {
    const { nodes, destination, deps, local, remote } = setUp();
    await startCallRecording(local, remote, settings(), deps);
    const merger = nodes.find((node) => node.kind === 'merger');
    const folds = nodes.filter((node) => node.kind === 'fold');
    for (const fold of folds) {
      expect([fold.channelCount, fold.channelCountMode]).toEqual([1, 'explicit']);
    }
    const sideOf = (stream: MediaStream) => {
      const source = nodes.find((node) => node.from === stream);
      const [fold] = source?.links[0] ?? [];
      return fold?.links[0];
    };
    expect(sideOf(local)).toEqual([merger, 0]);
    expect(sideOf(remote)).toEqual([merger, 1]);
    expect(merger?.links).toEqual([[destination, undefined]]);
    expect(destination.channelCount).toBe(2);
  });

  it('mixes both sides into one channel for mono', async () => {
    const { nodes, destination, deps, local, remote } = setUp();
    await startCallRecording(local, remote, settings({ channels: 'mono' }), deps);
    expect(nodes.some((node) => node.kind === 'merger')).toBe(false);
    const folds = nodes.filter((node) => node.kind === 'fold');
    expect(folds.map((fold) => fold.links)).toEqual([
      [[destination, undefined]],
      [[destination, undefined]],
    ]);
    expect(destination.channelCount).toBe(1);
  });

  it('records in the format asked for, and hands over the audio once, then lets the audio go', async () => {
    const { deps, local, remote, recorders, rates, closed } = setUp();
    const recording = await startCallRecording(
      local,
      remote,
      settings({ codec: 'pcm', container: 'wav', channels: 'mono', sampleRate: 16000 }),
      deps,
    );
    // PCM is lossless, so no bitrate is asked for.
    expect(recorders.map(({ request, recorder }) => [request, recorder.started])).toEqual([
      [{ pair: expect.objectContaining({ mimeType: 'audio/wav', encoder: 'wav' }) }, true],
    ]);
    expect(rates).toEqual([16000]);
    const first = recording.stop();
    expect(recording.stop()).toBe(first);
    const done = await first;
    expect([done.blob.type, done.blob.size, done.channels]).toEqual(['audio/wav', 2, 'mono']);
    expect([done.pair, done.bitrate, done.sampleRate]).toEqual([
      { codec: 'pcm', container: 'wav' },
      undefined,
      16000,
    ]);
    expect(closed()).toBe(1);
  });

  it('asks a lossy codec for the bitrate chosen, in bits per second', async () => {
    const { deps, local, remote, recorders } = setUp();
    const recording = await startCallRecording(local, remote, settings({ bitrate: 96 }), deps);
    expect(recorders[0]?.request.bitsPerSecond).toBe(96000);
    expect((await recording.stop()).bitrate).toBe(96);
  });

  it('adds a key’s two tones to the visitor’s side only', async () => {
    const { nodes, deps, local, remote } = setUp();
    const recording = await startCallRecording(local, remote, settings(), deps);
    const [visitor] = nodes.filter((node) => node.kind === 'fold');
    recording.tone('5');
    const tones = nodes.filter((node) => node.kind === 'tone');
    expect(tones.map((tone) => tone.frequency.value)).toEqual([770, 1336]);
    // Both tones go through one level, into the visitor's fold.
    const level = tones[0]?.links[0]?.[0];
    expect(tones[1]?.links[0]?.[0]).toBe(level);
    expect(level?.links).toEqual([[visitor, undefined]]);
    recording.tone('x');
    expect(nodes.filter((node) => node.kind === 'tone')).toHaveLength(2);
  });
});
