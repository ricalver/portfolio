'use client';

/**
 * `useMediaDevices`: the visitor's microphones and speakers, and which of each the phone uses.
 *
 * Browsers name devices only after the microphone has been allowed, so the lists stay empty
 * until {@link MediaDevicesControl.allow} succeeds (or an earlier grant still holds). Speakers
 * can only be picked where the browser has `HTMLMediaElement.setSinkId`; elsewhere calls play
 * through the system's output.
 *
 * @packageDocumentation
 */

import { useCallback, useEffect, useState } from 'react';
import { microphoneProblem } from '@/apps/sip-phone/adapters/jssip';
import type { CallProblem } from '@/apps/sip-phone/core/call-state';

/** One device the visitor can pick. */
export interface MediaDeviceOption {
  /** The browser's id for it, passed back as a `deviceId` constraint or to `setSinkId`. */
  readonly id: string;
  /** Its name, such as `USB headset`. */
  readonly label: string;
}

/** How asking for the microphone went: granted, or the problem that stopped it. */
export type AllowResult = 'granted' | Extract<CallProblem, 'microphone-blocked' | 'no-microphone'>;

/**
 * Whether the page may use the microphone: `granted`, `prompt` (the browser will ask),
 * `denied`, or `unknown` where the browser won't say.
 */
export type MicrophonePermission = PermissionState | 'unknown';

/** What {@link useMediaDevices} gives the phone. */
export interface MediaDevicesControl {
  /** The microphones, once the browser names them. */
  readonly microphones: readonly MediaDeviceOption[];
  /** The speakers, once the browser names them; empty where they can't be picked. */
  readonly speakers: readonly MediaDeviceOption[];
  /** True once the browser has named the devices. */
  readonly listed: boolean;
  /** Whether the page may use the microphone, kept up to date as the visitor changes it. */
  readonly permission: MicrophonePermission;
  /** Whether the browser lets a page pick the speaker. */
  readonly canPickSpeaker: boolean;
  /** The chosen microphone; `undefined` is the browser's default. */
  readonly microphoneId: string | undefined;
  /** The chosen speaker; `undefined` is the browser's default. */
  readonly speakerId: string | undefined;
  /** Picks a microphone. */
  readonly setMicrophoneId: (id: string | undefined) => void;
  /** Picks a speaker. */
  readonly setSpeakerId: (id: string | undefined) => void;
  /**
   * Brings up the browser's microphone prompt, lets go of the microphone at once, then lists
   * the devices.
   */
  readonly allow: () => Promise<AllowResult>;
}

/** The browser's media devices, or `undefined` outside a secure page. */
function mediaDevices(): MediaDevices | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
}

/** Devices of one kind as options, leaving out unnamed ones and the `default` alias. */
function optionsOf(devices: readonly MediaDeviceInfo[], kind: MediaDeviceKind) {
  return devices
    .filter((device) => device.kind === kind && device.label !== '')
    .filter((device) => device.deviceId !== 'default' && device.deviceId !== 'communications')
    .map((device) => ({ id: device.deviceId, label: device.label }));
}

/**
 * Lists the visitor's devices and keeps the lists up to date as they plug things in.
 *
 * @returns The lists, the choices and a way to ask for the microphone.
 */
export function useMediaDevices(): MediaDevicesControl {
  const [microphones, setMicrophones] = useState<readonly MediaDeviceOption[]>([]);
  const [speakers, setSpeakers] = useState<readonly MediaDeviceOption[]>([]);
  const [microphoneId, setMicrophoneId] = useState<string | undefined>();
  const [speakerId, setSpeakerId] = useState<string | undefined>();
  const [canPickSpeaker, setCanPickSpeaker] = useState(false);
  const [permission, setPermission] = useState<MicrophonePermission>('unknown');

  const refresh = useCallback(async () => {
    const devices = mediaDevices();
    if (devices === undefined) return;
    const all = await devices.enumerateDevices();
    const named = optionsOf(all, 'audioinput');
    setMicrophones(named);
    // A chosen device that was unplugged gives way to the default, as the lists show.
    const still = (options: readonly MediaDeviceOption[]) => (id: string | undefined) =>
      options.some((option) => option.id === id) ? id : undefined;
    setMicrophoneId(still(named));
    // Browsers name devices only once the microphone is allowed.
    if (named.length > 0) setPermission('granted');
    const pick =
      typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
    setCanPickSpeaker(pick);
    const outputs = pick ? optionsOf(all, 'audiooutput') : [];
    setSpeakers(outputs);
    setSpeakerId(still(outputs));
  }, []);

  useEffect(() => {
    const devices = mediaDevices();
    if (devices === undefined) return;
    // Names show up at once when an earlier visit already allowed the microphone.
    queueMicrotask(() => void refresh());
    devices.addEventListener('devicechange', refresh);
    // Not every browser can be asked about the microphone; those stay `unknown`.
    let status: PermissionStatus | undefined;
    const follow = () => {
      if (status !== undefined) setPermission(status.state);
    };
    navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((answer) => {
        status = answer;
        follow();
        answer.addEventListener('change', follow);
      })
      .catch(() => undefined);
    return () => {
      devices.removeEventListener('devicechange', refresh);
      status?.removeEventListener('change', follow);
    };
  }, [refresh]);

  const allow = useCallback(async (): Promise<AllowResult> => {
    const devices = mediaDevices();
    if (devices === undefined) return 'microphone-blocked';
    try {
      const stream = await devices.getUserMedia({ audio: true, video: false });
      for (const track of stream.getTracks()) track.stop();
    } catch (error) {
      if (microphoneProblem(error) === 'no-microphone') return 'no-microphone';
      setPermission('denied');
      return 'microphone-blocked';
    }
    setPermission('granted');
    await refresh();
    return 'granted';
  }, [refresh]);

  return {
    microphones,
    speakers,
    listed: microphones.length > 0,
    permission,
    canPickSpeaker,
    microphoneId,
    speakerId,
    setMicrophoneId,
    setSpeakerId,
    allow,
  };
}

/**
 * Opens the chosen microphone while `on`, so a settings screen can show its level before a
 * call. The stream is let go when `on` turns false, the choice changes, or the component goes.
 *
 * @param on - Whether to listen now.
 * @param deviceId - The microphone to open; the default when `undefined`.
 * @returns The stream while it is open.
 */
export function useMicrophonePreview(on: boolean, deviceId: string | undefined) {
  const [stream, setStream] = useState<MediaStream | undefined>();
  useEffect(() => {
    const devices = mediaDevices();
    if (!on || devices === undefined) return;
    let open: MediaStream | undefined;
    let gone = false;
    const audio = deviceId === undefined ? true : { deviceId: { exact: deviceId } };
    devices.getUserMedia({ audio, video: false }).then(
      (next) => {
        if (gone) {
          for (const track of next.getTracks()) track.stop();
          return;
        }
        open = next;
        setStream(next);
      },
      () => undefined,
    );
    return () => {
      gone = true;
      for (const track of open?.getTracks() ?? []) track.stop();
      setStream(undefined);
    };
  }, [on, deviceId]);
  return stream;
}
