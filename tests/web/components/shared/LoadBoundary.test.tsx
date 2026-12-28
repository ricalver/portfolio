/**
 * Unit tests for what shows when a part of a page does not load.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import { LoadBoundary, LoadFailed } from '@/components/shared/LoadBoundary';

// React logs each error a boundary catches.
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

function Broken(): never {
  throw new Error('chunk 42 did not load');
}

describe('LoadBoundary', () => {
  it('replaces only the part that failed, and offers to reload', () => {
    render(
      <>
        <h1>The page</h1>
        <LoadBoundary fallback={<LoadFailed>The charts did not load.</LoadFailed>}>
          <Broken />
        </LoadBoundary>
      </>,
    );
    expect(screen.getByRole('heading', { name: 'The page' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('The charts did not load.');
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
  });

  it('leaves a part that loads alone', () => {
    render(
      <LoadBoundary fallback={<p>Failed</p>}>
        <p>Charts</p>
      </LoadBoundary>,
    );
    expect(screen.getByText('Charts')).toBeInTheDocument();
    expect(screen.queryByText('Failed')).not.toBeInTheDocument();
  });
});
