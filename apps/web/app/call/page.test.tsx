/**
 * Tests for the `/call` page: shown only where the phone is switched on.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import CallPage from './page';

vi.mock('next/server', () => ({ connection: () => Promise.resolve() }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const voiceOn = {
  VOICE_ENABLED: 'true',
  VOICE_TOKEN_SECRET: 'a'.repeat(32),
  VOICE_TURN_SECRET: 'b'.repeat(32),
};

afterEach(() => vi.unstubAllEnvs());

describe('/call', () => {
  it('is not found while the phone is off', async () => {
    vi.stubEnv('VOICE_ENABLED', 'false');
    await expect(CallPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('shows the phone and the IVR menu when the phone is on', async () => {
    for (const [name, value] of Object.entries(voiceOn)) vi.stubEnv(name, value);
    render(await CallPage());
    expect(
      screen.getByRole('heading', { level: 1, name: 'Call the sample IVR' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Call' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'The menu' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'privacy notice' })).toHaveAttribute(
      'href',
      '/privacy',
    );
  });
});
