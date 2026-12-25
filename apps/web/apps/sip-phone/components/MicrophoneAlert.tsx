'use client';

/**
 * `MicrophoneAlert`: the banner the phone drops when it can't have the microphone, whether the
 * browser hasn't been asked yet, the visitor said no, or the browser blocks it.
 *
 * Its button brings up the browser's own prompt. Once allowed, it lists the microphones and
 * speakers with a live level, and Done closes it. When the browser refuses without asking,
 * the steps to unblock it appear in the same banner.
 *
 * @packageDocumentation
 */

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { MediaDevicesControl } from '@/apps/sip-phone/react/use-media-devices';
import { DevicePicker } from './DeviceFields';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

/** Why the phone has no microphone. */
export type MicrophoneTrouble =
  /** The call's own request is waiting on the browser's prompt. */
  | 'waiting'
  /** The visitor or the browser refused it. */
  | 'blocked'
  /** The browser found none. */
  | 'missing';

/** Props of {@link MicrophoneAlert}. */
export interface MicrophoneAlertProps {
  /** Why the phone has no microphone. */
  readonly trouble: MicrophoneTrouble;
  /** The devices and choices. */
  readonly devices: MediaDevicesControl;
  /** Called by Done, once the microphone is allowed. */
  readonly onDone: () => void;
  /** Start with the steps to unblock it, because the browser just refused without asking. */
  readonly unblocking?: boolean;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/** How to unblock the microphone in the common browsers and systems. */
export function UnblockSteps() {
  return (
    <div className="flex flex-col gap-2">
      <ol className="m-0 flex list-decimal flex-col gap-1 pl-5">
        <li>
          <b>Chrome or Edge:</b> select the site controls icon left of the address and turn on{' '}
          <b>Microphone</b>.
        </li>
        <li>
          <b>Firefox:</b> select the crossed-out microphone in the address bar and remove the block.
        </li>
        <li>
          <b>Safari:</b> choose Safari, then Settings for This Website, and set <b>Microphone</b> to
          Allow.
        </li>
      </ol>
      <p className="m-0">
        Then turn the microphone on again. Still blocked? Your system may keep browsers from the
        microphone: on Windows, open Settings, Privacy &amp; security, Microphone; on a Mac, System
        Settings, Privacy &amp; Security, Microphone.
      </p>
    </div>
  );
}

/**
 * The microphone alert.
 *
 * @param props - See {@link MicrophoneAlertProps}.
 * @returns The banner.
 */
export function MicrophoneAlert({
  trouble,
  devices,
  onDone,
  unblocking = false,
  labels,
}: MicrophoneAlertProps) {
  const [step, setStep] = useState<'ask' | 'unblock' | 'devices'>(unblocking ? 'unblock' : 'ask');
  const [asking, setAsking] = useState(false);
  const allow = async () => {
    setAsking(true);
    const result = await devices.allow();
    setAsking(false);
    setStep(result === 'granted' ? 'devices' : 'unblock');
  };
  return (
    <div
      role="group"
      aria-label={labels.microphoneAlert}
      className={cn(
        styles.ask,
        'flex flex-col gap-3 rounded-xl p-3.5 text-[0.92rem] leading-snug',
        'animate-in fade-in-0 slide-in-from-top-5 duration-300 motion-reduce:animate-none',
      )}
    >
      {step === 'devices' ? (
        <>
          <DevicePicker devices={devices} callMicrophone={undefined} labels={labels} />
          <Button
            type="button"
            className={cn(styles.askButton, 'h-10 rounded-lg font-semibold')}
            onClick={onDone}
          >
            {labels.done}
          </Button>
        </>
      ) : (
        <>
          <p role="alert" className="m-0">
            {trouble === 'missing' ? labels.problems['no-microphone'] : labels.microphoneNeeded}{' '}
            {trouble === 'waiting' ? labels.microphoneWaiting : null}
          </p>
          {step === 'unblock' ? <UnblockSteps /> : null}
          {trouble === 'waiting' ? null : (
            <Button
              type="button"
              className={cn(styles.askButton, 'h-10 rounded-lg font-semibold')}
              disabled={asking}
              onClick={() => void allow()}
            >
              {labels.allowMicrophone}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
