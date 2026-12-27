'use client';

/**
 * `CallAudio`: the Audio tab of a recent call, which plays and saves the browser's own
 * recording of it.
 *
 * The player is the browser's own audio element, so it works with the keyboard and screen
 * readers. audio-ui's waveform shows the recording as an audio editor does, from its decoded
 * samples: a lane per channel, rulers, a grid, zoom down to the samples, and its spectrogram.
 * A press puts the playhead there and a drag picks a part, which then plays from its start and
 * stops at its end; a press outside the part clears it. Loop repeats the part, or the whole
 * recording when none is picked.
 *
 * @packageDocumentation
 */

import { type ComponentProps, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Redo2, Repeat, Undo2 } from 'lucide-react';
import { Waveform } from '@/components/audio-ui/waveform';
import { createSource } from '@/components/audio-ui/primitive';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';
import type { CallRecording } from '@/apps/sip-phone/adapters/call-recorder';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

/** How far the back and forward buttons skip, in seconds. */
export const skipSeconds = 3;

/** Props of {@link CallAudio}. */
export interface CallAudioProps {
  /** The recording, if the browser kept one. */
  readonly recording: CallRecording | undefined;
  /** The address called, without `sip:`, for the player's name and the file's. */
  readonly address: string;
  /** When the call started, for the file's name. */
  readonly startedAt: number;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/** The file name's extension for a recording's type. */
function extension(type: string): string {
  if (type.includes('wav')) return 'wav';
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('mp4')) return 'm4a';
  if (type.includes('mpeg')) return 'mp3';
  if (type.includes('flac')) return 'flac';
  return 'webm';
}

/**
 * What a recording is, such as "Opus in WebM, 64 kbps, 48 kHz, stereo".
 *
 * @param recording - The recording.
 * @param labels - The phone's words.
 * @returns The line, or an empty one when the recording doesn't say.
 */
export function recordingDetails(recording: CallRecording, labels: PhoneLabels): string {
  const { pair, bitrate, sampleRate, channels } = recording;
  if (pair === undefined) return '';
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  return [
    labels.codecIn(labels.codecs[pair.codec], labels.containers[pair.container]),
    bitrate === undefined ? labels.lossless : labels.kilobits(number.format(bitrate)),
    ...(sampleRate === undefined ? [] : [labels.kilohertz(number.format(sampleRate / 1000))]),
    channels === 'stereo' ? labels.channelsStereo : labels.channelsMono,
  ].join(', ');
}

/** The sound as the waveform draws it: a channel of samples each, and its length. */
export interface DecodedSound {
  /** The samples, one array per channel. */
  readonly channels: readonly Float32Array[];
  /** The length, in seconds. */
  readonly duration: number;
}

/**
 * Decodes a recording into its samples, for the waveform.
 *
 * @param blob - The recording.
 * @returns Its channels and length, at the rate it was recorded at.
 */
export async function decodeRecording(blob: Blob): Promise<DecodedSound> {
  const context = new OfflineAudioContext(1, 1, 48000);
  const buffer = await context.decodeAudioData(await blob.arrayBuffer());
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) =>
    buffer.getChannelData(index),
  );
  return { channels, duration: buffer.duration };
}

/** What the waveform shows: the sound's shape, or its frequencies over time. */
type View = Extract<NonNullable<ComponentProps<typeof Waveform>['view']>, 'wave' | 'spectrogram'>;

/** The waveform's two views, as the buttons over it name them. */
const views: readonly View[] = ['wave', 'spectrogram'];

/** A picked part, `[start, end]` in seconds; a caret is a part with no length. */
type Part = readonly [number, number];

/** Whether `part` has a length, rather than being the caret a click leaves. */
function hasLength(part: Part | null): part is Part {
  return part !== null && part[1] > part[0];
}

/**
 * A player, a waveform and a download link for one call's recording.
 *
 * @param props - See {@link CallAudioProps}.
 * @returns The tab's content.
 */
