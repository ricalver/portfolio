import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallRecording } from '@/apps/sip-phone/adapters/call-recorder';
import { CallAudio } from '@/apps/sip-phone/components/CallAudio';
import { defaultLabels } from '@/apps/sip-phone/components/labels';

/** The props the fake waveform was last drawn with. */
const drawn = vi.hoisted(() => ({ props: undefined as undefined | Record<string, unknown> }));

// audio-ui's waveform draws with WebGL, which jsdom lacks: a stand-in keeps its props.
vi.mock('@/components/audio-ui/waveform', () => ({
  Waveform: (props: Record<string, unknown>) => {
    drawn.props = props;
    return <div data-testid="waveform" />;
  },
}));

/** What the waveform was given, once it has been drawn. */
function waveform() {
  if (drawn.props === undefined) throw new Error('The waveform was not drawn.');
  return drawn.props as {
    channels: readonly Float32Array[];
    duration: number;
    view: string;
    selection: readonly [number, number] | null;
    source: { getSnapshot: () => number };
    onValueChange: (time: number) => void;
    onSelectionChange: (part: readonly [number, number] | null) => void;
  } & Record<string, unknown>;
}

/** The frames asked for with requestAnimationFrame, run one at a time by {@link frame}. */
let frames: FrameRequestCallback[] = [];

/** Runs the next frame the player asked for. */
function frame() {
  const next = frames.shift();
  if (next === undefined) throw new Error('No frame was asked for.');
  act(() => next(performance.now()));
}

const left = Float32Array.from([0, 0.5, -0.5]);
const right = Float32Array.from([0, 0.25, -0.25]);

async function setUp() {
  const recording: CallRecording = {
    blob: new Blob(['x'], { type: 'audio/wav' }),
    channels: 'stereo',
  };
  render(
    <CallAudio
      recording={recording}
      address="ivr@localhost"
      startedAt={0}
      labels={defaultLabels}
    />,
  );
  await waitFor(() => expect(screen.getByTestId('waveform')).toBeInTheDocument());
  const audio = screen.getByLabelText(/Your recording/) as HTMLAudioElement;
  let paused = true;
  Object.defineProperty(audio, 'paused', { configurable: true, get: () => paused });
  const pause = vi.fn(() => {
    paused = true;
  });
  audio.pause = pause;
  /** Starts playing at `time`, as the audio element does. */
  const play = (time: number) => {
    audio.currentTime = time;
    paused = false;
    act(() => {
      audio.dispatchEvent(new Event('play'));
    });
  };
  return { audio, pause, play };
}

describe('the recording’s waveform', () => {
  beforeEach(() => {
    drawn.props = undefined;
    frames = [];
    URL.createObjectURL = vi.fn(() => 'blob:recording');
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        decodeAudioData() {
          return Promise.resolve({
            numberOfChannels: 2,
            duration: 10,
            getChannelData: (index: number) => (index === 0 ? left : right),
          });
        }
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('draws the decoded samples as an audio editor does: rulers, grid, zoom and selection', async () => {
    await setUp();
    expect(waveform()).toMatchObject({
      channels: [left, right],
      duration: 10,
      grid: true,
      levelRuler: true,
      ruler: true,
      selectable: true,
      zoomable: true,
      view: 'wave',
    });
  });

  it('switches between the wave and the spectrogram', async () => {
    const user = userEvent.setup();
    await setUp();
    const wave = screen.getByRole('button', { name: 'Wave' });
    const spectrogram = screen.getByRole('button', { name: 'Spectrogram' });
    expect(wave).toHaveAttribute('aria-pressed', 'true');
    await user.click(spectrogram);
    expect(spectrogram).toHaveAttribute('aria-pressed', 'true');
    expect(waveform().view).toBe('spectrogram');
  });

  it('places one bar, the same line as a part’s edges, where the waveform is clicked', async () => {
    await setUp();
    // No bar until the visitor picks a spot or plays.
    expect(waveform().variant).toBe('default');
    act(() => waveform().onValueChange(1.5));
    expect(waveform()).toMatchObject({ variant: 'playhead', thumb: false });
  });

  it('moves the audio where the waveform is pressed, and the playhead with the audio', async () => {
    const { audio, play } = await setUp();
    act(() => waveform().onValueChange(3));
    expect(audio.currentTime).toBe(3);
    play(3);
    audio.currentTime = 3.25;
    frame();
    expect(waveform().source.getSnapshot()).toBe(3.25);
  });

  it('starts a picked part from its start, and stops on the first frame past its end', async () => {
    const { audio, pause, play } = await setUp();
    act(() => waveform().onSelectionChange([2, 4]));
    expect(waveform().selection).toEqual([2, 4]);
    play(6);
    expect(audio.currentTime).toBe(2);
    audio.currentTime = 3.98;
    frame();
    expect(pause).not.toHaveBeenCalled();
    // A frame comes about every 16 ms, so playing stops that close to the end.
    audio.currentTime = 4.016;
    frame();
    expect(pause).toHaveBeenCalledOnce();
    expect(audio.currentTime).toBe(2);
  });

  it('with Loop on, starts the part over at its end, and loops the whole recording with none', async () => {
    const user = userEvent.setup();
    const { audio, pause, play } = await setUp();
    const loop = screen.getByRole('button', { name: 'Loop' });
    await user.click(loop);
    expect(loop).toHaveAttribute('aria-pressed', 'true');
    expect(audio.loop).toBe(true);
    act(() => waveform().onSelectionChange([2, 4]));
    play(2);
    audio.currentTime = 4.016;
    frame();
    expect(pause).not.toHaveBeenCalled();
    expect(audio.currentTime).toBe(2);
  });

  it('plays on past where a part ended once a press outside it clears it', async () => {
    const { audio, pause, play } = await setUp();
    act(() => waveform().onSelectionChange([2, 4]));
    // A press outside the part leaves a caret there, a part with no length.
    act(() => waveform().onSelectionChange([7, 7]));
    play(3);
    audio.currentTime = 5;
    frame();
    expect(pause).not.toHaveBeenCalled();
    expect(audio.currentTime).toBe(5);
  });
});
