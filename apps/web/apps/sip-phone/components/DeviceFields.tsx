'use client';

/**
 * `DeviceFields`: the microphone and speaker lists, with the microphone's live level, for the
 * microphone alert and the settings dialog.
 *
 * @packageDocumentation
 */

import { useId } from 'react';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import { useAudioLevel } from '@/apps/sip-phone/react/use-audio-level';
import {
  useMicrophonePreview,
  type MediaDevicesControl,
} from '@/apps/sip-phone/react/use-media-devices';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

/** The list value for the browser's own choice; device ids are never empty. */
const browserDefault = '';

/** Props of {@link DeviceFields}. */
export interface DeviceFieldsProps {
  /** The devices and choices. */
  readonly devices: MediaDevicesControl;
  /** The microphone's level, 0 to 1, or `undefined` while nothing listens. */
  readonly level: number | undefined;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/**
 * The device lists.
 *
 * @param props - See {@link DeviceFieldsProps}.
 * @returns Two labeled lists, or a note in place of the speaker list, and the level.
 */
export function DeviceFields({ devices, level, labels }: DeviceFieldsProps) {
  const microphoneId = useId();
  const speakerId = useId();
  const levelId = useId();
  const field = cn(styles.well, 'h-10 rounded-lg border-0 text-[0.95rem]');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={microphoneId}>{labels.microphone}</label>
        <NativeSelect
          id={microphoneId}
          className={field}
          value={devices.microphoneId ?? browserDefault}
          onChange={(event) => devices.setMicrophoneId(event.target.value || undefined)}
        >
          <NativeSelectOption value={browserDefault}>{labels.defaultDevice}</NativeSelectOption>
          {devices.microphones.map(({ id, label }) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {devices.canPickSpeaker ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={speakerId}>{labels.speaker}</label>
          <NativeSelect
            id={speakerId}
            className={field}
            value={devices.speakerId ?? browserDefault}
            onChange={(event) => devices.setSpeakerId(event.target.value || undefined)}
          >
            <NativeSelectOption value={browserDefault}>{labels.defaultDevice}</NativeSelectOption>
            {devices.speakers.map(({ id, label }) => (
              <NativeSelectOption key={id} value={id}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      ) : (
        <p className="m-0 text-muted-foreground">{labels.systemOutput}</p>
      )}
      {level === undefined ? null : (
        <div className="flex flex-col gap-1">
          <span id={levelId}>{labels.speakToTest}</span>
          <div
            role="meter"
            aria-labelledby={levelId}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(level * 100)}
            className={cn(styles.well, 'h-2 overflow-hidden rounded-full')}
          >
            <div
              className="h-full origin-left bg-green-400 transition-transform duration-100 motion-reduce:transition-none"
              style={{ transform: `scaleX(${level})` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** Props of {@link DevicePicker}. */
export interface DevicePickerProps {
  /** The devices and choices. */
  readonly devices: MediaDevicesControl;
  /** The call's microphone, while there is a call: its level is shown instead of a preview. */
  readonly callMicrophone: MediaStream | undefined;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/**
 * The device lists with a live level. Without a call it opens the chosen microphone while
 * shown, and lets go of it when closed.
 *
 * @param props - See {@link DevicePickerProps}.
 * @returns The lists and the level.
 */
export function DevicePicker({ devices, callMicrophone, labels }: DevicePickerProps) {
  const preview = useMicrophonePreview(callMicrophone === undefined, devices.microphoneId);
  const stream = callMicrophone ?? preview;
  const level = useAudioLevel(stream);
  return (
    <DeviceFields
      devices={devices}
      level={stream === undefined ? undefined : level}
      labels={labels}
    />
  );
}
