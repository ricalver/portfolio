/**
 * Tests for the phone widget, driven through a fake adapter.
 *
 * @packageDocumentation
 */

import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  PhoneError,
  type PhoneSession,
  type WebPhoneConfig,
} from '@/apps/sip-phone/core/sip-adapter';
import { FakeAdapter } from './fake-adapter';
import { FakeAudioContext } from './fake-audio';
import {
  PhoneWidget,
  dialKeys,
  microphoneNoticeDelayMs,
} from '@/apps/sip-phone/components/PhoneWidget';

const session: PhoneSession = {
  webSocketUrl: 'wss://example.com/sip?token=t',
  iceServers: [{ urls: 'turn:example.com:3478', username: 'u', credential: 'c' }],
  relayOnly: true,
  target: 'sip:ivr@example.com',
};

const apps = [
  { name: 'Sample IVR', uri: 'sip:ivr@example.com' },
  { name: 'Echo', uri: 'sip:echo@example.com' },
] as const;

interface SetUpOptions {
  readonly getSession?: WebPhoneConfig['getSession'];
  /** Leave each microphone request waiting until the test answers it. */
  readonly holdMicrophone?: boolean;
  readonly fakeTimers?: boolean;
}

/** Renders the widget, opens it, and hands back the fake adapters it made. */
async function setUp({
  getSession = () => Promise.resolve(session),
  holdMicrophone = false,
  fakeTimers = false,
}: SetUpOptions = {}) {
  const adapters: FakeAdapter[] = [];
  const sessions = vi.fn(getSession);
  const view = render(
    <PhoneWidget
      config={{ getSession: sessions }}
      createAdapter={() => {
        const adapter = new FakeAdapter(!holdMicrophone);
        adapters.push(adapter);
        return adapter;
      }}
      apps={apps}
      title="IVR demo"
      about={<p>About this phone</p>}
      help={<p>How to call</p>}
      footer={<a href="/privacy">Privacy notice</a>}
      problemHelp={{ 'no-webrtc': <a href="https://example.com/webrtc">WebRTC setup</a> }}
    />,
  );
  const latest = (): FakeAdapter => {
    const adapter = adapters.at(-1);
    if (adapter === undefined) throw new Error('no call placed');
    return adapter;
  };
  const user = userEvent.setup(fakeTimers ? { advanceTimers: vi.advanceTimersByTime } : {});
  await user.click(screen.getByRole('button', { name: 'Open the phone' }));
  return { ...view, adapters, latest, sessions, user };
}

/** The status line: the first live region, before the keys-sent output. */
const status = () => {
  const [line] = screen.getAllByRole('status');
  if (line === undefined) throw new Error('no status line');
  return line;
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const address = () => screen.getByRole('combobox', { name: 'Call' });

/** Places a call and answers it. */
async function answer(phone: Awaited<ReturnType<typeof setUp>>) {
  await phone.user.click(button('Call'));
  act(() => phone.latest().emit({ type: 'connected' }));
  act(() => phone.latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));
}

