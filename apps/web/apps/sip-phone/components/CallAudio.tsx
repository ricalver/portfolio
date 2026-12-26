'use client';

/**
 * `CallAudio`: the Audio tab of a recent call, which plays and saves the browser's own
 * recording of it.
 *
 * The player is the browser's own audio element, so it works with the keyboard and screen
 * readers. wavesurfer.js draws the recording's waveform from that element: click it to jump
 * there, or drag across it to pick a part, which then plays from its start; a click outside the
 * part clears it. Loop repeats the part, or the whole recording when none is picked. wavesurfer.js and
 * its Regions plugin load only when the tab opens.
 *
 * @packageDocumentation
 */

import { useEffect, useRef, useState } from 'react';
import { Download, Redo2, Repeat, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';
import type { CallRecording } from '@/apps/sip-phone/adapters/call-recorder';
import type { PhoneLabels } from './labels';
import { usePhoneTheme } from './LookFields';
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

/** The color a theme variable such as `--signal` resolves to inside `container`, for canvas. */
function themeColor(container: HTMLElement, variable: string): string {
  const probe = document.createElement('span');
  probe.style.color = `var(${variable})`;
  container.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

/** How tall each channel's lane of the waveform is, in pixels. */
const laneHeight = 48;

/** What the waveform needs to know from the tab, and what it tells it. */
interface WaveformOptions {
  /** The recording's channels: stereo gets a lane for each side. */
  readonly channels: CallRecording['channels'];
  /** Whether playing starts over at the end, of the part or of the whole recording. */
  readonly looping: () => boolean;
}

/**
 * Draws the waveform of `audio`'s recording into `container`, with drag-to-select parts.
 *
 * Playing stays inside a picked part. The end is checked on every frame wavesurfer.js draws,
 * not on the audio element's `timeupdate`, which comes only about four times a second and let
 * playing run up to a quarter of a second past the part.
 *
 * @returns A function that removes it again.
 */
async function drawWaveform(
  container: HTMLElement,
  audio: HTMLAudioElement,
  { channels, looping }: WaveformOptions,
) {
  const [{ default: WaveSurfer }, { default: RegionsPlugin }] = await Promise.all([
    import('wavesurfer.js'),
    import('wavesurfer.js/dist/plugins/regions.js'),
  ]);
  const regions = RegionsPlugin.create();
  // Canvas takes no CSS variables, so the theme's colors are read once here.
  const waveColor = themeColor(container, '--phone-wave');
  const progressColor = themeColor(container, '--phone-wave-played');
  const wave = WaveSurfer.create({
    container,
    media: audio,
    // Filled peaks mirrored around a center line, like an audio editor, one lane per side.
    height: laneHeight,
    normalize: true,
    waveColor,
    progressColor,
    cursorColor: themeColor(container, '--ink'),
    cursorWidth: 2,
    ...(channels === 'stereo'
      ? {
          splitChannels: [
            { waveColor, progressColor },
            { waveColor, progressColor },
          ],
        }
      : {}),
    plugins: [regions],
  });
  regions.enableDragSelection({ color: themeColor(container, '--phone-region') });
  // One part at a time: a new one replaces the last, and a click outside it clears it.
  let part: { start: number; end: number; remove: () => void } | undefined;
  regions.on('region-created', (made) => {
    for (const region of regions.getRegions()) if (region !== made) region.remove();
    part = made;
  });
  regions.on('region-removed', (gone) => {
    if (part === gone) part = undefined;
  });
  regions.on('region-clicked', (region, event) => {
    event.stopPropagation();
    region.play();
  });
  wave.on('click', (relativeX) => {
    // Where the click was, not the audio's time, which the seek it starts hasn't moved yet.
    const time = relativeX * wave.getDuration();
    if (part !== undefined && (time < part.start || time > part.end)) regions.clearRegions();
  });
  const toStart = () => {
    if (part !== undefined && (audio.currentTime < part.start || audio.currentTime >= part.end))
      audio.currentTime = part.start;
  };
  audio.addEventListener('play', toStart);
  wave.on('timeupdate', (time) => {
    if (part === undefined || audio.paused || time < part.end) return;
    if (!looping()) audio.pause();
    audio.currentTime = part.start;
  });
  return {
    remove: () => {
      audio.removeEventListener('play', toStart);
      wave.destroy();
    },
  };
}

/**
 * A player, a waveform and a download link for one call's recording.
 *
 * @param props - See {@link CallAudioProps}.
 * @returns The tab's content.
 */
export function CallAudio({ recording, address, startedAt, labels }: CallAudioProps) {
  const [url, setUrl] = useState<string | undefined>();
  const audio = useRef<HTMLAudioElement>(null);
  const waveform = useRef<HTMLDivElement>(null);
  // Drawn again when the theme changes, since the canvas keeps the colors it was given.
  const theme = usePhoneTheme();
  const [loop, setLoop] = useState(false);
  // Read by the waveform on every frame, so turning looping on or off needs no redraw.
  const looping = useRef(loop);

  useEffect(() => {
    if (recording === undefined) return;
    const made = URL.createObjectURL(recording.blob);
    queueMicrotask(() => setUrl(made));
    return () => {
      URL.revokeObjectURL(made);
      setUrl(undefined);
    };
  }, [recording]);

  useEffect(() => {
    const player = audio.current;
    const container = waveform.current;
    if (url === undefined || player === null || container === null) return;
    let remove: (() => void) | undefined;
    let gone = false;
    const channels = recording?.channels ?? 'mono';
    // A browser without what the waveform needs still has the player.
    drawWaveform(container, player, { channels, looping: () => looping.current }).then(
      (drawn) => (gone ? drawn.remove() : (remove = drawn.remove)),
      () => undefined,
    );
    return () => {
      gone = true;
      remove?.();
    };
  }, [url, theme, recording?.channels]);

  useEffect(() => {
    looping.current = loop;
  }, [loop]);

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
      <div
        ref={waveform}
        aria-hidden="true"
        className={cn(
          styles.waveform,
          'cursor-pointer rounded-md',
          recording.channels === 'stereo' ? 'min-h-24' : 'min-h-12',
        )}
      />
      <audio
        ref={audio}
        controls
        loop={loop}
        src={url}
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
