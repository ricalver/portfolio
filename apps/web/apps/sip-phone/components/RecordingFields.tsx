'use client';

/**
 * `RecordingFields`: the settings for the visitor's own copy of each call, and the hook that
 * keeps them in this browser. They change only that copy, never what the far end records.
 *
 * @packageDocumentation
 */

import { useEffect, useId, useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import {
  defaultRecordingSettings,
  type RecordingChannels,
  type RecordingFormat,
  type RecordingSettings,
} from '@/apps/sip-phone/adapters/call-recorder';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

/** Where the settings are kept, in localStorage. */
export const recordingKey = 'sip-phone:recording';

const formats: readonly RecordingFormat[] = ['opus', 'wav'];
const channelChoices: readonly RecordingChannels[] = ['stereo', 'mono'];

/**
 * Reads stored settings, keeping the default for anything missing or not understood.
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
  return {
    keep: typeof stored.keep === 'boolean' ? stored.keep : defaultRecordingSettings.keep,
    format: pick(formats, stored.format, defaultRecordingSettings.format),
    channels: pick(channelChoices, stored.channels, defaultRecordingSettings.channels),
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
    // Read after hydration, so the server and the first render agree.
    const saved = readRecordingSettings(window.localStorage.getItem(recordingKey));
    queueMicrotask(() => setSettings(saved));
  }, []);
  const change = (next: Partial<RecordingSettings>) => {
    setSettings((current) => {
      const updated = { ...current, ...next };
      window.localStorage.setItem(recordingKey, JSON.stringify(updated));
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
}

/**
 * The fields for the visitor's own recording: whether to keep it, its format and its channels.
 *
 * @param props - See {@link RecordingFieldsProps}.
 * @returns The fields, for the settings dialog.
 */
export function RecordingFields({ settings, onChange, labels }: RecordingFieldsProps) {
  const keepId = useId();
  const formatId = useId();
  const channelsId = useId();
  const field = cn(styles.well, 'h-10 rounded-lg border-0 text-[0.95rem]');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Checkbox
          id={keepId}
          checked={settings.keep}
          onCheckedChange={(checked) => onChange({ keep: checked === true })}
        />
        <Label htmlFor={keepId}>{labels.keepRecording}</Label>
      </div>
      {settings.keep ? (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={formatId}>{labels.recordingFormat}</label>
            <NativeSelect
              id={formatId}
              className={field}
              value={settings.format}
              onChange={(event) =>
                onChange({ format: event.target.value === 'wav' ? 'wav' : 'opus' })
              }
            >
              <NativeSelectOption value="opus">{labels.formatOpus}</NativeSelectOption>
              <NativeSelectOption value="wav">{labels.formatWav}</NativeSelectOption>
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={channelsId}>{labels.recordingChannels}</label>
            <NativeSelect
              id={channelsId}
              className={field}
              value={settings.channels}
              onChange={(event) =>
                onChange({ channels: event.target.value === 'mono' ? 'mono' : 'stereo' })
              }
            >
              <NativeSelectOption value="stereo">{labels.channelsStereo}</NativeSelectOption>
              <NativeSelectOption value="mono">{labels.channelsMono}</NativeSelectOption>
            </NativeSelect>
          </div>
        </>
      ) : null}
      <p className="m-0 text-sm text-muted-foreground">{labels.recordingNote}</p>
    </div>
  );
}
