'use client';

/**
 * `DeviceFields`: the microphone and speaker lists, with the microphone's live level, for the
 * microphone alert and the settings dialog.
 *
 * @packageDocumentation
 */

import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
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
  /** Shows the lists but lets nothing be chosen, while calls go without the microphone. */
  readonly disabled?: boolean;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/**
 * The device lists.
 *
 * @param props - See {@link DeviceFieldsProps}.
 * @returns Two labeled lists, or a note in place of the speaker list, and the level.
 */
export function DeviceFields({ devices, level, disabled = false, labels }: DeviceFieldsProps) {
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
          disabled={disabled}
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
            disabled={disabled}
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
      {/* Always in place, so starting a test doesn't change the dialog's size. */}
      <div className={cn('flex flex-col gap-1', level === undefined && 'opacity-60')}>
        <span id={levelId}>{labels.speakToTest}</span>
        <div
          role="meter"
          aria-labelledby={levelId}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round((level ?? 0) * 100)}
          className={cn(styles.well, 'h-2 overflow-hidden rounded-full')}
        >
          <div
            className="h-full origin-left bg-green-400 transition-transform duration-100 motion-reduce:transition-none"
            style={{ transform: `scaleX(${level ?? 0})` }}
          />
        </div>
      </div>
    </div>
  );
}

/** Props of {@link DevicePicker}. */
export interface DevicePickerProps {
  /** The devices and choices. */
  readonly devices: MediaDevicesControl;
  /** The call's microphone, while there is a call: its level is shown instead of a preview. */
  readonly callMicrophone: MediaStream | undefined;
  /** Shows the lists and the test button disabled. */
  readonly disabled?: boolean;
  /** False while the lists are out of sight, such as on another settings tab: ends the test. */
  readonly shown?: boolean;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/**
 * The device lists with a live level. During a call it shows the call's microphone. Without one
 * it opens the chosen microphone only after the visitor presses Test microphone, and lets go of
 * it when they stop the test, or close or leave the lists.
 *
 * @param props - See {@link DevicePickerProps}.
 * @returns The lists and the level.
 */
export function DevicePicker({
  devices,
  callMicrophone,
  disabled = false,
  shown = true,
  labels,
}: DevicePickerProps) {
  const [testingChosen, setTesting] = useState(false);
  if (testingChosen && !shown) setTesting(false);
  const testing = testingChosen && !disabled;
  const inCall = callMicrophone !== undefined;
  const preview = useMicrophonePreview(testing && !inCall, devices.microphoneId);
  const stream = callMicrophone ?? (testing ? preview : undefined);
  const level = useAudioLevel(stream);
  return (
    <div className="flex flex-col gap-3">
      <DeviceFields
        devices={devices}
        level={stream === undefined ? undefined : level}
        disabled={disabled}
        labels={labels}
      />
      {inCall ? null : (
        <Button
          type="button"
          variant="outline"
          aria-pressed={testing}
          disabled={disabled}
          className={cn(styles.key, 'h-10 self-start rounded-lg border-0 px-4')}
          onClick={() => setTesting((now) => !now)}
        >
          {labels.testMicrophone}
        </Button>
      )}
    </div>
  );
}
