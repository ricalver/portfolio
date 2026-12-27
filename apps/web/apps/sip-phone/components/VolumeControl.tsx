'use client';

/**
 * `VolumeControl`: the call's volume. Clicking anywhere on the bar jumps to that level, the
 * number beside it can be typed, and the speaker button mutes and unmutes.
 *
 * @packageDocumentation
 */

import { Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

/** Props of {@link VolumeControl}. */
export interface VolumeControlProps {
  /** The level, 0 to 100. */
  readonly volume: number;
  /** Whether the sound is muted; the level is kept for unmuting. */
  readonly muted: boolean;
  /** Called with a new level. */
  readonly onVolumeChange: (volume: number) => void;
  /** Called to mute or unmute. */
  readonly onMutedChange: (muted: boolean) => void;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/** A typed level, kept within 0 to 100, or `undefined` when it isn't a number. */
function levelFrom(text: string): number | undefined {
  if (text.trim() === '') return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : undefined;
}

/**
 * The volume row.
 *
 * @param props - See {@link VolumeControlProps}.
 * @returns The speaker button, the bar and the number.
 */
export function VolumeControl({
  volume,
  muted,
  onVolumeChange,
  onMutedChange,
  labels,
}: VolumeControlProps) {
  // What is typed, while the field has focus; the level itself otherwise.
  const [typed, setTyped] = useState<string | undefined>();
  const shown = muted ? 0 : volume;
  const change = (next: number) => {
    onVolumeChange(next);
    if (muted && next > 0) onMutedChange(false);
  };
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-9 shrink-0 rounded-[9px] text-muted-foreground hover:text-foreground"
        aria-label={labels.muteSound}
        aria-pressed={muted}
        onClick={() => onMutedChange(!muted)}
      >
        {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
      </Button>
      <Slider
        // A tall bar: the whole height takes clicks, so a click anywhere jumps to that level.
        className="h-7 cursor-pointer"
        thumbLabel={labels.volume}
        min={0}
        max={100}
        step={1}
        value={[shown]}
        onValueChange={([next]) => {
          if (next !== undefined) change(next);
        }}
      />
      <input
        data-slot="volume-input"
        type="number"
        inputMode="numeric"
        min={0}
        max={100}
        aria-label={labels.volumePercent}
        value={typed ?? String(shown)}
        onFocus={() => setTyped(String(shown))}
        onChange={(event) => {
          setTyped(event.target.value);
          const next = levelFrom(event.target.value);
          if (next !== undefined) change(next);
        }}
        onKeyDown={(event) => {
          // Enter ends the typing. Left alone, it would submit the phone's form and place a call.
          if (event.key !== 'Enter') return;
          event.preventDefault();
          setTyped(undefined);
        }}
        onBlur={() => setTyped(undefined)}
        className={cn(
          styles.well,
          'h-9 w-14 shrink-0 rounded-lg border-0 text-center text-base tabular-nums text-foreground',
          'appearance-none [&::-webkit-inner-spin-button]:appearance-none',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        )}
      />
    </div>
  );
}
