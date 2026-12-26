import { describe, expect, it } from 'vitest';
import {
  defaultRecordingSettings,
  startCallRecording,
  type RecorderDeps,
  type RecorderLike,
  type RecordingFormat,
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
  connect(to: FakeNode, _output?: number, input?: number) {
    this.links.push([to, input]);
    return to;
  }
}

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

function setUp() {
  const nodes: FakeNode[] = [];
  const made = <T extends FakeNode>(node: T) => (nodes.push(node), node);
  const destination = made(new FakeNode('destination'));
  let closed = 0;
  const recorders: { format: RecordingFormat; recorder: FakeRecorder }[] = [];
  const deps: RecorderDeps = {
    createContext: () =>
      ({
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
    createRecorder: (stream, format) => {
      expect(stream.id).toBe('mixed');
      const recorder = new FakeRecorder(format === 'wav' ? 'audio/wav' : 'audio/webm');
      recorders.push({ format, recorder });
      return Promise.resolve(recorder);
    },
  };
  const local = { id: 'local' } as MediaStream;
  const remote = { id: 'remote' } as MediaStream;
  return { nodes, destination, deps, local, remote, recorders, closed: () => closed };
}

describe('the browser’s own call recording', () => {
  it('defaults to keeping a stereo Opus copy', () => {
    expect(defaultRecordingSettings).toEqual({ keep: true, format: 'opus', channels: 'stereo' });
  });

  it('puts the visitor on the left and the far end on the right, each folded to one channel', async () => {
    const { nodes, destination, deps, local, remote } = setUp();
    await startCallRecording(local, remote, { format: 'opus', channels: 'stereo' }, deps);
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
    await startCallRecording(local, remote, { format: 'opus', channels: 'mono' }, deps);
    expect(nodes.some((node) => node.kind === 'merger')).toBe(false);
    const folds = nodes.filter((node) => node.kind === 'fold');
    expect(folds.map((fold) => fold.links)).toEqual([
      [[destination, undefined]],
      [[destination, undefined]],
    ]);
    expect(destination.channelCount).toBe(1);
  });

  it('records in the format asked for, and hands over the audio once, then lets the audio go', async () => {
    const { deps, local, remote, recorders, closed } = setUp();
    const recording = await startCallRecording(
      local,
      remote,
      { format: 'wav', channels: 'mono' },
      deps,
    );
    expect(recorders.map(({ format, recorder }) => [format, recorder.started])).toEqual([
      ['wav', true],
    ]);
    const first = recording.stop();
    expect(recording.stop()).toBe(first);
    const { blob, channels } = await first;
    expect([blob.type, blob.size, channels]).toEqual(['audio/wav', 2, 'mono']);
    expect(closed()).toBe(1);
  });
});
