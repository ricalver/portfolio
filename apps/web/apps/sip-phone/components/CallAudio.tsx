'use client';

/**
 * `CallAudio`: the Audio tab of a recent call, which plays and saves the browser's own
 * recording of it.
 *
 * @packageDocumentation
 */

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CallRecording } from '@/apps/sip-phone/adapters/call-recorder';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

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
  return 'webm';
}

/**
 * A player and a download link for one call's recording.
 *
 * @param props - See {@link CallAudioProps}.
 * @returns The tab's content.
 */
export function CallAudio({ recording, address, startedAt, labels }: CallAudioProps) {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => {
    if (recording === undefined) return;
    const made = URL.createObjectURL(recording.blob);
    queueMicrotask(() => setUrl(made));
    return () => {
      URL.revokeObjectURL(made);
      setUrl(undefined);
    };
  }, [recording]);

  if (recording === undefined) {
    return <p className="m-0 text-sm text-muted-foreground">{labels.noRecording}</p>;
  }
  const name = labels.recordingOf.replace('{address}', address);
  const file = `call-${address.replace(/[^\w.-]+/g, '_')}-${new Date(startedAt)
    .toISOString()
    .replace(/[:.]/g, '-')}.${extension(recording.blob.type)}`;
  return (
    <div className={cn(styles.well, 'flex flex-col gap-2 rounded-lg p-2.5')}>
      <audio controls src={url} aria-label={name} className="w-full" preload="metadata" />
      {url === undefined ? null : (
        <a
          href={url}
          download={file}
          className="inline-flex items-center gap-1.5 self-start text-sm font-semibold"
        >
          <Download aria-hidden="true" className="size-4" />
          {labels.downloadRecording}
        </a>
      )}
    </div>
  );
}
