'use client';

/**
 * The menus that pick tests and browsers for a run on `/tests`.
 *
 * @packageDocumentation
 */

import { CheckIcon, ChevronsUpDownIcon, MinusIcon } from 'lucide-react';
import { useId, useMemo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { countLabel, smokeSelection } from '@/lib/test-runs/demo-run';
import { projectLabel, type RunFile, type TestCase } from '@/lib/test-runs/model';
import { cn } from '@/lib/utils';

/** A labeled button that opens a menu and shows what is picked. */
function PickerTrigger({
  label,
  value,
  disabled,
  className,
}: {
  label: string;
  value: string;
  disabled: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('grid min-w-0 gap-1.5', className)}>
      <span id={`${id}-label`} className="text-sm font-semibold">
        {label}
      </span>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          disabled={disabled}
          aria-labelledby={`${id}-label ${id}-value`}
          className="h-11 w-full justify-between text-base font-normal text-foreground"
        >
          <span id={`${id}-value`} className="truncate">
            {value}
          </span>
          <ChevronsUpDownIcon aria-hidden="true" className="opacity-60" />
        </Button>
      </PopoverTrigger>
    </div>
  );
}

type Checked = boolean | 'mixed';

/** A menu row with a check mark. `aria-checked` says what the mark shows. */
function CheckItem({
  value,
  checked,
  onToggle,
  children,
}: {
  value: string;
  checked: Checked;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <CommandItem
      value={value}
      onSelect={onToggle}
      aria-checked={checked}
      className="items-start py-2"
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 grid size-4 shrink-0 place-content-center rounded-[4px] border',
          checked && 'border-primary bg-primary text-primary-foreground',
        )}
      >
        {checked === 'mixed' ? (
          <MinusIcon className="size-3 text-current" />
        ) : checked ? (
          <CheckIcon className="size-3 text-current" />
        ) : null}
      </span>
      <span className="min-w-0">{children}</span>
    </CommandItem>
  );
}

/** Whether all, some or none of `tests` are picked. */
function checkedState(tests: readonly TestCase[], picked: ReadonlySet<string>): Checked {
  const count = tests.filter((test) => picked.has(test.id)).length;
  return count === 0 ? false : count === tests.length ? true : 'mixed';
}

/** Matches a menu row when it contains every typed word, in any order. */
function matchWords(value: string, search: string): number {
  const text = value.toLowerCase();
  const words = search.toLowerCase().split(/\s+/);
  return words.every((word) => text.includes(word)) ? 1 : 0;
}

/** Tests by spec file, in suite order. */
function groupByFile(tests: readonly TestCase[]): [string, TestCase[]][] {
  const groups = new Map<string, TestCase[]>();
  for (const test of tests) {
    const group = groups.get(test.file);
    if (group) group.push(test);
    else groups.set(test.file, [test]);
  }
  return [...groups];
}

/** What both menus take: the suite, what is picked, and what to do when that changes. */
export interface MenuProps {
  /** The suite to pick from. */
  file: RunFile;
  /** Picked test ids or project names. */
  picked: ReadonlySet<string>;
  /** Gets the new picks. */
  onChange: (picked: Set<string>) => void;
  /** Locks the menu, as while a run plays. */
  disabled: boolean;
}

/**
 * A searchable menu of every test, grouped by spec file. Whole files, the smoke tests or all
 * tests can be picked at once.
 */
export function TestMenu({ file, picked, onChange, disabled }: MenuProps) {
  const specs = useMemo(() => groupByFile(file.tests), [file]);
  const smoke = useMemo(() => {
    const { testIds } = smokeSelection(file);
    return file.tests.filter((test) => testIds.has(test.id));
  }, [file]);

  const toggle = (tests: readonly TestCase[]) => {
    const next = new Set(picked);
    const remove = checkedState(tests, picked) === true;
    for (const { id } of tests) {
      if (remove) next.delete(id);
      else next.add(id);
    }
    onChange(next);
  };

  const onlySmoke = picked.size === smoke.length && checkedState(smoke, picked) === true;
  let value = countLabel(picked.size, 'test');
  if (onlySmoke) value = `Smoke tests (${picked.size})`;
  if (picked.size === file.tests.length) value = `All ${picked.size} tests`;

  return (
    <Popover>
      <PickerTrigger
        label="Tests"
        value={value}
        disabled={disabled}
        className="flex-1 basis-64 sm:max-w-sm"
      />
      <PopoverContent
        align="start"
        collisionPadding={20}
        aria-label="Pick tests"
        className="w-[min(36rem,calc(100vw-2.5rem))] p-0"
      >
        <Command filter={matchWords} label="Search tests">
          <CommandInput placeholder="Search tests…" className="text-base md:text-sm" />
          <CommandList label="Tests to run" className="max-h-80">
            <CommandEmpty>No tests match.</CommandEmpty>
            <CommandGroup heading="Quick picks">
              <CheckItem
                value="quick all tests"
                checked={checkedState(file.tests, picked)}
                onToggle={() => toggle(file.tests)}
              >
                All tests ({file.tests.length})
              </CheckItem>
              <CheckItem
                value="quick smoke tests"
                checked={checkedState(smoke, picked)}
                onToggle={() => toggle(smoke)}
              >
                Smoke tests ({smoke.length})
              </CheckItem>
            </CommandGroup>
            {specs.map(([spec, tests]) => (
              <CommandGroup key={spec} heading={spec}>
                <CheckItem
                  value={`${spec} all`}
                  checked={checkedState(tests, picked)}
                  onToggle={() => toggle(tests)}
                >
                  <span className="font-semibold">
                    All of {spec.split('/').at(-1)} ({tests.length})
                  </span>
                </CheckItem>
                {tests.map((test) => (
                  <CheckItem
                    key={test.id}
                    value={`${spec} ${test.describe} ${test.title} ${test.id}`}
                    checked={picked.has(test.id)}
                    onToggle={() => toggle([test])}
                  >
                    {test.title}
                  </CheckItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** A menu of the browser projects, with a checkbox for each. */
export function BrowserMenu({ file, picked, onChange, disabled }: MenuProps) {
  const id = useId();
  const names = file.projects.filter((project) => picked.has(project)).map(projectLabel);
  let value = names.join(', ') || 'None';
  if (names.length === file.projects.length) value = 'All browsers and the API';

  const set = (project: string, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(project);
    else next.delete(project);
    onChange(next);
  };

  return (
    <Popover>
      <PickerTrigger
        label="Browsers"
        value={value}
        disabled={disabled}
        className="flex-1 basis-48 sm:max-w-xs"
      />
      <PopoverContent align="start" aria-label="Pick browsers" className="w-64 p-2">
        {file.projects.map((project) => (
          <label
            key={project}
            htmlFor={`${id}-${project}`}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 hover:bg-accent"
          >
            <Checkbox
              id={`${id}-${project}`}
              checked={picked.has(project)}
              onCheckedChange={(checked) => set(project, checked === true)}
            />
            {project === 'api' ? 'API (no browser)' : projectLabel(project)}
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}
