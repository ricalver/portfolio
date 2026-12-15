import { render, screen } from '@testing-library/react';
import { site } from '@/lib/site';
import HomePage from './page';

describe('HomePage placeholder', () => {
  it('renders a single top-level heading', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Portfolio');
  });

  it('links to the source repository', () => {
    render(<HomePage />);
    expect(screen.getByRole('link', { name: /source on github/i })).toHaveAttribute(
      'href',
      site.repoUrl,
    );
  });
});
