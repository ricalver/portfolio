/**
 * Tests for the phone card, driven through a fake adapter.
 *
 * @packageDocumentation
 */

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PhoneError, type PhoneSession, type WebPhoneConfig } from '../core/sip-adapter';
import { FakeAdapter } from '../testing/fake-adapter';
import { PhoneCard, dialKeys } from './PhoneCard';

const session: PhoneSession = {
  webSocketUrl: 'wss://example.com/sip?token=t',
  iceServers: [{ urls: 'turn:example.com:3478', username: 'u', credential: 'c' }],
  relayOnly: true,
  target: 'sip:ivr@example.com',
};

/** Renders the card with a fake adapter and a session source the test controls. */
function setUp(getSession: WebPhoneConfig['getSession'] = () => Promise.resolve(session)) {
  const adapters: FakeAdapter[] = [];
  const view = render(
    <PhoneCard
      config={{ getSession }}
      createAdapter={() => {
        const adapter = new FakeAdapter();
        adapters.push(adapter);
        return adapter;
      }}
      title="Sample IVR"
      footer={<a href="/privacy">Privacy notice</a>}
    />,
  );
  const latest = (): FakeAdapter => {
    const adapter = adapters.at(-1);
    if (adapter === undefined) throw new Error('no call placed');
    return adapter;
  };
  return { ...view, adapters, latest, user: userEvent.setup() };
}

const status = () => screen.getByRole('status');
const key = (name: string) => screen.getByRole('button', { name });

describe('PhoneCard', () => {
  it('starts ready, with the dial pad and mute off until a call is answered', () => {
    setUp();
    expect(screen.getByRole('heading', { name: 'Sample IVR' })).toBeInTheDocument();
    expect(status()).toHaveTextContent('Ready to call.');
    for (const name of dialKeys) expect(key(name)).toBeDisabled();
    expect(key('Mute')).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Privacy notice' })).toBeInTheDocument();
  });

  it('places a call with a fresh session and follows it to answered', async () => {
    const { latest, user } = setUp();
    await user.click(key('Call'));
    expect(latest().started).toEqual(session);
    expect(status()).toHaveTextContent('Connecting…');

    act(() => latest().emit({ type: 'connected' }));
    expect(status()).toHaveTextContent('Calling…');
    act(() => latest().emit({ type: 'progress' }));
    expect(status()).toHaveTextContent('Ringing…');
    act(() => latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));
    expect(status()).toHaveTextContent('Connected');
    expect(screen.getByText('0:00')).toBeInTheDocument();
    for (const name of dialKeys) expect(key(name)).toBeEnabled();
  });

  it('sends digits from the dial pad and the keyboard during a call', async () => {
    const { latest, user } = setUp();
    await user.click(key('Call'));
    act(() => latest().emit({ type: 'connected' }));
    act(() => latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));

    await user.click(key('4'));
    await user.keyboard('#9x');
    expect(latest().digits).toEqual(['4', '#', '9']);
  });

  it('mutes and unmutes', async () => {
    const { latest, user } = setUp();
    await user.click(key('Call'));
    act(() => latest().emit({ type: 'connected' }));
    act(() => latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));

    await user.click(key('Mute'));
    expect(key('Mute')).toHaveAttribute('aria-pressed', 'true');
    await user.click(key('Mute'));
    expect(key('Mute')).toHaveAttribute('aria-pressed', 'false');
    expect(latest().muted).toEqual([true, false]);
  });

  it('hangs up, then can call again with a new adapter', async () => {
    const { adapters, latest, user } = setUp();
    await user.click(key('Call'));
    act(() => latest().emit({ type: 'connected' }));
    await user.click(key('Hang up'));
    expect(latest().hangUps).toBe(1);
    expect(status()).toHaveTextContent('Hanging up…');
    act(() => latest().emit({ type: 'ended', by: 'you' }));
    expect(status()).toHaveTextContent('Call ended.');

    await user.click(key('Call'));
    expect(adapters).toHaveLength(2);
  });

  it('says when the other side hung up', async () => {
    const { latest, user } = setUp();
    await user.click(key('Call'));
    act(() => latest().emit({ type: 'connected' }));
    act(() => latest().emit({ type: 'ended', by: 'them' }));
    expect(status()).toHaveTextContent('The other side hung up.');
    expect(key('Call')).toBeEnabled();
  });

  it('explains a blocked microphone', async () => {
    const { latest, user } = setUp();
    await user.click(key('Call'));
    act(() => latest().emit({ type: 'failed', problem: 'microphone-blocked' }));
    expect(status()).toHaveTextContent('The microphone is blocked.');
  });

  it('says how long to wait when the site has no call token to give', async () => {
    const { adapters, user } = setUp(() => Promise.reject(new PhoneError('busy', 12)));
    await user.click(key('Call'));
    expect(status()).toHaveTextContent('The phone is busy. Try again in 12 seconds.');
    expect(adapters[0]?.started).toBeUndefined();
    expect(adapters[0]?.closed).toBe(true);
  });

  it('stops a call that is still getting its session', async () => {
    let resolve: (value: PhoneSession) => void = () => {};
    const { latest, user } = setUp(() => new Promise((done) => (resolve = done)));
    await user.click(key('Call'));
    await user.click(key('Hang up'));
    act(() => latest().emit({ type: 'ended', by: 'you' }));
    await act(async () => resolve(session));
    expect(latest().started).toBeUndefined();
    expect(status()).toHaveTextContent('Call ended.');
  });

  it('drops the call when it goes away', async () => {
    const { latest, unmount, user } = setUp();
    await user.click(key('Call'));
    unmount();
    expect(latest().closed).toBe(true);
  });
});