describe('PhoneWidget', () => {
  afterEach(() => vi.useRealTimers());

  it('starts as a corner button with a hint, then opens to the panel', async () => {
    const user = userEvent.setup();
    render(
      <PhoneWidget
        config={{ getSession: () => Promise.resolve(session) }}
        createAdapter={() => new FakeAdapter()}
        apps={apps}
        title="IVR demo"
        about={null}
        help={null}
      />,
    );
    expect(screen.queryByRole('heading', { name: 'IVR demo' })).not.toBeInTheDocument();
    expect(screen.getByText('Try me!')).toBeInTheDocument();
    const open = button('Open the phone');
    expect(open).toHaveAttribute('aria-expanded', 'false');

    await user.click(open);
    expect(screen.getByRole('heading', { name: 'IVR demo' })).toBeVisible();
    expect(screen.queryByText('Try me!')).not.toBeInTheDocument();
  });

  it('is ready to call the first app, with no dial pad before the call', async () => {
    await setUp();
    expect(status()).toHaveTextContent('Ready to call.');
    expect(address()).toHaveValue('sip:ivr@example.com');
    expect(screen.queryByRole('group', { name: 'Dial pad' })).not.toBeInTheDocument();
    expect(button('Mute')).toBeDisabled();
    expect(screen.getByRole('slider', { name: 'Volume' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy notice' })).toBeInTheDocument();
  });

  it('suggests every app on focus and filters them as the visitor types', async () => {
    const { user } = await setUp();
    await user.click(address());
    expect(screen.getAllByRole('option')).toHaveLength(2);
    await user.clear(address());
    await user.type(address(), 'echo');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await user.click(screen.getByRole('option', { name: /Echo/ }));
    expect(address()).toHaveValue('sip:echo@example.com');
  });

  it('calls an address the visitor typed', async () => {
    const { sessions, user } = await setUp();
    await user.clear(address());
    await user.type(address(), 'sip:alice@sip.example.org{Enter}');
    expect(sessions).toHaveBeenCalledWith('sip:alice@sip.example.org');
  });

  it('waits for the microphone before it gets a session, then rolls out the dial pad', async () => {
    const phone = await setUp({ holdMicrophone: true });
    await phone.user.click(button('Call'));
    expect(status()).toHaveTextContent('Waiting for the microphone…');
    expect(phone.sessions).not.toHaveBeenCalled();
    expect(address()).toBeDisabled();
    const pad = screen.getByRole('group', { name: 'Dial pad' });
    for (const name of dialKeys) expect(within(pad).getByRole('button', { name })).toBeDisabled();

    await act(async () => phone.latest().grantMicrophone());
    expect(phone.sessions).toHaveBeenCalledWith('sip:ivr@example.com');
    expect(phone.latest().started).toEqual(session);
    expect(status()).toHaveTextContent('Connecting…');
  });

  it('shows the microphone level once the browser hands over the microphone, until the call ends', async () => {
    FakeAudioContext.reset();
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const meter = () => screen.queryByRole('meter', { name: 'Microphone level' });
    const phone = await setUp({ holdMicrophone: true });
    expect(meter()).toBeNull();
    await phone.user.click(button('Call'));
    expect(meter()).toBeNull();
    await act(async () => phone.latest().grantMicrophone());
    expect(meter()).toHaveAttribute('aria-valuenow', '0');
    expect(FakeAudioContext.made[0]?.sources).toEqual([phone.latest().microphone]);
    act(() => phone.latest().emit({ type: 'ended', by: 'them' }));
    expect(meter()).toBeNull();
    expect(FakeAudioContext.made[0]?.closed).toBe(true);
    vi.unstubAllGlobals();
  });

  it('shows the microphone notice after two seconds without permission', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const phone = await setUp({ holdMicrophone: true, fakeTimers: true });
    await phone.user.click(button('Call'));
    expect(screen.queryByRole('button', { name: 'Microphone permission needed' })).toBeNull();
    act(() => vi.advanceTimersByTime(microphoneNoticeDelayMs));
    const notice = button('Microphone permission needed');

    await phone.user.click(notice);
    expect(screen.getByText(/This phone needs your microphone/)).toBeInTheDocument();
    expect(screen.getByText(/Chrome or Edge:/)).toBeInTheDocument();
  });

  it('keeps the notice after the browser refuses the microphone', async () => {
    const phone = await setUp({ holdMicrophone: true });
    await phone.user.click(button('Call'));
    await act(async () => phone.latest().denyMicrophone());
    expect(status()).toHaveTextContent('The microphone is blocked.');
    expect(phone.sessions).not.toHaveBeenCalled();
    expect(button('Microphone permission needed')).toBeInTheDocument();
    expect(address()).toBeEnabled();
  });

  it('follows a call to answered', async () => {
    const phone = await setUp();
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'connected' }));
    expect(status()).toHaveTextContent('Calling…');
    act(() => phone.latest().emit({ type: 'progress' }));
    expect(status()).toHaveTextContent('Ringing…');
    act(() => phone.latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));
    expect(status()).toHaveTextContent('Connected');
    expect(screen.getByText('0:00')).toBeInTheDocument();
  });

  it('sends digits from the dial pad and the keyboard, and shows them', async () => {
    const phone = await setUp();
    await answer(phone);
    await phone.user.click(button('4'));
    await phone.user.keyboard('#9x');
    expect(phone.latest().digits).toEqual(['4', '#', '9']);
    expect(screen.getByRole('status', { name: 'Keys sent' })).toHaveTextContent('4#9');
  });

  it('mutes and unmutes', async () => {
    const phone = await setUp();
    await answer(phone);
    await phone.user.click(button('Mute'));
    expect(button('Mute')).toHaveAttribute('aria-pressed', 'true');
    await phone.user.click(button('Mute'));
    expect(phone.latest().muted).toEqual([true, false]);
  });

  it('hangs up, then can call again with a new adapter and a clear key history', async () => {
    const phone = await setUp();
    await answer(phone);
    await phone.user.click(button('1'));
    await phone.user.click(button('Hang up'));
    expect(phone.latest().hangUps).toBe(1);
    expect(status()).toHaveTextContent('Hanging up…');
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    expect(status()).toHaveTextContent('Call ended.');
    expect(screen.queryByRole('group', { name: 'Dial pad' })).not.toBeInTheDocument();

    await phone.user.click(button('Call'));
    expect(phone.adapters).toHaveLength(2);
    expect(screen.getByRole('status', { name: 'Keys sent' })).toHaveTextContent('');
  });

  it('swaps in a new Call button after a hang-up, so the hang-up click cannot submit it', async () => {
    // In a browser, React re-renders inside the click; if Hang up turned into the submit
    // button in place, the click's default action would submit the form and call again.
    const phone = await setUp();
    await answer(phone);
    const hangUp = button('Hang up');
    await phone.user.click(hangUp);
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    expect(button('Call')).not.toBe(hangUp);
    expect(hangUp).not.toBeInTheDocument();
    expect(phone.sessions).toHaveBeenCalledOnce();
  });

  it('says how long to wait when the site has no call token to give', async () => {
    const phone = await setUp({ getSession: () => Promise.reject(new PhoneError('busy', 12)) });
    await phone.user.click(button('Call'));
    expect(status()).toHaveTextContent('The phone is busy. Try again in 12 seconds.');
    expect(phone.adapters[0]?.started).toBeUndefined();
    expect(phone.adapters[0]?.closed).toBe(true);
  });

  it('says when the audio could not get through', async () => {
    const phone = await setUp();
    await answer(phone);
    act(() => phone.latest().emit({ type: 'failed', problem: 'audio' }));
    expect(status()).toHaveTextContent('its audio could not get through');
  });

  it('explains a far end without WebRTC, with the help the host gave for it', async () => {
    const phone = await setUp();
    expect(screen.queryByRole('link', { name: 'WebRTC setup' })).not.toBeInTheDocument();
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'failed', problem: 'no-webrtc' }));
    expect(status()).toHaveTextContent('does not take calls from browsers');
    expect(screen.getByRole('link', { name: 'WebRTC setup' })).toHaveAttribute(
      'href',
      'https://example.com/webrtc',
    );
    // The help belongs to that failure, so the next call clears it.
    await phone.user.click(button('Call'));
    expect(screen.queryByRole('link', { name: 'WebRTC setup' })).not.toBeInTheDocument();
  });

  it('keeps the call going when minimized', async () => {
    const phone = await setUp();
    await answer(phone);
    await phone.user.click(button('Minimize the phone'));
    expect(screen.getByRole('heading', { name: 'IVR demo', hidden: true })).not.toBeVisible();
    const reopen = button('Open the phone, call in progress');
    expect(reopen).toHaveFocus();
    expect(phone.latest().closed).toBe(false);
    await phone.user.click(reopen);
    expect(status()).toHaveTextContent('Connected');
  });

  it('opens About, Help and Settings from its menu, and Settings turns the hint off', async () => {
    const { user } = await setUp();
    for (const [item, text] of [
      ['About', 'About this phone'],
      ['Help', 'How to call'],
    ] as const) {
      await user.click(button('Phone menu'));
      await user.click(screen.getByRole('menuitem', { name: item }));
      expect(within(screen.getByRole('dialog', { name: item })).getByText(text)).toBeVisible();
      await user.keyboard('{Escape}');
    }
    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    const hints = screen.getByRole('checkbox', { name: /Show the hint/ });
    expect(hints).toBeChecked();
    await user.click(hints);
    expect(window.localStorage.getItem('sip-phone:hints')).toBe('off');
  });

  it('drops the call when it goes away', async () => {
    const phone = await setUp();
    await phone.user.click(button('Call'));
    phone.unmount();
    expect(phone.latest().closed).toBe(true);
  });
});
