'use client';

/**
 * `RecordingFields`: the settings for the visitor's own copy of each call, and the hook that
 * keeps them in this browser. They change only that copy, never what the far end records.
 *
 * @packageDocumentation
 */

import { useEffect, useId, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  canRecord,
  defaultRecordingSettings,
  lossyCodecs,
  pairFor,
  recordingBitrates,
  recordingCodecs,
  recordingPairs,
  recordingSampleRates,
  type RecordingChannels,
  type RecordingCodec,
  type RecordingSettings,
} from '@/apps/sip-phone/adapters/call-recorder';
import { readStored, writeStored } from '@/apps/sip-phone/core/local-store';
import type { PhoneLabels } from './labels';
import { usePhoneTheme } from './LookFields';
import { NotImplemented } from './NotImplemented';
import styles from './phone.module.css';

/** Where the settings are kept, in localStorage. */
export const recordingKey = 'sip-phone:recording';

const channelChoices: readonly RecordingChannels[] = ['mono', 'stereo'];

/**
 * Reads stored settings, keeping the default for anything missing or not understood, and the
 * default pair when the stored codec and container don't go together.
 *
 * @param saved - The stored text, if any.
 * @returns The settings.
 */
export function readRecordingSettings(saved: string | null): RecordingSettings {
  let value: unknown;
  try {
    value = saved === null ? undefined : JSON.parse(saved);
  } catch {
    value = undefined;
  }
  const stored =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const pick = <T,>(choices: readonly T[], found: unknown, fallback: T): T =>
    choices.find((choice) => choice === found) ?? fallback;
  const pair =
    recordingPairs.find(
      (known) => known.codec === stored.codec && known.container === stored.container,
    ) ?? defaultRecordingSettings;
  return {
    keep: typeof stored.keep === 'boolean' ? stored.keep : defaultRecordingSettings.keep,
    codec: pair.codec,
    container: pair.container,
    channels: pick(channelChoices, stored.channels, defaultRecordingSettings.channels),
    bitrate: pick(recordingBitrates, stored.bitrate, defaultRecordingSettings.bitrate),
    sampleRate: pick(recordingSampleRates, stored.sampleRate, defaultRecordingSettings.sampleRate),
  };
}

/**
 * The recording settings, kept in this browser's localStorage.
 *
 * @returns The settings, and a function that changes some of them.
 */
export function useRecordingSettings(): [
  RecordingSettings,
  (change: Partial<RecordingSettings>) => void,
] {
  const [settings, setSettings] = useState(defaultRecordingSettings);
  useEffect(() => {
    // Read after hydration, so the server and the first render agree. A pair this browser
    // can't record shows as the one it records instead.
    const saved = readRecordingSettings(readStored(recordingKey));
    const pair = pairFor(saved);
    queueMicrotask(() =>
      setSettings(
        pair === undefined ? saved : { ...saved, codec: pair.codec, container: pair.container },
      ),
    );
  }, []);
  const change = (next: Partial<RecordingSettings>) => {
    setSettings((current) => {
      const updated = { ...current, ...next };
      writeStored(recordingKey, JSON.stringify(updated));
      return updated;
    });
  };
  return [settings, change];
}

/** Props of {@link RecordingFields}. */
export interface RecordingFieldsProps {
  /** The settings now. */
  readonly settings: RecordingSettings;
  /** Changes some of them. */
  readonly onChange: (change: Partial<RecordingSettings>) => void;
  /** The phone's words. */
  readonly labels: PhoneLabels;
  /** Whether this browser records a media type; tests pass their own. */
  readonly supports?: (mimeType: string) => boolean;
}

/** One labeled list. */
function Field({
  label,
  children,
}: {
  readonly label: (id: string) => ReactNode;
  readonly children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {label(id)}
      {children(id)}
    </div>
  );
}

/**
 * The fields for the visitor's own recording: whether to keep it, then its codec, container,
 * channels, bitrate and sample rate, which stay in place but are disabled while it's off.
 *
 * @param props - See {@link RecordingFieldsProps}.
 * @returns The fields, for the settings dialog.
 */
