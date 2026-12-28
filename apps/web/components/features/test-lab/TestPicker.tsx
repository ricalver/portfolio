'use client';

/**
 * The menus that pick tests and browsers for a run on `/tests`.
 *
 * @packageDocumentation
 */

import { ChevronRightIcon, ChevronsUpDownIcon } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { countLabel, projectLabel, type TestCase } from '@/lib/test-runs/model';
import { ivrTests, smokeTests } from '@/lib/test-runs/selection';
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

/** Whether all, some or none of `tests` are picked. */
function checkedState(
  tests: readonly TestCase[],
  picked: ReadonlySet<string>,
): boolean | 'indeterminate' {
  const count = tests.filter((test) => picked.has(test.id)).length;
  return count === 0 ? false : count === tests.length ? true : 'indeterminate';
}

/** Groups tests by `key`, keeping suite order. */
function groupTests(
  tests: readonly TestCase[],
  key: (test: TestCase) => string,
): [string, TestCase[]][] {
  const groups = new Map<string, TestCase[]>();
  for (const test of tests) {
    const group = groups.get(key(test));
    if (group) group.push(test);
    else groups.set(key(test), [test]);
  }
  return [...groups];
}

const folderOf = (test: TestCase) => test.file.split('/')[0] ?? '';

/** A checkbox with its label, for one test or a group of them. */
function CheckRow({
  checked,
  onToggle,
  children,
}: {
  checked: boolean | 'indeterminate';
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-sm px-2 py-2 text-sm hover:bg-accent pointer-coarse:min-h-11 pointer-coarse:py-3"
    >
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={onToggle}
        className="mt-0.5 border-muted-foreground"
      />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </label>
  );
}

/** A folder or spec file in the tree: an arrow that opens it and a checkbox for all it holds. */
function TreeBranch({
  name,
  open,
  onOpenChange,
  checked,
  onToggle,
  count,
  children,
}: {
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  checked: boolean | 'indeterminate';
  onToggle: () => void;
  count: number;
  children: ReactNode;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} asChild>
      <li>
        <div className="flex items-start">
          <CollapsibleTrigger
            aria-label={`Contents of ${name}`}
            className="group grid size-9 shrink-0 cursor-pointer place-content-center rounded-sm hover:bg-accent pointer-coarse:size-11"
          >
            <ChevronRightIcon
              aria-hidden="true"
              className="size-4 group-data-[state=open]:rotate-90"
            />
          </CollapsibleTrigger>
          <CheckRow checked={checked} onToggle={onToggle}>
            <span className="font-semibold">{name}</span>{' '}
            <span className="text-muted-foreground">({count})</span>
          </CheckRow>
        </div>
        <CollapsibleContent asChild>
          <ul className="m-0 ml-4.5 list-none border-l border-border p-0 pl-2">{children}</ul>
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}

/** What both menus take: what is picked, and what to do when that changes. */
export interface MenuProps {
  /** Picked test ids or project names. */
  picked: ReadonlySet<string>;
  /** Gets the new picks. */
  onChange: (picked: Set<string>) => void;
  /** Locks the menu, as while a run plays. */
  disabled: boolean;
}

/**
 * A searchable tree of the suite: folders, their spec files, then tests. A checkbox picks one
 * test or everything in a file or folder. Searching opens the branches that match,
 * and the ones closed meanwhile open again with the next search.
 */
