'use client';

/**
 * `AddressField`: where the visitor picks or types the SIP address to call. It suggests the
 * host app's demo apps and filters them as the visitor types, but takes any address.
 *
 * @packageDocumentation
 */

import { useId, useState } from 'react';
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from '@/components/ui/autocomplete';
import type { PhoneLabels } from './labels';

/** A demo app the phone suggests. */
export interface PhoneApp {
  /** What the app is called, such as `Sample IVR`. */
  readonly name: string;
  /** Its SIP address, such as `sip:ivr@example.com`. */
  readonly uri: string;
}

/** Props of {@link AddressField}. */
export interface AddressFieldProps {
  /** The apps to suggest. */
  readonly apps: readonly PhoneApp[];
  /** The address in the field. */
  readonly value: string;
  /** Called with each change, typed or picked. */
  readonly onValueChange: (value: string) => void;
  /** Locks the field, such as during a call. */
  readonly disabled: boolean;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/**
 * Whether `app` matches what is in the field. An app's own full address matches every app, so
 * the list still offers the others when the field holds the default.
 */
function matches(apps: readonly PhoneApp[], app: PhoneApp, query: string): boolean {
  const text = query.trim().toLowerCase();
  if (text === '' || apps.some((each) => each.uri.toLowerCase() === text)) return true;
  return `${app.name} ${app.uri}`.toLowerCase().includes(text);
}

/**
 * The address field.
 *
 * @param props - See {@link AddressFieldProps}.
 * @returns The labeled field and its suggestions.
 */
export function AddressField({ apps, value, onValueChange, disabled, labels }: AddressFieldProps) {
  const id = useId();
  const labelId = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label id={labelId} htmlFor={id} className="text-sm font-medium">
        {labels.address}
      </label>
      <Autocomplete
        items={apps}
        value={value}
        onValueChange={(next) => onValueChange(next)}
        open={open && !disabled}
        onOpenChange={setOpen}
        openOnInputClick
        itemToStringValue={(app: PhoneApp) => app.uri}
        filter={(app: PhoneApp, query) => matches(apps, app, query)}
      >
        <AutocompleteInput
          id={id}
          name="address"
          autoComplete="off"
          spellCheck={false}
          translate="no"
          placeholder={labels.addressPlaceholder}
          triggerLabel={labels.suggestions}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          className="font-mono text-base md:text-sm"
        />
        <AutocompleteContent>
          <AutocompleteEmpty>{labels.noSuggestions}</AutocompleteEmpty>
          <AutocompleteList aria-labelledby={labelId}>
            {(app: PhoneApp) => (
              <AutocompleteItem key={app.uri} value={app}>
                <span className="font-medium">{app.name}</span>
                <span className="font-mono text-xs text-muted-foreground" translate="no">
                  {app.uri}
                </span>
              </AutocompleteItem>
            )}
          </AutocompleteList>
        </AutocompleteContent>
      </Autocomplete>
    </div>
  );
}
