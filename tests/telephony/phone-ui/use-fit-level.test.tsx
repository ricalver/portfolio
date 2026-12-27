/**
 * Tests of `useFitLevel`: the controls fold a step at a time until they fit the box's height,
 * and unfold once the room an earlier step took is back. jsdom lays nothing out, so the box's
 * height and each level's need are set by the test.
 */

import { render } from '@testing-library/react';
import { useRef } from 'react';
import { useFitLevel } from '@/apps/sip-phone/react/use-fit-level';

/** Heights each level needs: 0 takes 300, then each fold saves 40. */
const needs = [300, 260, 220, 180, 140];

function Folding({ room, content = 'idle' }: { readonly room: number; readonly content?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const level = useFitLevel({
    box,
    need: () => needs[Number(box.current?.dataset.level ?? 0)],
    last: needs.length - 1,
    content,
  });
  return (
    <div
      ref={(element) => {
        box.current = element;
        if (element !== null)
          Object.defineProperty(element, 'clientHeight', { value: room, configurable: true });
      }}
      data-level={level}
      data-testid="box"
    />
  );
}

const shown = () => document.querySelector('[data-testid=box]')?.getAttribute('data-level');

describe('useFitLevel', () => {
  it('stays unfolded while everything fits', () => {
    render(<Folding room={320} />);
    expect(shown()).toBe('0');
  });

  it('folds just far enough to fit, and no further', () => {
    render(<Folding room={230} />);
    expect(shown()).toBe('2');
  });

  it('stops at the last level when even that does not fit', () => {
    render(<Folding room={100} />);
    expect(shown()).toBe('4');
  });

  it('unfolds as the room grows back, a step for each height that fits again', () => {
    const { rerender } = render(<Folding room={150} />);
    expect(shown()).toBe('4');
    rerender(<Folding room={190} />);
    expect(shown()).toBe('3');
    rerender(<Folding room={270} />);
    expect(shown()).toBe('1');
    rerender(<Folding room={400} />);
    expect(shown()).toBe('0');
  });

  it('does not unfold into a height it measured as too tall', () => {
    const { rerender } = render(<Folding room={230} />);
    rerender(<Folding room={250} />);
    expect(shown()).toBe('2');
  });

  it('measures again when the content changes, such as when a call starts', () => {
    const { rerender } = render(<Folding room={230} />);
    rerender(<Folding room={230} content="call" />);
    expect(shown()).toBe('2');
  });
});
