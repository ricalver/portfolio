/**
 * Tests for the phone widget, driven through a fake adapter.
 *
 * @packageDocumentation
 */

import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  PhoneError,
  type PhoneSession,
  type WebPhoneConfig,
} from '@/apps/sip-phone/core/sip-adapter';
import { FakeAdapter } from './fake-adapter';
import { FakeAudioContext } from './fake-audio';
import { hintDelayMs, hintShownMs } from '@/apps/sip-phone/components/PhoneLauncher';
import {
  PhoneWidget,
  dialKeys,
  edgeRoom,
  edgeShift,
  microphoneNoticeDelayMs,
  type PhoneWidgetProps,
} from '@/apps/sip-phone/components/PhoneWidget';
import { requestPhoneOpen } from '@/apps/sip-phone/core/open-request';
import { useMediaDevices } from '@/apps/sip-phone/react/use-media-devices';
import { moveStep } from '@/apps/sip-phone/react/use-movable';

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
  readonly topInset?: () => number;
  readonly startRecording?: PhoneWidgetProps['startRecording'];
  readonly apps?: PhoneWidgetProps['apps'];
}

/** Renders the widget, opens it, and hands back the fake adapters it made. */
async function setUp({
  getSession = () => Promise.resolve(session),
  holdMicrophone = false,
  fakeTimers = false,
  topInset,
  startRecording,
  apps: shownApps = apps,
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
      apps={shownApps}
      title="IVR Demo"
      about={<p>About this phone</p>}
      help={<p>How to call</p>}
      footer={<a href="/privacy">Privacy notice</a>}
      problemHelp={{ 'no-webrtc': <a href="https://example.com/webrtc">WebRTC setup</a> }}
      {...(topInset === undefined ? {} : { topInset })}
      {...(startRecording === undefined ? {} : { startRecording })}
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
/** A button of the Settings dialog's menu of sections, such as Audio. */
const section = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('button', {
    name,
  });

const button = (name: string | RegExp, hidden = false) =>
  screen.getByRole('button', { name, hidden });
const address = () => screen.getByRole('combobox', { name: 'Address' });
const panel = () => screen.getByRole('region', { name: 'IVR Demo' });
const banner = () => screen.getByRole('alert');

/** Gives `element` a layout box, which jsdom leaves at zero. */
function layOut(
  element: HTMLElement,
  box: {
    left: number;
    top: number | (() => number);
    width: number;
    height: () => number;
  },
) {
  const value = (part: number | (() => number)) => (typeof part === 'number' ? part : part());
  Object.defineProperties(element, {
    offsetLeft: { get: () => box.left, configurable: true },
    offsetTop: { get: () => value(box.top), configurable: true },
    offsetWidth: { get: () => box.width, configurable: true },
    offsetHeight: { get: box.height, configurable: true },
  });
}

/** A `ResizeObserver` the test triggers by hand, since jsdom lays nothing out. */
class ResizeObserverFake {
  static readonly all = new Set<ResizeObserverFake>();
  private readonly watched = new Set<Element>();
  constructor(private readonly callback: ResizeObserverCallback) {
    ResizeObserverFake.all.add(this);
  }
  observe(element: Element) {
    this.watched.add(element);
  }
  unobserve(element: Element) {
    this.watched.delete(element);
  }
  disconnect() {
    this.watched.clear();
    ResizeObserverFake.all.delete(this);
  }
  /** Reports that `element` changed size to everything watching it. */
  static resize(element: Element) {
    for (const observer of ResizeObserverFake.all) {
      if (observer.watched.has(element))
        observer.callback([], observer as unknown as ResizeObserver);
    }
  }
}

/** A fake `navigator.mediaDevices`: one microphone and one speaker, named once allowed. */
function fakeMediaDevices(allow: () => Promise<void> = () => Promise.resolve()) {
  let allowed = false;
  const stop = vi.fn();
  const devices = {
    getUserMedia: vi.fn(async () => {
      await allow();
      allowed = true;
      return { getTracks: () => [{ stop }] } as unknown as MediaStream;
    }),
    enumerateDevices: vi.fn(
      async () =>
        [
          { kind: 'audioinput', deviceId: 'default', label: allowed ? 'Default' : '' },
          { kind: 'audioinput', deviceId: 'usb-mic', label: allowed ? 'USB headset' : '' },
          { kind: 'audiooutput', deviceId: 'usb-out', label: allowed ? 'USB headset' : '' },
        ] as MediaDeviceInfo[],
    ),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(navigator, 'mediaDevices', { value: devices, configurable: true });
  return { devices, stop };
}

/** Waits until the phone has asked for `count` sessions. */
async function waitForSession(phone: Awaited<ReturnType<typeof setUp>>, count: number) {
  await vi.waitFor(() => expect(phone.sessions).toHaveBeenCalledTimes(count));
}

/** Places a call and answers it. */
async function answer(phone: Awaited<ReturnType<typeof setUp>>) {
  await phone.user.click(button('Call'));
  act(() => phone.latest().emit({ type: 'connected' }));
  act(() => phone.latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));
}

describe('requestPhoneOpen', () => {
  const widget = (
    <PhoneWidget
      config={{ getSession: () => Promise.resolve(session) }}
      createAdapter={() => new FakeAdapter()}
      apps={apps}
      title="IVR Demo"
      about={null}
      help={null}
    />
  );

  it('opens the phone from anywhere on the page and moves the focus into it', () => {
    render(widget);
    expect(screen.queryByRole('region', { name: 'IVR Demo' })).toBeNull();
    act(() => requestPhoneOpen());
    expect(panel()).toBeVisible();
    expect(panel()).toHaveFocus();
  });

  it('opens a phone that loads after the request, once', () => {
    requestPhoneOpen();
    const first = render(widget);
    expect(panel()).toBeVisible();
    first.unmount();
    render(widget);
    expect(screen.queryByRole('region', { name: 'IVR Demo' })).toBeNull();
  });

  it('gives the focus back to a phone that is already open', () => {
    render(
      <>
        <button type="button">Elsewhere</button>
        {widget}
      </>,
    );
    act(() => requestPhoneOpen());
    act(() => button('Elsewhere').focus());
    act(() => requestPhoneOpen());
    expect(panel()).toHaveFocus();
  });
});

/** The Settings dialog's header width in a laptop's window: jsdom lays nothing out. */
const headerWidth = 448;

describe('PhoneWidget', () => {
  it('folds the controls rather than scroll when the window is short', async () => {
    // jsdom lays nothing out: every part takes 60 px, and the window has room for 100.
    const restore = [
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60),
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100),
    ];
    try {
      const phone = await setUp();
      // The volume is a button beside the microphone's, and the bar opens from it.
      expect(screen.queryByRole('slider', { name: 'Volume' })).not.toBeInTheDocument();
      await phone.user.click(button('Volume'));
      expect(await screen.findByRole('slider', { name: 'Volume' })).toBeInTheDocument();
      await phone.user.keyboard('{Escape}');
      // In a call, the dial pad is a button too, left of the address.
      await answer(phone);
      expect(screen.queryByRole('group', { name: 'Dial pad' })).not.toBeInTheDocument();
      await phone.user.click(button('Dial pad'));
      const pad = await screen.findByRole('group', { name: 'Dial pad' });
      await phone.user.click(within(pad).getByRole('button', { name: '5' }));
      expect(phone.latest().digits).toEqual(['5']);
      // The call's button keeps its name, though it shows only its icon.
      expect(button('Hang up')).toBeInTheDocument();
    } finally {
      for (const spy of restore) spy.mockRestore();
    }
  });

  beforeEach(() => vi.stubGlobal('ResizeObserver', ResizeObserverFake));
  // With no width the Settings menu would fold into its burger button, as it does when the
  // dialog is too narrow for it; give its header a laptop's room.
  const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset['slot'] === 'dialog-header' ? headerWidth : 0;
      },
    });
  });
  afterEach(() => {
    if (clientWidth !== undefined)
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.localStorage.clear();
    window.sessionStorage.clear();
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('starts as a corner button, then opens to the window with focus in it', async () => {
    const phone = await setUp();
    expect(button('Minimize the phone')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'IVR Demo' })).toBeVisible();
    expect(panel()).toHaveFocus();
    await phone.user.click(button('Minimize the phone'));
    expect(button('Open the phone')).toHaveAttribute('aria-expanded', 'false');
    expect(button('Open the phone')).toHaveFocus();
  });

  it('slides the hint out after each page load, after a wait, and back in', () => {
    vi.useFakeTimers();
    const hint = () => screen.getByText('Call my IVR');
    const page = () =>
      render(
        <PhoneWidget
          config={{ getSession: () => Promise.resolve(session) }}
          createAdapter={() => new FakeAdapter()}
          apps={apps}
          title="IVR Demo"
          about={null}
          help={null}
        />,
      );
    const view = page();
    expect(hint()).toHaveAttribute('data-shown', 'false');
    act(() => vi.advanceTimersByTime(hintDelayMs));
    expect(hint()).toHaveAttribute('data-shown', 'true');
    expect(button('Open the phone')).toHaveAttribute('data-spins', 'true');
    act(() => vi.advanceTimersByTime(hintShownMs));
    expect(hint()).toHaveAttribute('data-shown', 'false');

    // A reload runs it again.
    view.unmount();
    page();
    act(() => vi.advanceTimersByTime(hintDelayMs));
    expect(hint()).toHaveAttribute('data-shown', 'true');
  });

  it('slides the hint out while the pointer is on the corner button or the hint', () => {
    render(
      <PhoneWidget
        config={{ getSession: () => Promise.resolve(session) }}
        createAdapter={() => new FakeAdapter()}
        apps={apps}
        title="IVR Demo"
        about={null}
        help={null}
      />,
    );
    const hint = screen.getByText('Call my IVR');
    const pill = hint.parentElement;
    if (pill === null) throw new Error('no hint pill');
    fireEvent.pointerEnter(button('Open the phone'));
    expect(hint).toHaveAttribute('data-shown', 'true');
    fireEvent.pointerLeave(pill);
    expect(hint).toHaveAttribute('data-shown', 'false');
  });

  it('keeps its own recording of an answered call, in an Audio tab, as the settings say', async () => {
    window.localStorage.setItem(
      'sip-phone:recording',
      JSON.stringify({
        keep: true,
        codec: 'pcm',
        container: 'wav',
        channels: 'mono',
        bitrate: 64,
        sampleRate: 16000,
      }),
    );
    URL.createObjectURL = vi.fn(() => 'blob:recording');
    URL.revokeObjectURL = vi.fn();
    const started: unknown[] = [];
    const tones: string[] = [];
    const startRecording: NonNullable<PhoneWidgetProps['startRecording']> = (
      local,
      remote,
      settings,
    ) => {
      started.push([local, remote, settings]);
      return Promise.resolve({
        tone: (key: string) => tones.push(key),
        stop: () =>
          Promise.resolve({
            blob: new Blob(['x'], { type: 'audio/wav' }),
            channels: 'mono' as const,
            pair: { codec: 'pcm' as const, container: 'wav' as const },
            sampleRate: 16000,
          }),
      });
    };
    const phone = await setUp({ startRecording });
    await act(() => Promise.resolve());
    await answer(phone);
    expect(started).toEqual([
      [
        phone.latest().microphone,
        {},
        {
          keep: true,
          codec: 'pcm',
          container: 'wav',
          channels: 'mono',
          bitrate: 64,
          sampleRate: 16000,
        },
      ],
    ]);
    // Keys pressed go into the recording as tones, since the call sends them without sound.
    await phone.user.click(button('7'));
    await act(() => Promise.resolve());
    expect(tones).toEqual(['7']);
    await act(async () => phone.latest().emit({ type: 'ended', by: 'you' }));
    const recent = screen.getByRole('region', { name: 'Recent calls' });
    await phone.user.click(within(recent).getAllByRole('button', { expanded: false })[0]!);
    await phone.user.click(within(recent).getByRole('tab', { name: 'Audio' }));
    expect(screen.getByLabelText('Your recording of the call to ivr@example.com')).toHaveAttribute(
      'src',
      'blob:recording',
    );
    expect(screen.getByText('PCM in WAV, Lossless, 16 kHz, Mono')).toBeVisible();
    const player = screen.getByLabelText<HTMLAudioElement>(
      'Your recording of the call to ivr@example.com',
    );
    player.currentTime = 5;
    await phone.user.click(within(recent).getByRole('button', { name: 'Back 3 s' }));
    expect(player.currentTime).toBe(2);
    await phone.user.click(within(recent).getByRole('button', { name: 'Back 3 s' }));
    expect(player.currentTime).toBe(0);
    await phone.user.click(within(recent).getByRole('button', { name: 'Forward 3 s' }));
    expect(player.currentTime).toBe(3);
    expect(within(recent).getByRole('link', { name: 'Download' })).toHaveAttribute(
      'download',
      expect.stringMatching(/^call-ivr_example\.com-.*\.wav$/),
    );
  });

  it('keeps earlier recordings when recording is turned off for one call, or during it', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:recording');
    URL.revokeObjectURL = vi.fn();
    const startRecording: NonNullable<PhoneWidgetProps['startRecording']> = () =>
      Promise.resolve({
        tone: () => undefined,
        stop: () =>
          Promise.resolve({ blob: new Blob(['x'], { type: 'audio/webm' }), channels: 'mono' }),
      });
    const phone = await setUp({ startRecording });
    const toggleRecording = async () => {
      await phone.user.click(button('Phone menu'));
      await phone.user.click(await screen.findByRole('menuitem', { name: 'Settings' }));
      await phone.user.click(section('Audio'));
      await phone.user.click(
        screen.getByRole('checkbox', { name: 'Record calls in this browser' }),
      );
      await phone.user.keyboard('{Escape}');
    };
    const end = () => act(async () => phone.latest().emit({ type: 'ended', by: 'you' }));

    await answer(phone);
    await end();
    // Turned off during the second call, which was already being recorded.
    await answer(phone);
    await toggleRecording();
    await end();
    await answer(phone);
    await end();

    /** Opens each call, newest first, and says whether it can be played. */
    const playable = async () => {
      const recent = screen.getByRole('region', { name: 'Recent calls' });
      const found: boolean[] = [];
      for (const call of within(within(recent).getAllByRole('list')[0]!).getAllByRole('listitem')) {
        await phone.user.click(within(call).getByRole('button', { expanded: false }));
        const tab = within(call).queryByRole('tab', { name: 'Audio' });
        if (tab !== null) await phone.user.click(tab);
        found.push(
          within(call).queryByLabelText('Your recording of the call to ivr@example.com') !== null,
        );
      }
      return found;
    };
    expect(await playable()).toEqual([false, true, true]);
    await toggleRecording();
    expect(await playable()).toEqual([false, true, true]);

    // A page without the phone, such as the privacy notice, takes it away for a while.
    phone.unmount();
    await setUp({ startRecording });
    expect(await playable()).toEqual([false, true, true]);
  });

  it('records nothing and has no Audio tab when the visitor keeps no recording', async () => {
    window.localStorage.setItem('sip-phone:recording', JSON.stringify({ keep: false }));
    const startRecording = vi.fn();
    const phone = await setUp({ startRecording });
    await act(() => Promise.resolve());
    await answer(phone);
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    expect(startRecording).not.toHaveBeenCalled();
    const recent = screen.getByRole('region', { name: 'Recent calls' });
    await phone.user.click(within(recent).getAllByRole('button', { expanded: false })[0]!);
    expect(within(recent).queryByRole('tab', { name: 'Audio' })).toBeNull();
  });

  it('mutes before a call too, so the call starts muted, and keeps it for the next', async () => {
    const phone = await setUp();
    const mute = () => button('Mute');
    expect(mute()).toBeEnabled();
    await phone.user.click(mute());
    expect(mute()).toHaveAttribute('aria-pressed', 'true');
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'connected' }));
    // Still nothing to mute before the answer, but the button works.
    await phone.user.click(mute());
    await phone.user.click(mute());
    expect(mute()).toHaveAttribute('aria-pressed', 'true');
    act(() => phone.latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));
    expect(phone.latest().muted).toEqual([true]);
    expect(mute()).toHaveAttribute('aria-pressed', 'true');
    await phone.user.click(mute());
    expect(phone.latest().muted).toEqual([true, false]);
    await phone.user.click(button('Hang up'));
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    // Unmuted in the call, so the next one starts unmuted.
    expect(mute()).toHaveAttribute('aria-pressed', 'false');
  });

  it('is ready to call the first app, with sip: before the field and no dial pad yet', async () => {
    await setUp();
    expect(status()).toHaveTextContent('Ready to call.');
    expect(address()).toHaveValue('ivr@example.com');
    expect(within(panel()).getByText('sip:')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Dial pad' })).not.toBeInTheDocument();
    expect(button('Mute')).toBeEnabled();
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
    expect(address()).toHaveValue('echo@example.com');
  });

  it.each([
    ['alice@sip.example.org', 'sip:alice@sip.example.org'],
    ['sip:alice@sip.example.org', 'sip:alice@sip.example.org'],
    ['sips:alice@sip.example.org', 'sips:alice@sip.example.org'],
  ])('calls %s as %s, adding sip: only when missing', async (typed, called) => {
    const { sessions, user } = await setUp();
    await user.clear(address());
    await user.type(address(), `${typed}{Enter}`);
    expect(sessions).toHaveBeenCalledWith(called);
  });

  it('offers Cancel until the call is answered, and only then rolls out the dial pad', async () => {
    const phone = await setUp({ holdMicrophone: true });
    await phone.user.click(button('Call'));
    expect(status()).toHaveTextContent('Waiting for the microphone…');
    expect(phone.sessions).not.toHaveBeenCalled();
    expect(address()).toBeDisabled();
    expect(screen.queryByRole('group', { name: 'Dial pad' })).not.toBeInTheDocument();

    await act(async () => phone.latest().grantMicrophone());
    expect(phone.sessions).toHaveBeenCalledWith('sip:ivr@example.com');
    expect(status()).toHaveTextContent('Connecting…');
    act(() => phone.latest().emit({ type: 'connected' }));
    expect(status()).toHaveTextContent('Calling…');
    act(() => phone.latest().emit({ type: 'progress' }));
    expect(status()).toHaveTextContent('Ringing…');
    expect(screen.queryByRole('group', { name: 'Dial pad' })).not.toBeInTheDocument();

    await phone.user.click(button('Cancel'));
    expect(phone.latest().hangUps).toBe(1);
  });

  it('follows a call to answered: Hang up, a timer and the dial pad', async () => {
    const phone = await setUp();
    await answer(phone);
    expect(status()).toHaveTextContent('Connected');
    expect(screen.getByText('0:00')).toBeInTheDocument();
    expect(button('Hang up')).toBeEnabled();
    const pad = screen.getByRole('group', { name: 'Dial pad' });
    for (const name of dialKeys) expect(within(pad).getByRole('button', { name })).toBeEnabled();
  });

  it('grays out Hang up while hanging up', async () => {
    const phone = await setUp();
    await answer(phone);
    await phone.user.click(button('Hang up'));
    expect(status()).toHaveTextContent('Hanging up…');
    expect(button('Hang up')).toBeDisabled();
  });

  it('asks for the microphone the visitor chose', async () => {
    fakeMediaDevices();
    const phone = await setUp();
    await phone.user.click(button('Phone menu'));
    await phone.user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await phone.user.click(section('Audio'));
    await phone.user.click(button('Allow mic to list devices'));
    await phone.user.selectOptions(screen.getByRole('combobox', { name: 'Microphone' }), 'usb-mic');
    await phone.user.keyboard('{Escape}');
    await phone.user.click(button('Call'));
    expect(phone.latest().microphoneChoices).toEqual([{ deviceId: 'usb-mic' }]);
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
  });

  it('drops the microphone alert after two seconds of waiting for the browser', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const phone = await setUp({ holdMicrophone: true, fakeTimers: true });
    await phone.user.click(button('Call'));
    expect(screen.queryByRole('group', { name: 'Microphone' })).toBeNull();
    act(() => vi.advanceTimersByTime(microphoneNoticeDelayMs));
    const alert = screen.getByRole('group', { name: 'Microphone' });
    expect(alert).toHaveTextContent('Choose Allow in your browser’s prompt.');
    // The call's own request has the browser's prompt up, so the alert asks for nothing more.
    expect(within(alert).queryByRole('button')).toBeNull();
  });

  it('goes on with silence when the visitor refuses the microphone as a call starts', async () => {
    const phone = await setUp({ holdMicrophone: true });
    await phone.user.click(button('Call'));
    await act(async () => phone.latest().denyMicrophone());
    // It asks once more, for silence, which needs no answer from the visitor.
    expect(phone.latest().microphoneChoices).toEqual([{ orSilence: true }, { none: true }]);
    await act(async () => phone.latest().grantMicrophone());
    expect(phone.sessions).toHaveBeenCalledOnce();
    act(() => phone.latest().emit({ type: 'connected' }));
    act(() => phone.latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));
    expect(status()).toHaveTextContent('Connected');
    expect(button('Microphone off')).toBeDisabled();
    expect(screen.queryByRole('group', { name: 'Microphone' })).toBeNull();
  });

  it('shows the steps to unblock the microphone when the browser refuses without asking', async () => {
    const blocked = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
    const { devices } = fakeMediaDevices(() => Promise.reject(blocked));
    // A refusal on a call's own prompt leaves Chrome at "prompt".
    const permission = { state: 'prompt', addEventListener: vi.fn(), removeEventListener: vi.fn() };
    Object.defineProperty(navigator, 'permissions', {
      value: { query: vi.fn(() => Promise.resolve(permission)) },
      configurable: true,
    });
    const phone = await setUp({ holdMicrophone: true });
    await phone.user.click(button('Call'));
    await act(async () => phone.latest().denyMicrophone());
    await act(async () => phone.latest().grantMicrophone());
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    await phone.user.click(button('Turn on the microphone'));
    expect(devices.getUserMedia).toHaveBeenCalledOnce();
    const alert = screen.getByRole('group', { name: 'Microphone' });
    expect(within(alert).getByText(/Chrome or Edge:/)).toBeInTheDocument();
    Reflect.deleteProperty(navigator, 'permissions');
  });

  it('opens the microphone in Settings only while the visitor tests it', async () => {
    const { devices, stop } = fakeMediaDevices();
    const phone = await setUp();
    await phone.user.click(button('Phone menu'));
    await phone.user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await phone.user.click(section('Audio'));
    await phone.user.click(button('Allow mic to list devices'));
    const asked = devices.getUserMedia.mock.calls.length;
    const test = button('Test microphone');
    expect(test).toHaveAttribute('aria-pressed', 'false');
    // The level stays in place, at zero, so the dialog doesn't change size.
    expect(screen.getByRole('meter', { name: 'Speak to see the level' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
    expect(devices.getUserMedia).toHaveBeenCalledTimes(asked);
    await phone.user.click(test);
    expect(test).toHaveAttribute('aria-pressed', 'true');
    await vi.waitFor(() => expect(devices.getUserMedia).toHaveBeenCalledTimes(asked + 1));
    const stopped = stop.mock.calls.length;
    await phone.user.click(test);
    await vi.waitFor(() => expect(stop.mock.calls.length).toBeGreaterThan(stopped));
  });

  it('keeps the device lists in place but disabled while the microphone is off', async () => {
    fakeMediaDevices();
    const phone = await setUp();
    await phone.user.click(button('Phone menu'));
    await phone.user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await phone.user.click(section('Audio'));
    await phone.user.click(button('Allow mic to list devices'));
    await phone.user.click(screen.getByRole('checkbox', { name: 'Enable microphone' }));
    expect(screen.getByRole('combobox', { name: 'Microphone' })).toBeDisabled();
    expect(button('Test microphone')).toBeDisabled();
  });

  it('has every UI and Apps setting built, with none marked as not built yet', async () => {
    const phone = await setUp();
    await phone.user.click(button('Phone menu'));
    await phone.user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    const settings = screen.getByRole('dialog', { name: 'Settings' });
    for (const name of ['UI', 'Apps']) {
      expect(
        within(within(settings).getByRole('region', { name })).queryByText('Not implemented yet'),
      ).toBeNull();
    }
    await phone.user.click(section('Apps'));
    const delay = within(settings).getByRole('combobox', { name: 'Call back after' });
    expect(delay).toBeEnabled();
    expect(delay).toHaveDisplayValue('15 seconds');
  });

  describe('the call return app (ADR 0044)', () => {
    const callsBack: PhoneSession = {
      ...session,
      target: 'sip:callback@example.com',
      callsBack: true,
    };

    /** Calls the app with the delay kept from an earlier visit, and has the app hang up. */
    async function waitForCallback(delay = 30) {
      window.localStorage.setItem('sip-phone:call-return-delay', String(delay));
      const phone = await setUp({ getSession: () => Promise.resolve(callsBack) });
      await phone.user.click(button('Call'));
      await vi.waitFor(() => expect(phone.latest().started).toBeDefined());
      act(() => phone.latest().emit({ type: 'connected' }));
      act(() =>
        phone.latest().emit({ type: 'answered', remoteStream: {} as unknown as MediaStream }),
      );
      act(() => phone.latest().emit({ type: 'awaiting-callback', seconds: delay }));
      return phone;
    }

    /** Like waitForCallback, with each call's SIP; the app's last answer arrives late. */
    async function waitForCallbackWithTraffic() {
      const phone = await waitForCallbackSetUp();
      const sip = (direction: 'sent' | 'received', text: string) =>
        act(() => phone.latest().sip({ direction, text }));
      sip('sent', 'INVITE sip:callback@example.com SIP/2.0\r\nCall-ID: app\r\nCSeq: 1 INVITE');
      sip('received', 'SIP/2.0 200 OK\r\nCall-ID: app\r\nCSeq: 1 INVITE');
      act(() =>
        phone.latest().emit({ type: 'answered', remoteStream: {} as unknown as MediaStream }),
      );
      sip('received', 'BYE sip:visitor@x.invalid SIP/2.0\r\nCall-ID: app\r\nCSeq: 2 BYE');
      act(() => phone.latest().emit({ type: 'awaiting-callback', seconds: 30 }));
      sip('sent', 'SIP/2.0 200 OK\r\nCall-ID: app\r\nCSeq: 2 BYE');
      sip('received', '\r\n\r\n');
      sip('sent', '\r\n');
      sip(
        'received',
        'INVITE sip:visitor@x.invalid SIP/2.0\r\nCall-ID: callback\r\nCSeq: 1 INVITE',
      );
      act(() => phone.latest().emit({ type: 'incoming' }));
      act(() => phone.latest().emit({ type: 'ended', by: 'them' }));
      return phone;
    }

    /** Opens the phone and starts a call to the app, up to its answer. */
    async function waitForCallbackSetUp() {
      const phone = await setUp({ getSession: () => Promise.resolve(callsBack) });
      await phone.user.click(button('Call'));
      await vi.waitFor(() => expect(phone.latest().started).toBeDefined());
      act(() => phone.latest().emit({ type: 'connected' }));
      return phone;
    }

    it('keeps the delay picked in Settings for the next visit', async () => {
      const phone = await setUp();
      await phone.user.click(button('Phone menu'));
      await phone.user.click(screen.getByRole('menuitem', { name: 'Settings' }));
      await phone.user.click(section('Apps'));
      await phone.user.selectOptions(
        screen.getByRole('combobox', { name: 'Call back after' }),
        '5 seconds',
      );
      expect(window.localStorage.getItem('sip-phone:call-return-delay')).toBe('5');
    });

    it('sends the kept delay with a call to an app that calls back', async () => {
      const phone = await waitForCallback(5);
      expect(phone.latest().started?.callbackDelaySeconds).toBe(5);
    });

    it('sends no delay to an app that does not call back', async () => {
      const phone = await setUp();
      await phone.user.click(button('Call'));
      await vi.waitFor(() => expect(phone.latest().started).toBeDefined());
      expect(phone.latest().started?.callbackDelaySeconds).toBeUndefined();
    });

    it('waits for the callback, rings with Answer and Decline, and answers it', async () => {
      const phone = await waitForCallback();
      expect(status()).toHaveTextContent('It hung up. Waiting for the callback…');
      expect(button('Cancel')).toBeEnabled();
      act(() => phone.latest().emit({ type: 'incoming' }));
      expect(status()).toHaveTextContent('Calling you back…');
      expect(button('Decline')).toBeEnabled();
      await phone.user.click(button('Answer'));
      expect(phone.latest().answers).toBe(1);
      expect(status()).toHaveTextContent('Connecting…');
      act(() =>
        phone.latest().emit({ type: 'answered', remoteStream: {} as unknown as MediaStream }),
      );
      expect(status()).toHaveTextContent('Connected');
      act(() => phone.latest().emit({ type: 'ended', by: 'them' }));
      expect(status()).toHaveTextContent('The other side hung up.');
      // The app's call and its callback are two calls, on one connection.
      expect(phone.adapters).toHaveLength(1);
      const recent = screen.getByRole('region', { name: 'Recent calls' });
      expect(within(recent).getByRole('button', { name: /^ivr@example\.com/ })).toBeVisible();
      // The callback is marked as one.
      expect(
        within(recent).getByRole('button', { name: /^Callback from ivr@example\.com/ }),
      ).toBeVisible();
    });

    it('files each SIP message under its own call, and leaves keepalives out', async () => {
      const app = await waitForCallbackWithTraffic();
      const recent = screen.getByRole('region', { name: 'Recent calls' });
      const logOf = async (name: RegExp, label: string) => {
        const listing = within(recent).getByRole('button', { name });
        await app.user.click(listing);
        const item = listing.closest('li');
        if (item === null) throw new Error('no list item');
        await app.user.click(within(item).getByRole('tab', { name: 'Logs' }));
        const text = within(item).getByLabelText(label).textContent ?? '';
        return text;
      };
      const first = await logOf(/^ivr@example\.com/, 'SIP log of the call to ivr@example.com');
      // The answer to the app's BYE came after the wait began, and stays with the app's call.
      expect(first).toContain('CSeq: 2 BYE');
      expect(first.match(/SIP\/2\.0 200 OK/g)).toHaveLength(2);
      const callback = await logOf(
        /^Callback from ivr@example\.com/,
        'SIP log of the call to ivr@example.com',
      );
      expect(callback).toContain('Call-ID: callback');
      expect(callback).not.toContain('Call-ID: app');
      expect(callback).not.toMatch(/→ Sent\n\s*\n/);
    });

    it('rings while the callback comes in, and stops once it is answered', async () => {
      FakeAudioContext.reset();
      vi.stubGlobal('AudioContext', FakeAudioContext);
      const phone = await waitForCallback();
      const ringing = () => FakeAudioContext.made.filter((made) => made.tones.includes(440));
      expect(ringing()).toHaveLength(0);
      act(() => phone.latest().emit({ type: 'incoming' }));
      const [ring] = ringing();
      expect(ring?.tones).toEqual([440, 480]);
      await phone.user.click(button('Answer'));
      act(() =>
        phone.latest().emit({ type: 'answered', remoteStream: {} as unknown as MediaStream }),
      );
      expect(ring?.stopped).toEqual([440, 480]);
      expect(ring?.closed).toBe(true);
    });

    it('notifies the visitor when the callback rings on a page out of sight', async () => {
      const shown: { title: string; options: NotificationOptions; closed: boolean }[] = [];
      class FakeNotification extends EventTarget {
        static permission: NotificationPermission = 'granted';
        static requestPermission = vi.fn(() => Promise.resolve('granted'));
        readonly record: (typeof shown)[number];
        constructor(title: string, options: NotificationOptions) {
          super();
          this.record = { title, options, closed: false };
          shown.push(this.record);
        }
        close() {
          this.record.closed = true;
        }
      }
      vi.stubGlobal('Notification', FakeNotification);
      const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      const phone = await waitForCallback();
      act(() => phone.latest().emit({ type: 'incoming' }));
      expect(shown).toEqual([
        expect.objectContaining({
          title: 'Calling you back…',
          options: expect.objectContaining({ body: 'Callback from ivr@example.com' }),
        }),
      ]);
      await phone.user.click(button('Decline'));
      act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
      expect(shown[0]?.closed).toBe(true);
      hidden.mockRestore();
    });

    it('asks to notify only when calling an app that calls back', async () => {
      const requestPermission = vi.fn(() => Promise.resolve('granted' as const));
      vi.stubGlobal('Notification', { permission: 'default', requestPermission });
      const callReturn = { name: 'Call return', uri: 'sip:callback@example.com', callsBack: true };
      const phone = await setUp({ apps: [...apps, callReturn] });
      await phone.user.click(button('Call'));
      expect(requestPermission).not.toHaveBeenCalled();
      phone.unmount();
      const again = await setUp({ apps: [callReturn, ...apps] });
      await again.user.click(button('Call'));
      expect(address()).toHaveValue('callback@example.com');
      expect(requestPermission).toHaveBeenCalledOnce();
    });

    it('turns the callback down with Decline', async () => {
      const phone = await waitForCallback();
      act(() => phone.latest().emit({ type: 'incoming' }));
      await phone.user.click(button('Decline'));
      expect(phone.latest().hangUps).toBe(1);
      expect(phone.latest().answers).toBe(0);
    });

    it('stops waiting with Cancel', async () => {
      const phone = await waitForCallback();
      await phone.user.click(button('Cancel'));
      expect(phone.latest().hangUps).toBe(1);
      act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
      expect(status()).toHaveTextContent('Call ended.');
    });
  });

  it('says the browser uses the system output where it cannot pick a speaker', async () => {
    fakeMediaDevices();
    const phone = await setUp();
    await phone.user.click(button('Phone menu'));
    await phone.user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await phone.user.click(section('Audio'));
    await phone.user.click(button('Allow mic to list devices'));
    // jsdom's audio element has no setSinkId.
    expect(screen.queryByRole('combobox', { name: 'Speaker' })).toBeNull();
    expect(screen.getByText(/plays calls through your system’s sound output/)).toBeInTheDocument();
  });

  it('sends digits from the dial pad and the keyboard while the phone has focus, and shows them', async () => {
    FakeAudioContext.reset();
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const phone = await setUp();
    await answer(phone);
    await phone.user.click(button('4'));
    await phone.user.keyboard('#9x');
    expect(phone.latest().digits).toEqual(['4', '#', '9']);
    // The visitor hears each key's two tones, since the call sends keys without sound.
    const tones = FakeAudioContext.made.flatMap((context) => context.tones);
    expect(tones).toEqual([770, 1209, 941, 1477, 852, 1477]);
    expect(screen.getByRole('status', { name: 'Keys sent' })).toHaveTextContent('4#9');

    // Outside the phone, keys are the page's.
    act(() => button('4').blur());
    fireEvent.keyDown(document.body, { key: '5' });
    expect(phone.latest().digits).toEqual(['4', '#', '9']);
  });

  it('calls with Enter, mutes with Space and hangs up with Enter', async () => {
    const phone = await setUp();
    expect(panel()).toHaveFocus();
    await phone.user.keyboard('{Enter}');
    expect(phone.sessions).toHaveBeenCalledWith('sip:ivr@example.com');
    act(() => phone.latest().emit({ type: 'connected' }));
    act(() => phone.latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));
    act(() => panel().focus());
    await phone.user.keyboard(' ');
    expect(button('Mute')).toHaveAttribute('aria-pressed', 'true');
    await phone.user.keyboard('{Enter}');
    expect(phone.latest().hangUps).toBe(1);
  });

  it('lets a focused button take Enter and Space', async () => {
    const phone = await setUp();
    await answer(phone);
    act(() => button('7').focus());
    await phone.user.keyboard('{Enter}');
    expect(phone.latest().digits).toEqual(['7']);
    expect(phone.latest().hangUps).toBe(0);
  });

  it('mutes and unmutes', async () => {
    const phone = await setUp();
    await answer(phone);
    await phone.user.click(button('Mute'));
    expect(button('Mute')).toHaveAttribute('aria-pressed', 'true');
    await phone.user.click(button('Mute'));
    expect(phone.latest().muted).toEqual([true, false]);
  });

  it('rolls the dial pad away at the end, showing the last address and how long it lasted', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const phone = await setUp({ fakeTimers: true });
    await answer(phone);
    await phone.user.click(button('1'));
    act(() => vi.advanceTimersByTime(65_000));
    await phone.user.click(button('Hang up'));
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    expect(status()).toHaveTextContent('Call ended.');
    expect(within(panel()).getByText('sip:ivr@example.com')).toBeInTheDocument();
    // On the address's line; the recent calls list it too.
    expect(within(panel()).getByText('Last call:').closest('div')).toHaveTextContent(
      'Last call: sip:ivr@example.comCall length 1:05',
    );
    expect(screen.queryByRole('group', { name: 'Dial pad' })).not.toBeInTheDocument();
  });

  it('can call again with a new adapter and a clear key history', async () => {
    const phone = await setUp();
    await answer(phone);
    await phone.user.click(button('1'));
    await phone.user.click(button('Hang up'));
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    await answer(phone);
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

  it('drops a banner saying how long to wait when the site has no call token to give', async () => {
    const phone = await setUp({ getSession: () => Promise.reject(new PhoneError('busy', 12)) });
    await phone.user.click(button('Call'));
    expect(status()).toHaveTextContent('Call failed.');
    expect(banner()).toHaveTextContent('The phone is busy. Try again in 12 seconds.');
    expect(phone.adapters[0]?.started).toBeUndefined();
    expect(phone.adapters[0]?.closed).toBe(true);
  });

  it('says when the audio could not get through', async () => {
    const phone = await setUp();
    await answer(phone);
    act(() => phone.latest().emit({ type: 'failed', problem: 'audio' }));
    expect(banner()).toHaveTextContent('its audio could not get through');
  });

  it('explains a far end without WebRTC, with the help the host gave, until the next call', async () => {
    const phone = await setUp();
    expect(screen.queryByRole('link', { name: 'WebRTC setup' })).not.toBeInTheDocument();
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'failed', problem: 'no-webrtc' }));
    expect(banner()).toHaveTextContent('does not take calls from browsers');
    expect(within(banner()).getByRole('link', { name: 'WebRTC setup' })).toHaveAttribute(
      'href',
      'https://example.com/webrtc',
    );
    await phone.user.click(button('Call'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the call going when minimized, with its timer on the corner button', async () => {
    const phone = await setUp();
    await answer(phone);
    await phone.user.click(button('Minimize the phone'));
    expect(screen.getByRole('heading', { name: 'IVR Demo', hidden: true })).not.toBeVisible();
    const reopen = button('Open the phone, call in progress');
    expect(reopen).toHaveFocus();
    expect(reopen).toHaveTextContent('0:00');
    expect(phone.latest().closed).toBe(false);
    await phone.user.click(reopen);
    expect(status()).toHaveTextContent('Connected');
  });

  it('marks the corner button while a problem needs the visitor', async () => {
    const phone = await setUp({ getSession: () => Promise.reject(new PhoneError('unavailable')) });
    await phone.user.click(button('Call'));
    await phone.user.click(button('Minimize the phone'));
    expect(button('Open the phone, needs attention')).toHaveTextContent('!');
  });

  it('jumps, types and mutes the volume', async () => {
    const phone = await setUp();
    const slider = screen.getByRole('slider', { name: 'Volume' });
    const percent = screen.getByRole('spinbutton', { name: 'Volume, percent' });
    expect(slider).toHaveAttribute('aria-valuenow', '80');
    await phone.user.clear(percent);
    await phone.user.type(percent, '35');
    expect(slider).toHaveAttribute('aria-valuenow', '35');
    await phone.user.click(button('Mute sound'));
    expect(button('Mute sound')).toHaveAttribute('aria-pressed', 'true');
    expect(slider).toHaveAttribute('aria-valuenow', '0');
    await phone.user.click(button('Mute sound'));
    expect(slider).toHaveAttribute('aria-valuenow', '35');
  });

  it('opens About with the footer’s links, and Help with the microphone’s steps', async () => {
    const { user } = await setUp();
    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'About' }));
    const about = screen.getByRole('dialog', { name: 'About' });
    expect(within(about).getByText('About this phone')).toBeVisible();
    expect(within(about).getByRole('link', { name: 'Privacy notice' })).toBeVisible();
    await user.keyboard('{Escape}');

    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'Help' }));
    const help = screen.getByRole('dialog', { name: 'Help' });
    expect(within(help).getByText('How to call')).toBeVisible();
    expect(within(help).getByText(/Chrome or Edge:/)).toBeVisible();
    // Its link goes to the microphone setting.
    await user.click(within(help).getByRole('button', { name: 'Settings' }));
    expect(section('Audio')).toHaveAttribute('aria-current', 'true');
    expect(
      within(screen.getByRole('dialog', { name: 'Settings' })).getByRole('checkbox', {
        name: 'Enable microphone',
      }),
    ).toBeChecked();
  });

  it.each(['Settings', 'Help', 'About'])(
    'gives the focus back to the menu button when %s closes, so the keys still work in a call',
    async (name) => {
      const phone = await setUp();
      await answer(phone);
      await phone.user.click(button('Phone menu'));
      await phone.user.click(screen.getByRole('menuitem', { name }));
      expect(screen.getByRole('dialog', { name })).toBeVisible();
      await phone.user.keyboard('{Escape}');
      await vi.waitFor(() => expect(button('Phone menu')).toHaveFocus());
      await phone.user.keyboard('5');
      expect(phone.latest().digits).toEqual(['5']);
    },
  );

  it('says it is not tested in Safari, until closed, and only there', async () => {
    const plain = await setUp();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    plain.unmount();

    const agent = vi
      .spyOn(navigator, 'userAgent', 'get')
      .mockReturnValue(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
      );
    const { user } = await setUp();
    expect(screen.getByRole('note')).toHaveTextContent('not tested in Safari');
    await user.click(button('Close this notice'));
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(panel()).toHaveFocus();
    agent.mockRestore();
  });

  it('puts Settings in UI, Audio and Apps sections behind its gear, and keeps the theme and font size', async () => {
    const { user } = await setUp();
    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    const settings = screen.getByRole('dialog', { name: 'Settings' });
    // The dialog hides the window from the accessibility tree while it is open.
    const phoneWindow = screen.getByRole('region', { name: 'IVR Demo', hidden: true });
    const menu = within(settings).getByRole('navigation', { name: 'Settings sections' });
    // The gear names the dialog at the start of the menu, and is no link.
    expect(within(menu).getByRole('img', { name: 'Settings' })).toBeInTheDocument();
    expect(within(menu).queryByRole('link')).toBeNull();
    expect(
      within(menu)
        .getAllByRole('button')
        .map((item) => item.textContent),
    ).toEqual(['UI', 'Audio', 'Apps']);
    expect(section('UI')).toHaveAttribute('aria-current', 'true');
    // Every section stays in place, hidden and out of reach, so the dialog keeps the tallest
    // one's height and the menu never moves.
    const ui = within(settings).getByRole('region', { name: 'UI' });
    const audio = within(settings).getByRole('region', { name: 'Audio', hidden: true });
    expect(audio).toHaveAttribute('inert');
    expect(ui).not.toHaveAttribute('inert');
    // The UI section has a Window and a Log part.
    expect(within(ui).getByRole('heading', { name: 'Window' })).toBeInTheDocument();
    expect(within(ui).getByRole('heading', { name: 'Log' })).toBeInTheDocument();
    await user.click(section('Audio'));
    expect(section('Audio')).toHaveAttribute('aria-current', 'true');
    expect(audio).not.toHaveAttribute('inert');
    await user.click(section('UI'));
    expect(phoneWindow).toHaveAttribute('data-phone-theme', 'navy');

    await user.selectOptions(within(settings).getByRole('combobox', { name: 'Theme' }), 'Light');
    expect(phoneWindow).toHaveAttribute('data-phone-theme', 'light');
    expect(settings).toHaveAttribute('data-phone-theme', 'light');

    await user.selectOptions(within(settings).getByRole('combobox', { name: 'Font Size' }), '15');
    expect(phoneWindow.style.getPropertyValue('--phone-log-size')).toBe('15px');
    expect(JSON.parse(window.localStorage.getItem('sip-phone:look') ?? '{}')).toEqual({
      theme: 'light',
      logSize: 15,
    });
  });

  it('uses the stored theme from the start', async () => {
    window.localStorage.setItem('sip-phone:look', '{"theme":"contrast","logSize":13}');
    await setUp();
    await vi.waitFor(() => expect(panel()).toHaveAttribute('data-phone-theme', 'contrast'));
    expect(panel().style.getPropertyValue('--phone-log-size')).toBe('13px');
    expect(button('Open the phone', true).parentElement).toHaveAttribute(
      'data-phone-theme',
      'contrast',
    );
  });

  it('moves with the arrow keys once Settings makes it movable, and keeps its place when minimized', async () => {
    const { user } = await setUp();
    expect(screen.queryByRole('button', { name: /Move the phone/ })).toBeNull();
    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await user.click(screen.getByRole('checkbox', { name: 'Detach widget' }));
    expect(window.localStorage.getItem('sip-phone:movable')).toBe('on');
    await user.keyboard('{Escape}');

    // jsdom lays nothing out: dock the window in a 1024 by 768 screen's corner by hand.
    layOut(panel(), { left: 648, top: 302, width: 360, height: () => 450 });
    act(() => button(/Move the phone/).focus());
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowLeft}');
    expect(panel().style.translate).toBe(`${-moveStep}px ${-2 * moveStep}px`);
    // However far it is pushed, it keeps 8 pixels from the screen's edges.
    await user.keyboard(
      '{Shift>}' + '{ArrowLeft}'.repeat(20) + '{ArrowDown}'.repeat(20) + '{/Shift}',
    );
    expect(panel().style.translate).toBe('-640px 8px');
    await user.keyboard('{Shift>}' + '{ArrowUp}'.repeat(20) + '{/Shift}');
    expect(panel().style.translate).toBe('-640px -294px');
    await user.click(button('Minimize the phone'));
    await user.click(button('Open the phone'));
    expect(panel().style.translate).toBe('-640px -294px');
    // Turning the setting off docks it again.
    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await user.click(screen.getByRole('checkbox', { name: 'Detach widget' }));
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(panel().style.translate).toMatch(/^0px( 0px)?$/));
  });

  it('stays below the page’s header, which it is told about', async () => {
    window.localStorage.setItem('sip-phone:movable', 'on');
    const { user } = await setUp({ topInset: () => 80 });
    layOut(panel(), { left: 648, top: 302, width: 360, height: () => 450 });
    act(() => button(/Move the phone/).focus());
    await user.keyboard('{Shift>}' + '{ArrowUp}'.repeat(20) + '{/Shift}');
    // 8 pixels under the header's bottom edge: 80 + 8 - 302.
    expect(panel().style.translate).toBe('0px -214px');
    // jsdom reorders the calc() terms.
    expect(panel().style.maxHeight).toMatch(/^calc\(100dvh - (2rem - 80px|80px - 2rem)\)$/);
  });

  it('still opens the menu dialogs once the window is movable and has been moved', async () => {
    window.localStorage.setItem('sip-phone:movable', 'on');
    const { user } = await setUp();
    const title = screen.getByRole('heading', { name: 'IVR Demo' });
    await user.pointer([
      { keys: '[MouseLeft>]', target: title, coords: { clientX: 700, clientY: 320 } },
      { target: title, coords: { clientX: 500, clientY: 200 } },
      { keys: '[/MouseLeft]', target: title },
    ]);
    // The menu renders outside the title bar but is inside it in React, so its clicks reach
    // the title bar's drag handler. A drag that started there would capture the pointer and
    // swallow the menu item's click in a browser (jsdom delivers the click anyway).
    const capture = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', {
      value: capture,
      configurable: true,
    });
    for (const item of ['Settings', 'Help', 'About']) {
      await user.click(button('Phone menu'));
      await user.click(screen.getByRole('menuitem', { name: item }));
      expect(screen.getByRole('dialog', { name: item })).toBeVisible();
      await user.keyboard('{Escape}');
    }
    expect(capture).not.toHaveBeenCalled();
    Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture');
  });

  it('slides back down when the window grows past the top of the screen', async () => {
    window.localStorage.setItem('sip-phone:movable', 'on');
    const phone = await setUp();
    // A 1024 by 768 screen; the window is moved up until its top is 8 pixels from the edge.
    let height = 300;
    layOut(panel(), { left: 648, top: () => 752 - height, width: 360, height: () => height });
    act(() => button(/Move the phone/).focus());
    await phone.user.keyboard('{Shift>}' + '{ArrowUp}'.repeat(10) + '{/Shift}');
    expect(panel().style.translate).toMatch(/^0px -444px$/);
    // The call is answered and the dial pad rolls out: the window grows by 250 pixels.
    height = 550;
    await answer(phone);
    act(() => ResizeObserverFake.resize(panel()));
    expect(panel().style.translate).toMatch(/^0px -194px$/);
  });

  it('shrinks into the corner button when minimized, then hides', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    const phone = await setUp();
    // jsdom has no Web Animations: record the one asked for, and finish it by hand.
    const shrink: { onfinish?: () => void; oncancel?: () => void; cancel: () => void } = {
      cancel: vi.fn(),
    };
    const animate = vi.fn(() => shrink);
    Object.defineProperty(panel(), 'animate', { value: animate, configurable: true });
    vi.spyOn(panel(), 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 100, y: 100, width: 360, height: 400 }),
    );
    const corner = button('Open the phone', true).parentElement?.parentElement;
    if (!corner) throw new Error('no corner');
    vi.spyOn(corner, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 1008, y: 752, width: 0, height: 0 }),
    );
    await phone.user.click(button('Minimize the phone'));
    // From the window's center (280, 300) to the button's (978, 722), at 60 / 400 of its size.
    expect(animate).toHaveBeenCalledWith(
      [
        { transform: 'none', opacity: 1 },
        { transform: 'translate(698px, 422px) scale(0.15)', opacity: 0.2 },
      ],
      expect.objectContaining({ duration: 320 }),
    );
    expect(panel()).toBeVisible();
    // It holds its end until the window is hidden, then lets go of it.
    expect(animate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ fill: 'forwards' }),
    );
    expect(shrink.cancel).not.toHaveBeenCalled();
    act(() => shrink.onfinish?.());
    expect(shrink.cancel).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'IVR Demo', hidden: true })).not.toBeVisible();
    expect(button('Open the phone')).toHaveFocus();
  });

  it('grows out of the corner button when it opens again, the reverse of minimizing', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    const phone = await setUp();
    const animation: { onfinish?: () => void; cancel: () => void } = { cancel: vi.fn() };
    const animate = vi.fn(() => animation);
    Object.defineProperty(panel(), 'animate', { value: animate, configurable: true });
    vi.spyOn(panel(), 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 100, y: 100, width: 360, height: 400 }),
    );
    const corner = button('Open the phone', true).parentElement?.parentElement;
    if (!corner) throw new Error('no corner');
    vi.spyOn(corner, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 1008, y: 752, width: 0, height: 0 }),
    );
    await phone.user.click(button('Minimize the phone'));
    act(() => animation.onfinish?.());
    animate.mockClear();
    await phone.user.click(button('Open the phone'));
    expect(animate).toHaveBeenCalledWith(
      [
        { transform: 'translate(698px, 422px) scale(0.15)', opacity: 0.2 },
        { transform: 'none', opacity: 1 },
      ],
      expect.objectContaining({ duration: 320 }),
    );
  });

  it('draws a call that skipped the bridge between the browser and the far end’s server', async () => {
    const phone = await setUp({ getSession: () => Promise.resolve({ ...session, direct: true }) });
    await phone.user.click(button('Call'));
    act(() => phone.latest().sip({ direction: 'sent', text: 'INVITE sip:a@b SIP/2.0' }));
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    const recent = screen.getByRole('region', { name: 'Recent calls' });
    await phone.user.click(within(recent).getAllByRole('button', { expanded: false })[0]!);
    expect(within(recent).getByRole('button', { name: /INVITE/ })).toHaveTextContent(
      'Browser to Server',
    );
  });

  it('folds the recent calls away and back', async () => {
    const phone = await setUp();
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    const toggle = button('Recent calls');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('list')).toBeInTheDocument();
    await phone.user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list')).toBeNull();
    await phone.user.click(toggle);
    expect(screen.getByRole('list')).toBeInTheDocument();
  });

  it('keeps the keys working after Call is clicked, though the button it was is gone', async () => {
    const phone = await setUp();
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'connected' }));
    act(() => phone.latest().emit({ type: 'answered', remoteStream: {} as MediaStream }));
    expect(panel()).toHaveFocus();
    await phone.user.keyboard('5 ');
    expect(phone.latest().digits).toEqual(['5']);
    expect(button('Mute')).toHaveAttribute('aria-pressed', 'true');
  });

  it('turns the volume with the arrow keys', async () => {
    const phone = await setUp();
    const slider = screen.getByRole('slider', { name: 'Volume' });
    await phone.user.keyboard('{ArrowUp}{ArrowRight}');
    expect(slider).toHaveAttribute('aria-valuenow', '90');
    await phone.user.keyboard('{ArrowDown}{ArrowLeft}{ArrowLeft}');
    expect(slider).toHaveAttribute('aria-valuenow', '75');
  });

  it('hangs up and minimizes with Escape', async () => {
    const phone = await setUp();
    await answer(phone);
    act(() => panel().focus());
    await phone.user.keyboard('{Escape}');
    expect(phone.latest().hangUps).toBe(1);
    expect(screen.getByRole('heading', { name: 'IVR Demo', hidden: true })).not.toBeVisible();
  });

  it('offers to turn the microphone on, which asks the browser at once', async () => {
    const { devices } = fakeMediaDevices();
    const permission = {
      state: 'prompt',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    Object.defineProperty(navigator, 'permissions', {
      value: { query: vi.fn(() => Promise.resolve(permission)) },
      configurable: true,
    });
    const phone = await setUp();
    expect(status()).toHaveTextContent('Ready to call.');
    expect(button('Microphone off')).toBeDisabled();

    // Until the browser has been asked, a call asks as it starts, and goes on silent on a no.
    await phone.user.click(button('Call'));
    expect(phone.latest().microphoneChoices).toEqual([{ orSilence: true }]);
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));

    // The link asks the browser itself; no other dialog comes up first.
    await phone.user.click(button('Turn on the microphone'));
    expect(devices.getUserMedia).toHaveBeenCalledOnce();
    expect(screen.queryByRole('group', { name: 'Microphone' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Turn on the microphone' })).toBeNull();
    expect(button('Mute')).toBeEnabled();
    await phone.user.click(button('Call'));
    expect(phone.latest().microphoneChoices).toEqual([{}]);
    Reflect.deleteProperty(navigator, 'permissions');
  });

  it('shows how to unblock the microphone when the browser refuses to turn it on', async () => {
    const { devices } = fakeMediaDevices(() =>
      Promise.reject(new DOMException('no', 'NotAllowedError')),
    );
    const permission = { state: 'denied', addEventListener: vi.fn(), removeEventListener: vi.fn() };
    Object.defineProperty(navigator, 'permissions', {
      value: { query: vi.fn(() => Promise.resolve(permission)) },
      configurable: true,
    });
    const phone = await setUp();
    await phone.user.click(button('Turn on the microphone'));
    expect(devices.getUserMedia).toHaveBeenCalledOnce();
    const alert = screen.getByRole('group', { name: 'Microphone' });
    expect(within(alert).getByText(/Chrome or Edge:/)).toBeInTheDocument();
    Reflect.deleteProperty(navigator, 'permissions');
  });

  it('turns the microphone off and on from Settings', async () => {
    fakeMediaDevices();
    const phone = await setUp();
    await phone.user.click(button('Phone menu'));
    await phone.user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await phone.user.click(section('Audio'));
    const use = screen.getByRole('checkbox', { name: 'Enable microphone' });
    await phone.user.click(use);
    expect(use).not.toBeChecked();
    expect(window.localStorage.getItem('sip-phone:microphone')).toBe('off');
    await phone.user.keyboard('{Escape}');
    await phone.user.click(button('Call'));
    expect(phone.latest().microphoneChoices).toEqual([{ none: true }]);
  });

  it('stays docked on phone screens, with the setting grayed out', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    window.localStorage.setItem('sip-phone:movable', 'on');
    const { user } = await setUp();
    expect(screen.queryByRole('button', { name: /Move the phone/ })).toBeNull();
    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    const movable = screen.getByRole('checkbox', { name: 'Detach widget' });
    expect(movable).toBeDisabled();
    expect(movable).toHaveAccessibleDescription(/phone screens/);
    expect(screen.getByRole('checkbox', { name: 'Resize controls' })).toBeDisabled();
  });

  it('shares a set height between the call and recent calls with a separator', async () => {
    const at = Date.now() - 60_000;
    window.sessionStorage.setItem(
      'sip-phone:history',
      JSON.stringify([
        {
          id: 'c1',
          target: 'sip:ivr@example.com',
          startedAt: at,
          endedAt: at + 5000,
          result: { kind: 'answered', seconds: 5 },
          log: [],
        },
      ]),
    );
    window.localStorage.setItem('sip-phone:resizable', 'on');
    await setUp();
    // The window keeps its own height, so the recent calls keep theirs.
    expect(screen.getByRole('region', { name: 'Recent calls' })).toBeInTheDocument();
    expect(screen.queryByRole('separator')).toBeNull();
    // Once the visitor gives it a height, a separator shares it out, and takes the arrow keys.
    fireEvent.keyDown(button('Resize the phone'), { key: 'ArrowUp' });
    const separator = screen.getByRole('separator', {
      name: 'Share the height between the call and recent calls',
    });
    expect(separator).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('region', { name: 'Recent calls' })).toBeInTheDocument();
  });

  it('moves the window as its right or bottom edge is dragged, so that edge follows', () => {
    const from = { width: 360, height: 500 };
    const to = { width: 400, height: 540 };
    expect(edgeShift('bottomRight', from, to)).toEqual({ x: 40, y: 40 });
    expect(edgeShift('right', from, to)).toEqual({ x: 40, y: 0 });
    expect(edgeShift('bottom', from, to)).toEqual({ x: 0, y: 40 });
    expect(edgeShift('topLeft', from, to)).toEqual({ x: 0, y: 0 });
    expect(edgeShift('bottomLeft', from, to)).toEqual({ x: 0, y: 40 });
  });

  it('stops a dragged edge at the screen’s margin, so the window is never pushed back', () => {
    // A 360 by 500 window, 100 px from the right and 40 px from the bottom of a 1200 by 900
    // screen whose header takes 80 px.
    const from = { left: 740, top: 360, right: 1100, bottom: 860, width: 360, height: 500 };
    const screen = { width: 1200, height: 900, inset: 80 };
    expect(edgeRoom('bottom', from, screen)).toEqual({ width: 360, height: 524 });
    expect(edgeRoom('right', from, screen)).toEqual({ width: 444, height: 500 });
    expect(edgeRoom('top', from, screen)).toEqual({ width: 360, height: 764 });
    expect(edgeRoom('bottomLeft', from, screen)).toEqual({ width: 1084, height: 524 });
    // Already at the margin, a bottom edge can't go further down.
    expect(edgeRoom('bottom', { ...from, bottom: 884 }, screen).height).toBe(500);
  });

  it('slides the settings pages sideways as the tab changes', async () => {
    const { user } = await setUp();
    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    const page = (name: string) => screen.getByRole('region', { name, hidden: true });
    expect(page('UI').style.translate).toBe('0%');
    expect(page('Audio').style.translate).toBe('100%');
    await user.click(section('Apps'));
    expect(page('UI').style.translate).toBe('-200%');
    expect(page('Audio').style.translate).toBe('-100%');
    expect(page('Apps').style.translate).toBe('0%');
    expect(page('Apps')).toHaveAttribute('data-shown');
    expect(page('UI')).not.toHaveAttribute('data-shown');
  });

  it('resizes from its edges once Settings allows it, by keys too, and keeps the size', async () => {
    window.localStorage.setItem('sip-phone:size', '{"width":400,"height":500}');
    const { user } = await setUp();
    // Off by default: no handles, though a size given on an earlier visit stays.
    expect(panel().style.width).toBe('400px');
    expect(screen.queryByRole('button', { name: 'Resize the phone' })).toBeNull();
    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    const resizable = screen.getByRole('checkbox', { name: 'Resize controls' });
    await user.click(resizable);
    expect(window.localStorage.getItem('sip-phone:resizable')).toBe('on');
    await user.keyboard('{Escape}');

    expect(panel().style.width).toBe('400px');
    expect(panel().style.height).toBe('500px');
    const handle = button('Resize the phone');
    // Left and up grow it away from its corner; Shift takes bigger steps.
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(panel().style.width).toBe('416px');
    fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true });
    expect(panel().style.height).toBe('564px');
    expect(JSON.parse(window.localStorage.getItem('sip-phone:size') ?? '{}')).toEqual({
      width: 416,
      height: 564,
    });
    // Never smaller than the dial pad and controls need.
    for (let press = 0; press < 20; press += 1) fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(panel().style.width).toBe('320px');

    // Turned off, the window keeps the size it has, without handles.
    await user.click(button('Phone menu'));
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await user.click(screen.getByRole('checkbox', { name: 'Resize controls' }));
    await user.keyboard('{Escape}');
    expect(panel().style.width).toBe('320px');
    expect(screen.queryByRole('button', { name: 'Resize the phone' })).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('sip-phone:size') ?? '{}')).toMatchObject({
      width: 320,
    });
  });

  it('lists each finished call with its length, or how it went, newest first', async () => {
    const phone = await setUp();
    expect(screen.queryByRole('region', { name: 'Recent calls' })).not.toBeInTheDocument();
    await answer(phone);
    await phone.user.click(button('Hang up'));
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'failed', problem: 'busy' }));
    const recent = screen.getByRole('region', { name: 'Recent calls' });
    const [newest, older, ...rest] = within(recent).getAllByRole('listitem');
    expect(rest).toEqual([]);
    expect(newest).toHaveTextContent('ivr@example.comFailed');
    expect(older).toHaveTextContent('ivr@example.com0:00');
  });

  it('opens a call’s log under its listing, in place and wider, with addresses named by their owner', async () => {
    const phone = await setUp();
    await phone.user.click(button('Call'));
    act(() => {
      phone.latest().sip({ direction: 'sent', text: 'INVITE sip:ivr@example.com SIP/2.0\r\n' });
      phone.latest().sip({
        direction: 'received',
        text: 'SIP/2.0 486 Busy Here\r\nVia: SIP/2.0/WSS x;received=203.0.113.7',
      });
      phone.latest().emit({ type: 'failed', problem: 'busy' });
    });
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));

    const recent = screen.getByRole('region', { name: 'Recent calls' });
    const [, failedCall] = within(recent).getAllByRole('button', { expanded: false });
    if (failedCall === undefined) throw new Error('no second listing');
    expect(panel().style.width).toMatch(/^min\(360px,/);
    await phone.user.click(failedCall);
    expect(failedCall).toHaveAttribute('aria-expanded', 'true');
    // The list keeps its order: the failed call is still second.
    const [, second] = within(recent).getAllByRole('listitem');
    expect(second).toContainElement(failedCall);
    expect(panel().style.width).toMatch(/^min\(560px,/);
    // The Flow tab comes first and opens by default, then the Logs and Audio tabs.
    expect(
      within(recent)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Flow', 'Logs', 'Audio']);
    expect(within(recent).getByRole('tab', { name: 'Flow' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const ladder = within(recent).getByRole('list', {
      name: 'SIP flow of the call to ivr@example.com',
    });
    expect(within(ladder).getAllByRole('button')[0]).toHaveTextContent(/INVITE, Browser to Bridge/);
    await phone.user.click(within(recent).getByRole('tab', { name: 'Logs' }));
    const log = within(recent).getByLabelText('SIP log of the call to ivr@example.com');
    expect(log.textContent).toMatch(/^\+0\.\d{3} s {2}→ Sent\nINVITE sip:ivr@example.com/);
    expect(log).toHaveTextContent('← Received');
    expect(log).toHaveTextContent('received=[client]');
    expect(log).not.toHaveTextContent('203.0.113.7');

    // Opening another call closes this one.
    const [newer] = within(recent).getAllByRole('button', { expanded: false });
    if (newer === undefined) throw new Error('no first listing');
    await phone.user.click(newer);
    expect(newer).toHaveAttribute('aria-expanded', 'true');
    expect(failedCall).toHaveAttribute('aria-expanded', 'false');
    await phone.user.click(newer);
    expect(panel().style.width).toMatch(/^min\(360px,/);
  });

  it('says when a call ended before it sent any SIP', async () => {
    const phone = await setUp({ getSession: () => Promise.reject(new PhoneError('busy')) });
    await phone.user.click(button('Call'));
    await phone.user.click(button(/^ivr@example.com/));
    expect(screen.getByText(/the call ended before it was placed/)).toBeInTheDocument();
  });

  it('calls a listing’s address again from its redial button, only while idle', async () => {
    const phone = await setUp();
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    fireEvent.change(address(), { target: { value: 'echo@example.com' } });
    expect(address()).toHaveValue('echo@example.com');
    await phone.user.click(button('Call ivr@example.com again'));
    expect(phone.adapters).toHaveLength(2);
    expect(address()).toHaveValue('ivr@example.com');
    expect(button('Call ivr@example.com again')).toBeDisabled();
    await waitForSession(phone, 2);
    expect(phone.sessions).toHaveBeenLastCalledWith('sip:ivr@example.com');
  });

  it('keeps the calls while the page is open, and leaves out old ones when a page loads', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const phone = await setUp({ fakeTimers: true });
    await phone.user.click(button('Call'));
    act(() => phone.latest().emit({ type: 'ended', by: 'you' }));
    phone.unmount();

    const again = await setUp({ fakeTimers: true });
    expect(screen.getByRole('region', { name: 'Recent calls' })).toBeInTheDocument();
    // Nothing goes while the visitor stays on the page.
    act(() => vi.advanceTimersByTime(30 * 60_000));
    expect(screen.getByRole('region', { name: 'Recent calls' })).toBeInTheDocument();
    again.unmount();

    // The next page leaves out calls that ended 30 minutes ago or more.
    const later = await setUp({ fakeTimers: true });
    expect(screen.queryByRole('region', { name: 'Recent calls' })).not.toBeInTheDocument();
    later.unmount();
  });

  it('works with its defaults when the browser blocks site data', async () => {
    const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    });
    try {
      const phone = await setUp();
      await phone.user.click(button('Phone menu'));
      await phone.user.click(screen.getByRole('menuitem', { name: 'Settings' }));
      const settings = screen.getByRole('dialog', { name: 'Settings' });
      await phone.user.selectOptions(
        within(settings).getByRole('combobox', { name: 'Theme' }),
        'Light',
      );
      expect(settings).toHaveAttribute('data-phone-theme', 'light');
    } finally {
      blocked.mockRestore();
    }
  });

  it('rings on where the browser refuses to make a notification', async () => {
    class RefusedNotification {
      static permission: NotificationPermission = 'granted';
      constructor() {
        // As Chrome on Android does.
        throw new TypeError('Illegal constructor. Use ServiceWorkerRegistration.');
      }
    }
    vi.stubGlobal('Notification', RefusedNotification);
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const phone = await setUp();
    await answer(phone);
    act(() => phone.latest().emit({ type: 'awaiting-callback', seconds: 30 }));
    act(() => phone.latest().emit({ type: 'incoming' }));
    expect(button('Answer')).toBeVisible();
    hidden.mockRestore();
  });

  it('fills the width of a phone screen', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    await setUp();
    expect(panel().style.maxWidth).toBe('100vw');
  });

  it('answers a ringing callback with Enter', async () => {
    const phone = await setUp();
    await answer(phone);
    act(() => phone.latest().emit({ type: 'awaiting-callback', seconds: 30 }));
    act(() => phone.latest().emit({ type: 'incoming' }));
    act(() => panel().focus());
    await phone.user.keyboard('{Enter}');
    expect(phone.latest().answers).toBe(1);
    expect(phone.latest().hangUps).toBe(0);
  });

  it('takes a held key once', async () => {
    const phone = await setUp();
    await answer(phone);
    act(() => panel().focus());
    await phone.user.keyboard('{5>3/}');
    expect(phone.latest().digits).toEqual(['5']);
    await phone.user.keyboard('{ >4/}');
    expect(button('Mute')).toHaveAttribute('aria-pressed', 'true');
    await phone.user.keyboard('{Enter>3/}');
    expect(phone.latest().hangUps).toBe(1);
  });

  it('places no call when Enter ends a typed volume', async () => {
    const phone = await setUp();
    const percent = screen.getByRole('spinbutton', { name: 'Volume, percent' });
    await phone.user.clear(percent);
    await phone.user.type(percent, '40{Enter}');
    expect(percent).toHaveValue(40);
    expect(phone.sessions).not.toHaveBeenCalled();
  });

  it('leaves the keys of a recording’s player alone', async () => {
    const phone = await setUp();
    const player = document.createElement('audio');
    player.tabIndex = 0;
    panel().append(player);
    act(() => player.focus());
    await phone.user.keyboard('{Enter}{ArrowUp}');
    expect(phone.sessions).not.toHaveBeenCalled();
    expect(screen.getByRole('slider', { name: 'Volume' })).toHaveAttribute('aria-valuenow', '80');
    player.remove();
  });

  it('goes back to the default microphone when the chosen one is unplugged', async () => {
    const { devices } = fakeMediaDevices();
    await devices.getUserMedia();
    const { result } = renderHook(() => useMediaDevices());
    await vi.waitFor(() => expect(result.current.microphones).toHaveLength(1));
    act(() => result.current.setMicrophoneId('usb-mic'));
    expect(result.current.microphoneId).toBe('usb-mic');
    devices.enumerateDevices.mockResolvedValue([
      { kind: 'audioinput', deviceId: 'default', label: 'Default' },
    ] as MediaDeviceInfo[]);
    const changed = devices.addEventListener.mock.calls[0]?.[1] as () => Promise<void>;
    await act(() => changed());
    expect(result.current.microphoneId).toBeUndefined();
  });

  it('ends the microphone test when another settings tab is shown', async () => {
    const { devices, stop } = fakeMediaDevices();
    const phone = await setUp();
    await phone.user.click(button('Phone menu'));
    await phone.user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await phone.user.click(section('Audio'));
    await phone.user.click(button('Allow mic to list devices'));
    const test = await screen.findByRole('button', { name: 'Test microphone' });
    await phone.user.click(test);
    await vi.waitFor(() => expect(devices.getUserMedia).toHaveBeenCalledTimes(2));
    stop.mockClear();
    await phone.user.click(section('Apps'));
    await vi.waitFor(() => expect(stop).toHaveBeenCalledTimes(1));
  });

  it('drops the call when it goes away', async () => {
    const phone = await setUp();
    await phone.user.click(button('Call'));
    phone.unmount();
    expect(phone.latest().closed).toBe(true);
  });
});
