'use client';

// Adapted from shadcn/ui's combobox (new-york-v4), with Base UI's Autocomplete in place of its
// Combobox: the input holds free text, and the list only suggests values for it.

import * as React from 'react';
import { Autocomplete as AutocompletePrimitive } from '@base-ui/react/autocomplete';
import { ChevronDownIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group';

const Autocomplete = AutocompletePrimitive.Root;

function AutocompleteInput({
  className,
  disabled = false,
  showTrigger = true,
  triggerLabel = 'Show suggestions',
  leading,
  groupRef,
  ...props
}: AutocompletePrimitive.Input.Props & {
  showTrigger?: boolean;
  triggerLabel?: string;
  // Added here: fixed text before the input, such as a URI scheme the field leaves out.
  leading?: React.ReactNode;
  // Added here: the whole field, so the list can line up with it rather than the input.
  groupRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <InputGroup ref={groupRef} className={cn('w-auto', className)} data-disabled={disabled}>
      {leading === undefined ? null : (
        <InputGroupAddon align="inline-start">
          <InputGroupText>{leading}</InputGroupText>
        </InputGroupAddon>
      )}
      <AutocompletePrimitive.Input render={<InputGroupInput disabled={disabled} />} {...props} />
      {showTrigger && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            variant="ghost"
            asChild
            data-slot="input-group-button"
            disabled={disabled}
          >
            <AutocompletePrimitive.Trigger aria-label={triggerLabel}>
              <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground" />
            </AutocompletePrimitive.Trigger>
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

function AutocompleteContent({
  className,
  side = 'bottom',
  sideOffset = 6,
  align = 'start',
  anchor,
  // Added here: 'fixed' for a field that is fixed on the screen itself.
  positionMethod = 'absolute',
  ...props
}: AutocompletePrimitive.Popup.Props &
  Pick<
    AutocompletePrimitive.Positioner.Props,
    'side' | 'align' | 'sideOffset' | 'anchor' | 'positionMethod'
  >) {
  return (
    <AutocompletePrimitive.Portal>
      <AutocompletePrimitive.Positioner
        {...(anchor === undefined ? {} : { anchor })}
        positionMethod={positionMethod}
        side={side}
        sideOffset={sideOffset}
        align={align}
        className="isolate z-50"
      >
        <AutocompletePrimitive.Popup
          data-slot="autocomplete-content"
          className={cn(
            'group/autocomplete-content relative max-h-96 w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-md bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
            className,
          )}
          {...props}
        />
      </AutocompletePrimitive.Positioner>
    </AutocompletePrimitive.Portal>
  );
}

function AutocompleteList({ className, ...props }: AutocompletePrimitive.List.Props) {
  return (
    <AutocompletePrimitive.List
      data-slot="autocomplete-list"
      className={cn(
        'max-h-[min(--spacing(80),var(--available-height))] scroll-py-1 overflow-y-auto p-1 data-empty:p-0',
        className,
      )}
      {...props}
    />
  );
}

function AutocompleteItem({ className, ...props }: AutocompletePrimitive.Item.Props) {
  return (
    <AutocompletePrimitive.Item
      data-slot="autocomplete-item"
      className={cn(
        'relative flex w-full cursor-default flex-col items-start gap-0.5 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

function AutocompleteEmpty({ className, ...props }: AutocompletePrimitive.Empty.Props) {
  return (
    <AutocompletePrimitive.Empty
      data-slot="autocomplete-empty"
      className={cn(
        'hidden w-full px-2 py-2 text-sm text-muted-foreground group-data-empty/autocomplete-content:flex',
        className,
      )}
      {...props}
    />
  );
}

export {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
};
