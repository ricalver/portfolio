import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallRecording } from '@/apps/sip-phone/adapters/call-recorder';
import { CallAudio } from '@/apps/sip-phone/components/CallAudio';
import { defaultLabels } from '@/apps/sip-phone/components/labels';

type Listener = (...args: never[]) => void;

/** A tiny event emitter, like wavesurfer.js's own. */
function emitter() {
  const listeners = new Map<string, Listener[]>();
  return {
    on(name: string, listener: Listener) {
      listeners.set(name, [...(listeners.get(name) ?? []), listener]);
    },
    emit(name: string, ...args: unknown[]) {
      for (const listener of listeners.get(name) ?? [])
        (listener as (...a: unknown[]) => void)(...args);
    },
  };
}

/** What the fake wavesurfer.js was made with, and handles to drive it. */
const fake = vi.hoisted(() => ({
  options: [] as Record<string, unknown>[],
  wave: undefined as
    | undefined
    | { emit: (name: string, ...args: unknown[]) => void; time: number; destroyed: boolean },
  regions: undefined as
    | undefined
    | {
        emit: (name: string, ...args: unknown[]) => void;
        made: { start: number; end: number; remove: () => void }[];
        cleared: number;
      },
}));

vi.mock('wavesurfer.js', () => ({
  default: {
    create(options: Record<string, unknown>) {
      fake.options.push(options);
      const events = emitter();
      const wave = {
        ...events,
        time: 0,
        destroyed: false,
        getDuration: () => 10,
        destroy: () => {
          wave.destroyed = true;
        },
      };
      fake.wave = wave;
      return wave;
    },
  },
}));

vi.mock('wavesurfer.js/dist/plugins/regions.js', () => ({
  default: {
    create() {
      const events = emitter();
      const regions = {
        ...events,
        made: [] as { start: number; end: number; remove: () => void }[],
        cleared: 0,
        enableDragSelection: () => undefined,
        getRegions: () => regions.made,
        clearRegions: () => {
          regions.cleared += 1;
          for (const region of [...regions.made]) region.remove();
        },
      };
      fake.regions = regions;
      return regions;
    },
  },
}));

/** Picks a part from `start` to `end` seconds, as a drag across the waveform does. */
function pick(start: number, end: number) {
  const regions = fake.regions!;
  const region = {
    start,
    end,
    remove: () => {
      regions.made = regions.made.filter((r) => r !== region);
      regions.emit('region-removed', region);
    },
  };
  regions.made.push(region);
  regions.emit('region-created', region);
}

/** Plays the audio element and moves wavesurfer.js's clock to `time` seconds. */
function playTo(audio: HTMLAudioElement, time: number) {
  Object.defineProperty(audio, 'paused', { configurable: true, value: false });
  audio.currentTime = time;
  fake.wave!.time = time;
  fake.wave!.emit('timeupdate', time);
}

const recording = (channels: CallRecording['channels']): CallRecording => ({
  blob: new Blob(['x'], { type: 'audio/wav' }),
  channels,
});

async function setUp(channels: CallRecording['channels'] = 'stereo') {
  render(
    <CallAudio
      recording={recording(channels)}
      address="ivr@localhost"
      startedAt={0}
      labels={defaultLabels}
    />,
  );
  await waitFor(() => expect(fake.wave).toBeDefined());
  const audio = screen.getByLabelText(/Your recording/) as HTMLAudioElement;
  const pause = vi.fn(() => {
    Object.defineProperty(audio, 'paused', { configurable: true, value: true });
  });
  audio.pause = pause;
  return { audio, pause };
}

describe('the recording’s waveform', () => {
  beforeEach(() => {
    fake.options = [];
    fake.wave = undefined;
    fake.regions = undefined;
    URL.createObjectURL = vi.fn(() => 'blob:recording');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.clearAllMocks());

  it('draws filled peaks in a lane for each side of a stereo recording', async () => {
    await setUp('stereo');
    expect(fake.options.at(-1)).toMatchObject({ normalize: true, height: 48 });
    expect(fake.options.at(-1)?.['splitChannels']).toHaveLength(2);
    expect(fake.options.at(-1)).not.toHaveProperty('barWidth');
  });

  it('draws one lane for a mono recording', async () => {
    await setUp('mono');
    expect(fake.options.at(-1)).not.toHaveProperty('splitChannels');
  });

  it('stops at the part’s end on the first frame past it, and goes back to its start', async () => {
    const { audio, pause } = await setUp();
    act(() => pick(2, 4));
    playTo(audio, 3.98);
    expect(pause).not.toHaveBeenCalled();
    // wavesurfer.js reports the time on every frame, so this is about 16 ms past the end.
    playTo(audio, 4.016);
    expect(pause).toHaveBeenCalledOnce();
    expect(audio.currentTime).toBe(2);
  });

  it('with Loop on, starts the part over at its end instead of stopping', async () => {
    const user = userEvent.setup();
    const { audio, pause } = await setUp();
    const loop = screen.getByRole('button', { name: 'Loop' });
    expect(loop).toHaveAttribute('aria-pressed', 'false');
    await user.click(loop);
    expect(loop).toHaveAttribute('aria-pressed', 'true');
    // With no part, the whole recording loops.
    expect(audio.loop).toBe(true);
    act(() => pick(2, 4));
    playTo(audio, 4.016);
    expect(pause).not.toHaveBeenCalled();
    expect(audio.currentTime).toBe(2);
  });

  it('clears the part on a click outside it, and keeps it on a click inside', async () => {
    await setUp();
    act(() => pick(2, 4));
    // The recording is 10 seconds long, so these are 3 and 8 seconds in.
    act(() => fake.wave!.emit('click', 0.3, 0.5));
    expect(fake.regions!.made).toHaveLength(1);
    act(() => fake.wave!.emit('click', 0.8, 0.5));
    expect(fake.regions!.made).toHaveLength(0);
  });
});
