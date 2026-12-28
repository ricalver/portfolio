/**
 * Unit tests for the error pages: what shows when a whole page, or the layout, fails.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import ErrorPage from '@/app/error';
import GlobalError from '@/app/global-error';

describe('error page', () => {
  it('says what happened, with a retry and the way home', () => {
    render(<ErrorPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
  });

  it('brings its own document when the layout itself failed', () => {
    const markup = renderToStaticMarkup(<GlobalError />);
    expect(markup).toMatch(/^<html lang="en"/);
    expect(markup).toContain('<title>Something went wrong | ');
    expect(markup).toContain('Go to the home page');
  });
});