export function CallAudio({ recording, address, startedAt, labels }: CallAudioProps) {
  const [url, setUrl] = useState<string | undefined>();
  const [sound, setSound] = useState<DecodedSound | undefined>();
  const [view, setView] = useState<View>('wave');
  const [part, setPart] = useState<Part | null>(null);
  const [loop, setLoop] = useState(false);
  // A click, or playing, puts a bar where the sound is: the same line as a part's edges.
  const [placed, setPlaced] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  // The playhead follows the audio through a source, so playing costs no render.
  const position = useMemo(() => createSource(0), []);
  // Read on every frame while playing, so the loop below never restarts for them.
  const playing = useRef({ part, loop });

  useEffect(() => {
    playing.current = { part, loop };
  }, [part, loop]);

  useEffect(() => {
    if (recording === undefined) return;
    const made = URL.createObjectURL(recording.blob);
    queueMicrotask(() => setUrl(made));
    let gone = false;
    // A browser that can't decode it still has the player.
    decodeRecording(recording.blob).then(
      (decoded) => gone || setSound(decoded),
      () => undefined,
    );
    return () => {
      gone = true;
      URL.revokeObjectURL(made);
      setUrl(undefined);
      setSound(undefined);
    };
  }, [recording]);

  useEffect(() => {
    const player = audio.current;
    if (player === null) return;
    let frame = 0;
    // Each frame while playing: move the playhead, and keep playing inside a picked part. The
    // audio element's own timeupdate comes only about four times a second, too late for the end.
    const follow = () => {
      const { part: picked, loop: again } = playing.current;
      if (hasLength(picked) && player.currentTime >= picked[1]) {
        if (!again) player.pause();
        player.currentTime = picked[0];
      }
      position.set(player.currentTime);
      if (!player.paused) frame = requestAnimationFrame(follow);
    };
    const start = () => {
      const { part: picked } = playing.current;
      if (hasLength(picked) && (player.currentTime < picked[0] || player.currentTime >= picked[1]))
        player.currentTime = picked[0];
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(follow);
    };
    const moved = () => position.set(player.currentTime);
    player.addEventListener('play', start);
    player.addEventListener('seeked', moved);
    return () => {
      cancelAnimationFrame(frame);
      player.removeEventListener('play', start);
      player.removeEventListener('seeked', moved);
    };
  }, [url, position]);

  if (recording === undefined) {
    return <p className="m-0 text-sm text-muted-foreground">{labels.noRecording}</p>;
  }
  const skip = (seconds: number) => {
    const player = audio.current;
    if (player === null) return;
    player.currentTime = Math.max(0, player.currentTime + seconds);
  };
  const name = labels.recordingOf.replace('{address}', address);
  const file = `call-${address.replace(/[^\w.-]+/g, '_')}-${new Date(startedAt)
    .toISOString()
    .replace(/[:.]/g, '-')}.${extension(recording.blob.type)}`;
  const small = 'h-8 min-h-0 gap-1.5 rounded-md px-2 text-sm';
  return (
    <div className={cn(styles.well, 'flex flex-col gap-2 rounded-lg p-2.5')}>
      <div className="flex gap-1" role="group" aria-label={labels.waveformView}>
        {views.map((each) => (
          <Button
            key={each}
            type="button"
            size="sm"
            aria-pressed={view === each}
            variant={view === each ? 'secondary' : 'ghost'}
            className="h-7 min-h-0 px-2 text-xs"
            onClick={() => setView(each)}
          >
            {labels.waveformViews[each]}
          </Button>
        ))}
      </div>
      {sound === undefined ? (
        <div className="h-40 animate-pulse rounded-md bg-muted" aria-hidden="true" />
      ) : (
        <Waveform
          aria-label={labels.waveformLabel}
          channels={sound.channels}
          duration={sound.duration}
          className="h-40"
          grid
          levelRuler
          ruler
          selectable
          zoomable
          view={view}
          onViewChange={(asked) => setView(views.find((each) => each === asked) ?? 'wave')}
          source={position}
          variant={placed ? 'playhead' : 'default'}
          thumb={false}
          onValueChange={(time) => {
            setPlaced(true);
            const player = audio.current;
            if (player !== null) player.currentTime = time;
          }}
          selection={part}
          onSelectionChange={(picked) => setPart(picked)}
        />
      )}
      <audio
        ref={audio}
        controls
        loop={loop}
        src={url}
        onPlay={() => setPlaced(true)}
        aria-label={name}
        className="w-full"
        preload="metadata"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" className={small} onClick={() => skip(-skipSeconds)}>
          <Undo2 aria-hidden="true" className="size-4" />
          {labels.skipBack}
        </Button>
        <Button type="button" variant="ghost" className={small} onClick={() => skip(skipSeconds)}>
          <Redo2 aria-hidden="true" className="size-4" />
          {labels.skipForward}
        </Button>
        <Toggle
          pressed={loop}
          onPressedChange={setLoop}
          className={cn(small, 'text-muted-foreground data-[state=on]:text-foreground')}
        >
          <Repeat aria-hidden="true" className="size-4" />
          {labels.loop}
        </Toggle>
        {url === undefined ? null : (
          <a
            href={url}
            download={file}
            className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold"
          >
            <Download aria-hidden="true" className="size-4" />
            {labels.downloadRecording}
          </a>
        )}
      </div>
      {recording.pair === undefined ? null : (
        <p className="m-0 text-xs text-muted-foreground">{recordingDetails(recording, labels)}</p>
      )}
      <p className="m-0 text-xs text-muted-foreground">{labels.waveformHelp}</p>
    </div>
  );
}