export function TestMenu({
  tests: suite,
  picked,
  onChange,
  disabled,
}: MenuProps & { tests: readonly TestCase[] }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(suite.map((test) => folderOf(test))),
  );
  /** Branches closed during a search. Apart from `open`, which returns when the search ends. */
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const smoke = useMemo(() => smokeTests(suite), [suite]);
  const ivr = useMemo(() => ivrTests(suite), [suite]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const found = suite.filter((test) => {
    const text = `${test.file} ${test.describe} ${test.title}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });

  const toggle = (tests: readonly TestCase[]) => {
    const next = new Set(picked);
    const remove = checkedState(tests, picked) === true;
    for (const { id } of tests) {
      if (remove) next.delete(id);
      else next.add(id);
    }
    onChange(next);
  };

  const branch = (path: string, name: string, tests: readonly TestCase[]) => ({
    name,
    count: tests.length,
    checked: checkedState(tests, picked),
    onToggle: () => toggle(tests),
    open: searching ? !closed.has(path) : open.has(path),
    onOpenChange: (isOpen: boolean) => {
      // While searching, the set holds what is closed instead of what is open.
      const update = searching ? setClosed : setOpen;
      update((current) => {
        const next = new Set(current);
        if (isOpen === searching) next.delete(path);
        else next.add(path);
        return next;
      });
    },
  });

  const search = (text: string) => {
    setQuery(text);
    setClosed(new Set());
  };

  const only = (tests: readonly TestCase[]) =>
    picked.size === tests.length && checkedState(tests, picked) === true;
  let value = countLabel(picked.size, 'test');
  if (only(ivr)) value = `IVR tests (${picked.size})`;
  if (only(smoke)) value = `Smoke tests (${picked.size})`;
  if (picked.size === suite.length) value = `All ${picked.size} tests`;

  return (
    <Popover onOpenChange={() => search('')}>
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
        className="flex max-h-(--radix-popover-content-available-height) w-[min(36rem,calc(100vw-2.5rem))] flex-col p-0"
      >
        <div className="border-b border-border p-2">
          <Input
            type="search"
            aria-label="Find tests"
            placeholder="Find tests…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => search(event.target.value)}
            className="h-10"
          />
        </div>
        <div className="max-h-80 min-h-0 flex-1 overflow-y-auto p-2">
          {searching ? null : (
            <div className="mb-2 flex flex-wrap border-b border-border pb-2">
              <CheckRow checked={checkedState(suite, picked)} onToggle={() => toggle(suite)}>
                All tests ({suite.length})
              </CheckRow>
              <CheckRow checked={checkedState(smoke, picked)} onToggle={() => toggle(smoke)}>
                Smoke tests ({smoke.length})
              </CheckRow>
              {ivr.length > 0 ? (
                <CheckRow checked={checkedState(ivr, picked)} onToggle={() => toggle(ivr)}>
                  IVR tests ({ivr.length})
                </CheckRow>
              ) : null}
            </div>
          )}
          {found.length === 0 ? (
            <p className="m-0 p-2 text-sm text-muted-foreground">No tests match.</p>
          ) : (
            <ul aria-label="Test suite" className="m-0 list-none p-0">
              {groupTests(found, folderOf).map(([folder, inFolder]) => (
                <TreeBranch key={folder} {...branch(folder, folder, inFolder)}>
                  {groupTests(inFolder, (test) => test.file).map(([spec, inSpec]) => (
                    <TreeBranch key={spec} {...branch(spec, spec.slice(folder.length + 1), inSpec)}>
                      {inSpec.map((test) => (
                        <li key={test.id} className="flex pl-5">
                          <CheckRow checked={picked.has(test.id)} onToggle={() => toggle([test])}>
                            {test.title}
                          </CheckRow>
                        </li>
                      ))}
                    </TreeBranch>
                  ))}
                </TreeBranch>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** A menu of the browser projects, with a checkbox for each. */
export function BrowserMenu({
  projects,
  picked,
  onChange,
  disabled,
}: MenuProps & { projects: readonly string[] }) {
  const id = useId();
  const names = projects.filter((project) => picked.has(project)).map(projectLabel);
  let value = names.join(', ') || 'None';
  if (names.length === projects.length) value = 'All browsers';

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
        {projects.map((project) => (
          <label
            key={project}
            htmlFor={`${id}-${project}`}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 hover:bg-accent"
          >
            <Checkbox
              id={`${id}-${project}`}
              checked={picked.has(project)}
              className="border-muted-foreground"
              onCheckedChange={(checked) => set(project, checked === true)}
            />
            {projectLabel(project)}
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}
