'use client';

/**
 * `ThemeField` and `LogSizeField`: how the phone looks, and the hook that keeps those choices in
 * this browser. A theme only picks which colors `phone.module.css` uses; the components stay the
 * same.
 *
 * @packageDocumentation
 */

import { createContext, useContext, useEffect, useId, useState } from 'react';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import { readStored, writeStored } from '@/apps/sip-phone/core/local-store';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

/**
 * The phone's color themes: navy glass (always dark), light, high contrast, or light and dark
 * following the site.
 */
export type PhoneTheme = 'navy' | 'light' | 'contrast' | 'site';

/** The phone's look, as the visitor chose it. */
export interface LookSettings {
  /** The color theme. */
  readonly theme: PhoneTheme;
  /** The font size in the Logs and Flow tabs, in pixels. */
  readonly logSize: number;
}

/** Where the choices are kept, in localStorage. */
export const lookKey = 'sip-phone:look';

/** The themes, in the order the settings list them. */
export const phoneThemes: readonly PhoneTheme[] = ['navy', 'light', 'contrast', 'site'];

/** The text sizes the Logs and Flow tabs offer, in pixels. */
export const logSizes: readonly number[] = [11, 12, 13, 14, 15, 16];

/** The look before the visitor changes anything. */
export const defaultLook: LookSettings = { theme: 'navy', logSize: 12 };

/**
 * Reads stored choices, keeping the default for anything missing or not understood.
 *
 * @param saved - The stored text, if any.
 * @returns The choices.
 */
export function readLookSettings(saved: string | null): LookSettings {
  let value: unknown;
  try {
    value = saved === null ? undefined : JSON.parse(saved);
  } catch {
    value = undefined;
  }
  const stored =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    theme: phoneThemes.find((theme) => theme === stored.theme) ?? defaultLook.theme,
    logSize: logSizes.find((size) => size === stored.logSize) ?? defaultLook.logSize,
  };
}

/**
 * The look choices, kept in this browser's localStorage.
 *
 * @returns The choices, and a function that changes some of them.
 */
export function useLookSettings(): [LookSettings, (change: Partial<LookSettings>) => void] {
  const [look, setLook] = useState(defaultLook);
  useEffect(() => {
    // Read after hydration, so the server and the first render agree.
    const saved = readLookSettings(readStored(lookKey));
    queueMicrotask(() => setLook(saved));
  }, []);
  const change = (next: Partial<LookSettings>) => {
    setLook((current) => {
      const updated = { ...current, ...next };
      writeStored(lookKey, JSON.stringify(updated));
      return updated;
    });
  };
  return [look, change];
}

/**
 * The theme for parts that render outside the phone's window, such as the address list.
 * Put its value in their `data-phone-theme`.
 */
export const PhoneThemeContext = createContext<PhoneTheme>(defaultLook.theme);

/**
 * The theme the phone uses now, for a part that renders outside its window.
 *
 * @returns The theme.
 */
export function usePhoneTheme(): PhoneTheme {
  return useContext(PhoneThemeContext);
}

/** Props of {@link ThemeField} and {@link LogSizeField}. */
export interface LookFieldProps {
  /** The choices now. */
  readonly look: LookSettings;
  /** Changes some of them. */
  readonly onChange: (change: Partial<LookSettings>) => void;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

const field = cn(styles.well, 'h-10 rounded-lg border-0 text-[0.95rem]');

/**
 * The theme picker.
 *
 * @param props - See {@link LookFieldProps}.
 * @returns The field, for the settings dialog.
 */
export function ThemeField({ look, onChange, labels }: LookFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id}>{labels.theme}</label>
      <NativeSelect
        id={id}
        className={field}
        value={look.theme}
        onChange={(event) =>
          onChange({ theme: phoneThemes.find((theme) => theme === event.target.value) ?? 'navy' })
        }
      >
        {phoneThemes.map((theme) => (
          <NativeSelectOption key={theme} value={theme}>
            {labels.themes[theme]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

/**
 * The text size picker for the Logs and Flow tabs.
 *
 * @param props - See {@link LookFieldProps}.
 * @returns The field, for the settings dialog.
 */
export function LogSizeField({ look, onChange, labels }: LookFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <label htmlFor={id}>{labels.logSize}</label>
        <span className="w-20">
          <NativeSelect
            id={id}
            className={field}
            value={String(look.logSize)}
            onChange={(event) =>
              onChange({
                logSize: logSizes.find((size) => String(size) === event.target.value) ?? 12,
              })
            }
          >
            {logSizes.map((size) => (
              <NativeSelectOption key={size} value={String(size)}>
                {new Intl.NumberFormat('en-US').format(size)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </span>
      </div>
      <p
        className="m-0 font-mono text-(length:--phone-log-size) text-muted-foreground"
        translate="no"
      >
        INVITE sip:ivr SIP/2.0
      </p>
    </div>
  );
}
