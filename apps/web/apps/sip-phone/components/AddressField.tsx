'use client';

/**
 * `AddressField`: where the visitor picks or types the SIP address to call. It suggests the
 * host app's demo apps and filters them as the visitor types, but takes any address. `sip:`
 * sits before the field rather than in it: {@link withScheme} adds it back when calling.
 *
 * @packageDocumentation
 */

import { useId, useRef, useState } from 'react';
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from '@/components/ui/autocomplete';
import { cn } from '@/lib/utils';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';
import { usePhoneTheme } from './LookFields';

/** A demo app the phone suggests. */
export interface PhoneApp {
  /** What the app is called, such as `Sample IVR`. */
  readonly name: string;
  /** Its SIP address, such as `sip:ivr@example.com`. */
  readonly uri: string;
  /** True for an app that calls the phone back, such as the call return app. */
  readonly callsBack?: boolean;
}

/** Props of {@link AddressField}. */
export interface AddressFieldProps {
  /** The apps to suggest. */
  readonly apps: readonly PhoneApp[];
  /** The address in the field, without `sip:`. */
  readonly value: string;
  /** Called with each change, typed or picked. */
  readonly onValueChange: (value: string) => void;
  /** Locks the field, such as during a call. */
  readonly disabled: boolean;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/** The scheme shown before the field. */
const scheme = 'sip:';

/**
 * The address without a leading `sip:`, as the field shows it. `sips:` stays.
 *
 * @param address - Such as `sip:ivr@example.com`.
 * @returns Such as `ivr@example.com`.
 */
export function withoutScheme(address: string): string {
  return address.replace(/^\s*sip:/i, '');
}

/**
 * The address to call: what is in the field, with `sip:` added unless it names a scheme.
 *
 * @param text - What is in the field, such as `ivr@example.com`.
 * @returns Such as `sip:ivr@example.com`.
 */
export function withScheme(text: string): string {
  const trimmed = text.trim();
  return /^sips?:/i.test(trimmed) ? trimmed : `${scheme}${trimmed}`;
}

/**
 * Whether `app` matches what is in the field. An app's own full address matches every app, so
 * the list still offers the others when the field holds the default.
 */
function matches(apps: readonly PhoneApp[], app: PhoneApp, query: string): boolean {
  const text = withScheme(query).toLowerCase();
  if (query.trim() === '' || apps.some((each) => each.uri.toLowerCase() === text)) return true;
  const typed = query.trim().toLowerCase();
  return `${app.name} ${app.uri}`.toLowerCase().includes(typed);
}

/**
 * The address field.
 *
 * @param props - See {@link AddressFieldProps}.
 * @returns The field with `sip:` before it, and its suggestions.
 */
export function AddressField({ apps, value, onValueChange, disabled, labels }: AddressFieldProps) {
  const id = useId();
  const theme = usePhoneTheme();
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  return (
    <Autocomplete
      items={apps}
      value={value}
      onValueChange={(next) => onValueChange(withoutScheme(next))}
      open={open && !disabled}
      onOpenChange={setOpen}
      openOnInputClick
      itemToStringValue={(app: PhoneApp) => withoutScheme(app.uri)}
      filter={(app: PhoneApp, query) => matches(apps, app, query)}
    >
      <AutocompleteInput
        id={id}
        groupRef={field}
        name="address"
        aria-label={labels.address}
        autoComplete="off"
        spellCheck={false}
        translate="no"
        placeholder={labels.addressPlaceholder}
        triggerLabel={labels.suggestions}
        leading={<span translate="no">{scheme}</span>}
        disabled={disabled}
        onFocus={() => setOpen(true)}
        className={cn(
          styles.well,
          'h-12 rounded-[10px] border-0 text-base',
          'has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-ring',
          // Locked during a call, the field still reads at full contrast: the scheme and the address.
          '[&_[data-slot=input-group-addon]]:opacity-100',
          '[&_input]:h-12 [&_input]:font-mono [&_input]:text-base [&_input]:disabled:opacity-100 [&_input]:disabled:text-muted-foreground',
        )}
      />
      <AutocompleteContent
        anchor={field}
        data-phone-theme={theme}
        className={cn(styles.theme, styles.popup, 'ring-0')}
      >
        <AutocompleteEmpty>{labels.noSuggestions}</AutocompleteEmpty>
        <AutocompleteList aria-label={labels.suggestions}>
          {(app: PhoneApp) => (
            <AutocompleteItem key={app.uri} value={app} className="px-3 py-2">
              <span className="font-medium">{app.name}</span>
              <span className="font-mono text-xs text-muted-foreground" translate="no">
                {app.uri}
              </span>
            </AutocompleteItem>
          )}
        </AutocompleteList>
      </AutocompleteContent>
    </Autocomplete>
  );
}