export function RecordingFields({ settings, onChange, labels, supports }: RecordingFieldsProps) {
  const theme = usePhoneTheme();
  const keepId = useId();
  const matchId = useId();
  const field = cn(styles.well, 'h-10 rounded-lg border-0 text-[0.95rem]');
  const off = !settings.keep;
  const recordable = (codec: RecordingCodec) =>
    recordingPairs.some((pair) => pair.codec === codec && canRecord(pair, supports));
  const containers = recordingPairs.filter((pair) => pair.codec === settings.codec);
  const lossy = lossyCodecs.includes(settings.codec);
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Checkbox
          id={keepId}
          checked={settings.keep}
          onCheckedChange={(checked) => onChange({ keep: checked === true })}
        />
        <Label htmlFor={keepId}>{labels.keepRecording}</Label>
        {/* A popover, not a hover card: it opens by tap and keyboard as well as by mouse. */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="-my-2 -ml-2 text-muted-foreground pointer-coarse:size-11"
              aria-label={labels.aboutRecording}
            >
              <Info aria-hidden="true" className="size-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            collisionPadding={8}
            data-phone-theme={theme}
            className={cn(styles.theme, styles.popup, 'w-64 rounded-xl p-3 text-sm')}
            aria-label={labels.aboutRecording}
          >
            {labels.aboutRecordingText}
          </PopoverContent>
        </Popover>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={(id) => <label htmlFor={id}>{labels.recordingCodec}</label>}>
          {(id) => (
            <NativeSelect
              id={id}
              className={field}
              disabled={off}
              value={settings.codec}
              onChange={(event) => {
                const codec = recordingCodecs.find((known) => known === event.target.value);
                if (codec === undefined) return;
                const pairs = recordingPairs.filter((pair) => pair.codec === codec);
                const pair = pairs.find((known) => canRecord(known, supports)) ?? pairs[0];
                if (pair !== undefined) onChange({ codec, container: pair.container });
              }}
            >
              {recordingCodecs.map((codec) => (
                <NativeSelectOption key={codec} value={codec} disabled={!recordable(codec)}>
                  {labels.codecs[codec] + (recordable(codec) ? '' : ` (${labels.unsupportedHere})`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={(id) => <label htmlFor={id}>{labels.recordingContainer}</label>}>
          {(id) => (
            <NativeSelect
              id={id}
              className={field}
              disabled={off}
              value={settings.container}
              onChange={(event) => {
                const pair = containers.find((known) => known.container === event.target.value);
                if (pair !== undefined) onChange({ container: pair.container });
              }}
            >
              {containers.map((pair) => (
                <NativeSelectOption
                  key={pair.container}
                  value={pair.container}
                  disabled={!canRecord(pair, supports)}
                >
                  {labels.containers[pair.container] +
                    (canRecord(pair, supports) ? '' : ` (${labels.unsupportedHere})`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={(id) => <label htmlFor={id}>{labels.recordingChannels}</label>}>
          {(id) => (
            <NativeSelect
              id={id}
              className={field}
              disabled={off}
              value={settings.channels}
              onChange={(event) =>
                onChange({ channels: event.target.value === 'mono' ? 'mono' : 'stereo' })
              }
            >
              <NativeSelectOption value="mono">{labels.channelsMono}</NativeSelectOption>
              <NativeSelectOption value="stereo">{labels.channelsStereo}</NativeSelectOption>
            </NativeSelect>
          )}
        </Field>
        <Field label={(id) => <label htmlFor={id}>{labels.recordingBitrate}</label>}>
          {(id) => (
            <NativeSelect
              id={id}
              className={field}
              disabled={off || !lossy}
              value={lossy ? String(settings.bitrate) : 'lossless'}
              onChange={(event) => {
                const bitrate = recordingBitrates.find(
                  (known) => String(known) === event.target.value,
                );
                if (bitrate !== undefined) onChange({ bitrate });
              }}
            >
              {lossy ? (
                recordingBitrates.map((bitrate) => (
                  <NativeSelectOption key={bitrate} value={String(bitrate)}>
                    {labels.kilobits(number.format(bitrate))}
                  </NativeSelectOption>
                ))
              ) : (
                <NativeSelectOption value="lossless">{labels.lossless}</NativeSelectOption>
              )}
            </NativeSelect>
          )}
        </Field>
        <Field label={(id) => <label htmlFor={id}>{labels.recordingSampleRate}</label>}>
          {(id) => (
            <NativeSelect
              id={id}
              className={field}
              disabled={off}
              value={String(settings.sampleRate)}
              onChange={(event) => {
                const sampleRate = recordingSampleRates.find(
                  (known) => String(known) === event.target.value,
                );
                if (sampleRate !== undefined) onChange({ sampleRate });
              }}
            >
              {recordingSampleRates.map((rate) => (
                <NativeSelectOption key={rate} value={String(rate)}>
                  {labels.kilohertz(number.format(rate / 1000))}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <Checkbox id={matchId} checked={false} disabled />
        <Label htmlFor={matchId} className="peer-disabled:opacity-60">
          {labels.matchCallAudio}
        </Label>
        <NotImplemented labels={labels} />
      </div>
    </div>
  );
}
