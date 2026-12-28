/**
 * The phone's words, in one place so a host app can change any of them.
 *
 * @packageDocumentation
 */

import type { PhoneTheme } from './LookFields';
import type { RecordingCodec, RecordingContainer } from '@/apps/sip-phone/adapters/call-recorder';
import type { CallOutcome, CallProblem, CallState } from '@/apps/sip-phone/core/call-state';

/** Every string the phone shows or announces. */
export interface PhoneLabels {
  /** The call button. */
  readonly call: string;
  /** The hang-up button. */
  readonly hangUp: string;
  /** The button that stops a call before it is answered. */
  readonly cancel: string;
  /** The mute button's accessible name; its pressed state says whether it is on. */
  readonly mute: string;
  /** Read before the call timer by screen readers. */
  readonly callLength: string;
  /** The dial pad's accessible name. */
  readonly dialPad: string;
  /** Status before the first call. */
  readonly ready: string;
  /** Status while connecting. */
  readonly connecting: string;
  /** Status while the browser asks the visitor for the microphone. */
  readonly waitingForMicrophone: string;
  /** Status once the call is placed. */
  readonly calling: string;
  /** Status while the far end rings. */
  readonly ringing: string;
  /** Status during a call; the timer follows it. */
  readonly inCall: string;
  /** Status while hanging up. */
  readonly ending: string;
  /** Status once an app that calls back has hung up, until its callback rings. */
  readonly waitingForCallback: string;
  /** Status while the callback rings. */
  readonly incoming: string;
  /** Button that answers the callback. */
  readonly answer: string;
  /** Button that turns the callback down. */
  readonly decline: string;
  /** Read before a callback's address in recent calls. */
  readonly callback: string;
  /** After the visitor hung up. */
  readonly endedByYou: string;
  /** After the far end hung up. */
  readonly endedByThem: string;
  /** Status after a failure; the banner above says why. */
  readonly callFailed: string;
  /** Read before the last call's address and length by screen readers. */
  readonly lastCall: string;
  /** The button that opens the phone from its corner. */
  readonly open: string;
  /** Added to {@link PhoneLabels.open} while a call is going on. */
  readonly openInCall: string;
  /** Added to {@link PhoneLabels.open} while a problem needs the visitor. */
  readonly openProblem: string;
  /** The button that shrinks the phone back to its corner. */
  readonly minimize: string;
  /** The menu button's accessible name. */
  readonly menu: string;
  /** Menu item and dialog title: what this phone is. */
  readonly about: string;
  /** Menu item and dialog title: the phone's settings. */
  readonly settings: string;
  /** Menu item and dialog title: how to use the phone. */
  readonly help: string;
  /** The name of the menu of the Settings dialog's sections. */
  readonly settingsSections: string;
  /** Each section's name in that menu. */
  readonly settingsTabNames: Readonly<Record<'window' | 'audio' | 'apps', string>>;
  /** The UI section's heading over the window's own settings. */
  readonly windowGroup: string;
  /** The UI section's heading over the Logs and Flow tabs' settings. */
  readonly logGroup: string;
  /** The Settings dialog's heading over the microphone and speaker. */
  readonly audioSettings: string;
  /** The setting that lets the visitor move the window. */
  readonly movable: string;
  /** The theme field's label. */
  readonly theme: string;
  /** Each theme's name. */
  readonly themes: Readonly<Record<PhoneTheme, string>>;
  /** The field for the text size in the Logs and Flow tabs. */
  readonly logSize: string;
  /** Why that setting is off on phone screens. */
  readonly movableOnPhones: string;
  /** The handle at the window's top-left corner that resizes it, by drag or arrow keys. */
  readonly resizeHandle: string;
  /** The separator between the call's controls and the recent calls. */
  readonly splitHandle: string;
  /** The handle that moves the window. */
  readonly move: string;
  /** The address field's label. */
  readonly address: string;
  /** The address field's placeholder. */
  readonly addressPlaceholder: string;
  /** The button that opens the address suggestions. */
  readonly suggestions: string;
  /** In the suggestions when nothing matches what was typed. */
  readonly noSuggestions: string;
  /** The volume slider's accessible name. */
  readonly volume: string;
  /** The volume's number field. */
  readonly volumePercent: string;
  /** The speaker button that mutes and unmutes the call's sound. */
  readonly muteSound: string;
  /** The label of the keys sent so far during a call. */
  readonly keysSent: string;
  /** The microphone level meter's accessible name. */
  readonly microphoneLevel: string;
  /** The microphone alert's name. */
  readonly microphoneAlert: string;
  /** The alert's text: why the phone needs the microphone. */
  readonly microphoneNeeded: string;
  /** Added while the browser's own prompt is up. */
  readonly microphoneWaiting: string;
  /** The link beside it that opens the microphone alert. */
  readonly turnOnMicrophone: string;
  /** The alert's button that brings up the browser's prompt. */
  readonly allowMicrophone: string;
  /** The microphone list. */
  readonly microphone: string;
  /** The speaker list. */
  readonly speaker: string;
  /** The first entry of each list: the browser's own choice. */
  readonly defaultDevice: string;
  /** Instead of the speaker list where the browser can't pick one. */
  readonly systemOutput: string;
  /** The Settings checkbox that turns the microphone on or off for calls. */
  readonly useMicrophone: string;
  /** The codec field's label. */
  readonly recordingCodec: string;
  /** Each codec's name. */
  readonly codecs: Readonly<Record<RecordingCodec, string>>;
  /** The container field's label. */
  readonly recordingContainer: string;
  /** Each container's name. */
  readonly containers: Readonly<Record<RecordingContainer, string>>;
  /** The bitrate field's label. */
  readonly recordingBitrate: string;
  /** A bitrate, such as "64 kbps". */
  readonly kilobits: (rate: string) => string;
  /** A codec in its container, such as "Opus in WebM". */
  readonly codecIn: (codec: string, container: string) => string;
  /** In place of a bitrate, for a lossless codec. */
  readonly lossless: string;
  /** The sample rate field's label. */
  readonly recordingSampleRate: string;
  /** A sample rate, such as "48 kHz". */
  readonly kilohertz: (rate: string) => string;
  /** The planned setting that makes the call itself use the recording's format. */
  readonly matchCallAudio: string;
  /** Beside a control for a planned feature that isn't built yet. */
  readonly notImplemented: string;
  /** Beside a recording format that this browser can't record. */
  readonly unsupportedHere: string;
  /** The button that shows the microphone's level until pressed again. */
  readonly testMicrophone: string;
  /** The setting that lets the visitor resize the window. */
  readonly resizable: string;
  /** The heading over the call return app's settings. */
  readonly callReturn: string;
  /** The call return delay field. */
  readonly callReturnDelay: string;
  /** A number of seconds, such as "15 seconds". */
  readonly secondsLong: (seconds: number) => string;
  /** The Flow tab's lane for the app that menu option 4 joins the call to. */
  readonly flowApp: string;
  /** The audio's row in the ladder; `{codec}` is filled in, such as `opus/48000/2`. */
  readonly flowMedia: string;
  /** Added to the audio's row when it goes through the TURN relay. */
  readonly flowMediaRelay: string;
  /** The audio's row when the SDP names no codec. */
  readonly flowMediaPlain: string;
  /** Says where an App lane step comes from. */
  readonly flowAppHelp: string;
  /** The heading of the recording settings. */
  readonly recordingSettings: string;
  /** The checkbox that keeps the visitor's own copy of each call. */
  readonly keepRecording: string;
  /** The info button beside that checkbox. */
  readonly aboutRecording: string;
  /** What the info button opens: whose recording this is. */
  readonly aboutRecordingText: string;
  /** The channels field's label. */
  readonly recordingChannels: string;
  /** The stereo choice. */
  readonly channelsStereo: string;
  /** The mono choice. */
  readonly channelsMono: string;
  /** The Audio tab of a recent call. */
  readonly audio: string;
  /** The Audio tab's player, with `{address}`. */
  readonly recordingOf: string;
  /** The link that saves the recording. */
  readonly downloadRecording: string;
  /** Shown in the Audio tab when the browser kept no copy of the call. */
  readonly noRecording: string;
  /** The button that skips back a few seconds. */
  readonly skipBack: string;
  /** The button that skips forward a few seconds. */
  readonly skipForward: string;
  /** The toggle that repeats the picked part, or the whole recording. */
  readonly loop: string;
  /** How to use the waveform. */
  readonly waveformHelp: string;
  /** The waveform's accessible name. */
  readonly waveformLabel: string;
  /** The group of buttons that switch what the waveform shows. */
  readonly waveformView: string;
  /** Each of those views' names. */
  readonly waveformViews: Readonly<Record<'wave' | 'spectrogram', string>>;
  /** The mute button's name while calls go without the microphone. */
  readonly microphoneIsOff: string;
  /** Help's heading over the microphone's part. */
  readonly microphoneHelp: string;
  /** Help's words before the link to the microphone setting. */
  readonly microphoneHelpText: string;
  /** Help's link to the microphone setting. */
  readonly openMicrophoneSetting: string;
  /** Above the level while the visitor tries the microphone. */
  readonly speakToTest: string;
  /** Closes the device lists. */
  readonly done: string;
  /** The message that slides out beside the corner button, once a visit. */
  readonly hint: string;
  /** The call history's heading. */
  readonly recentCalls: string;
  /** A history listing's redial button; `{address}` is replaced. */
  readonly redial: string;
  /** A history listing's result for a call nobody answered. */
  readonly notAnswered: string;
  /** A history listing's result for a call that failed. */
  readonly failed: string;
  /** The tab with a call's SIP log. */
  readonly logs: string;
  /** The log's accessible name; `{address}` is replaced. */
  readonly logOf: string;
  /** Marks a message the browser sent, in the log. */
  readonly sent: string;
  /** Marks a message the browser received, in the log. */
  readonly received: string;
  /** Instead of the log when a call sent no SIP at all. */
  readonly emptyLog: string;
  /** The drawer's tab with the call's ladder diagram. */
  readonly flow: string;
  /** The ladder's name; `{address}` is the address called. */
  readonly flowOf: string;
  /** The ladder's lane for the visitor's browser. */
  readonly flowBrowser: string;
  /** The ladder's lane for the SIP bridge the browser calls through. */
  readonly flowBridge: string;
  /** The ladder's lane for the server behind the bridge. */
  readonly flowServer: string;
  /** The bridge's mark when it kept the browser's message back and didn't answer it. */
  readonly flowRefused: string;
  /** The same when it answered; `{status}` is its answer's code, such as 403. */
  readonly flowRefusedWith: string;
  /** The details of a refusal. */
  readonly flowRefusedHelp: string;
  /** Marks what the bridge sent the server, in the log. */
  readonly forwarded: string;
  /** Marks a message the bridge kept back, in the log. */
  readonly refused: string;
  /** The ladder's lane for the far end's own server, on a call that skips the bridge. */
  readonly flowFarEnd: string;
  /** Read out between an arrow's two lanes, as in "Browser to Bridge". */
  readonly flowTo: string;
  /** Under the ladder until a message is chosen. */
  readonly flowChoose: string;
  /** The name of a chosen message's details; `{message}` is its label, such as `INVITE`. */
  readonly flowDetails: string;
  /** The details tab with the message's headers. */
  readonly flowHeaders: string;
  /** The details tab with the message's SDP. */
  readonly flowSdp: string;
  /** The details tab with the message as it was sent. */
  readonly flowRaw: string;
  /** Instead of the SDP when a message has none. */
  readonly flowNoSdp: string;
  /** Shown in Safari, and in every browser on an iPhone or iPad, until closed. */
  readonly safariUntested: string;
  /** The button that closes that notice. */
  readonly closeNotice: string;
  /** What to tell the visitor for each problem. `{seconds}` is replaced when known. */
  readonly problems: Readonly<Record<CallProblem, string>>;
}

/** The phone card's words in American English. */
export const defaultLabels: PhoneLabels = {
  call: 'Call',
  hangUp: 'Hang up',
  cancel: 'Cancel',
  mute: 'Mute',
  callLength: 'Call length',
  dialPad: 'Dial pad',
  open: 'Open the phone',
  openInCall: ', call in progress',
  openProblem: ', needs attention',
  minimize: 'Minimize the phone',
  menu: 'Phone menu',
  about: 'About',
  settings: 'Settings',
  help: 'Help',
  settingsSections: 'Settings sections',
  settingsTabNames: { window: 'UI', audio: 'Audio', apps: 'Apps' },
  windowGroup: 'Window',
  logGroup: 'Log',
  audioSettings: 'Microphone and speaker',
  movable: 'Detach widget',
  theme: 'Theme',
  themes: {
    navy: 'Navy glass',
    light: 'Light',
    contrast: 'High contrast',
    site: 'Follow the site’s light or dark mode',
  },
  logSize: 'Font Size',
  movableOnPhones: 'On phone screens the phone stays docked at the bottom.',
  resizeHandle: 'Resize the phone',
  splitHandle: 'Share the height between the call and recent calls',
  move: 'Move the phone. Drag it, or use the arrow keys.',
  address: 'Address',
  addressPlaceholder: 'user@example.com…',
  suggestions: 'Show demo apps',
  noSuggestions: 'No demo app matches. You can still call this address.',
  volume: 'Volume',
  volumePercent: 'Volume, percent',
  muteSound: 'Mute sound',
  keysSent: 'Keys sent',
  microphoneLevel: 'Microphone level',
  microphoneAlert: 'Microphone',
  microphoneNeeded: 'The phone needs your microphone so the IVR can hear you.',
  microphoneWaiting: 'Choose Allow in your browser’s prompt. The call starts once it does.',
  allowMicrophone: 'Allow mic to list devices',
  turnOnMicrophone: 'Turn on the microphone',
  useMicrophone: 'Enable microphone',
  recordingCodec: 'Codec',
  codecs: { opus: 'Opus', vorbis: 'Vorbis', aac: 'AAC', mp3: 'MP3', flac: 'FLAC', pcm: 'PCM' },
  recordingContainer: 'Container',
  containers: {
    webm: 'WebM',
    ogg: 'Ogg',
    mp4: 'MP4',
    mpeg: 'MP3 file',
    flac: 'FLAC file',
    wav: 'WAV',
  },
  recordingBitrate: 'Bitrate',
  kilobits: (rate) => `${rate} kbps`,
  codecIn: (codec, container) => `${codec} in ${container}`,
  lossless: 'Lossless',
  recordingSampleRate: 'Sample rate',
  kilohertz: (rate) => `${rate} kHz`,
  matchCallAudio: 'Use these for the call itself',
  notImplemented: 'Not implemented yet',
  unsupportedHere: 'not supported by this browser',
  testMicrophone: 'Test microphone',
  resizable: 'Resize controls',
  callReturn: 'Call return',
  callReturnDelay: 'Call back after',
  secondsLong: (seconds) => `${new Intl.NumberFormat('en-US').format(seconds)} seconds`,
  flowApp: 'App',
  flowMedia: 'RTP audio, {codec}',
  flowMediaRelay: 'through the relay',
  flowMediaPlain: 'RTP audio',
  flowAppHelp:
    'Asterisk’s own summary of its call to the app that menu option 4 joins. That call stays inside Asterisk, so the browser sees none of its SIP. Times come from that summary.',
  recordingSettings: 'Call recording',
  keepRecording: 'Record calls in this browser',
  aboutRecording: 'About this recording',
  aboutRecordingText:
    'Your browser makes this recording, and it stays on your device. It is separate from any recording the server makes, which this setting doesn’t change.',
  recordingChannels: 'Channels',
  channelsStereo: 'Stereo',
  channelsMono: 'Mono',
  audio: 'Audio',
  recordingOf: 'Your recording of the call to {address}',
  downloadRecording: 'Download',
  noRecording: 'This browser kept no recording of this call.',
  skipBack: 'Back 3 s',
  skipForward: 'Forward 3 s',
  loop: 'Loop',
  waveformHelp:
    'Click the waveform to jump there, or drag across it to pick a part. Play then stays inside that part, and a click outside it clears it. Scroll with Ctrl or ⌘ to zoom.',
  waveformLabel: 'Recording position',
  waveformView: 'Show',
  waveformViews: { wave: 'Wave', spectrogram: 'Spectrogram' },
  microphoneIsOff: 'Microphone off',
  microphoneHelp: 'Microphone',
  microphoneHelpText:
    'Calls work without the microphone, but the IVR can’t hear you. Turn it on with the link under the address, or in',
  openMicrophoneSetting: 'Settings',
  microphone: 'Microphone',
  speaker: 'Speaker',
  defaultDevice: 'Default',
  systemOutput: 'This browser plays calls through your system’s sound output.',
  speakToTest: 'Speak to see the level',
  done: 'Done',
  hint: 'Call my IVR',
  ready: 'Ready to call.',
  connecting: 'Connecting…',
  waitingForMicrophone: 'Waiting for the microphone…',
  calling: 'Calling…',
  ringing: 'Ringing…',
  inCall: 'Connected',
  ending: 'Hanging up…',
  waitingForCallback: 'It hung up. Waiting for the callback…',
  incoming: 'Calling you back…',
  answer: 'Answer',
  decline: 'Decline',
  callback: 'Callback from',
  endedByYou: 'Call ended.',
  endedByThem: 'The other side hung up.',
  callFailed: 'Call failed.',
  lastCall: 'Last call',
  recentCalls: 'Recent calls',
  redial: 'Call {address} again',
  notAnswered: 'Not answered',
  failed: 'Failed',
  logs: 'Logs',
  logOf: 'SIP log of the call to {address}',
  sent: 'Sent',
  received: 'Received',
  emptyLog: 'No SIP messages: the call ended before it was placed.',
  flow: 'Flow',
  flowOf: 'SIP flow of the call to {address}',
  flowBrowser: 'Browser',
  flowBridge: 'Bridge',
  flowServer: 'Asterisk',
  flowRefused: 'Refused',
  flowRefusedWith: 'Refused, {status}',
  flowRefusedHelp:
    'The bridge kept the message above back from the server. When it could, it answered with the status shown.',
  forwarded: 'Forwarded by the bridge',
  refused: 'Refused by the bridge',
  flowFarEnd: 'Server',
  flowTo: 'to',
  flowChoose: 'Choose a message to see its headers, SDP and raw text.',
  flowDetails: '{message} details',
  flowHeaders: 'Headers',
  flowSdp: 'SDP',
  flowRaw: 'Raw',
  flowNoSdp: 'No SDP in this message.',
  safariUntested:
    'This phone is not tested in Safari or on iPhone and iPad yet, so calls may have no sound. If you hear nothing, use Chrome, Edge or Firefox on a computer.',
  closeNotice: 'Close this notice',
  problems: {
    'microphone-blocked':
      'The microphone is blocked. Allow it for this site in your browser, then call again.',
    'no-microphone': 'No microphone was found. Connect one, then call again.',
    busy: 'The phone is busy. Try again in {seconds} seconds.',
    unavailable: 'The phone is not available right now. Try again later.',
    connection: 'The connection dropped. Call again to reconnect.',
    failed: 'The call could not be completed. Try again.',
    audio:
      'The call connected, but its audio could not get through. Check your network, then call again.',
    relay:
      'The phone could not reach its audio relay, so the call would have no sound. Check your network or firewall, then call again.',
    'loopback-relay':
      'The audio relay is on a loopback address (such as 127.0.0.1), which this browser leaves out of calls.',
    'no-webrtc':
      'That address does not take calls from browsers: its server has no SIP over secure WebSocket (WebRTC) endpoint.',
    'bad-address': 'That is not a SIP address. Try one like sip:user@example.com.',
  },
};

/**
 * The words for how the last call finished: how it ended, or what went wrong.
 *
 * @param outcome - How it finished.
 * @param labels - The words to use.
 * @returns One or two short sentences.
 */
export function outcomeText(outcome: CallOutcome, labels: PhoneLabels): string {
  if (outcome.kind === 'ended')
    return outcome.by === 'you' ? labels.endedByYou : labels.endedByThem;
  const text = labels.problems[outcome.problem];
  if (outcome.retryAfterSeconds !== undefined) {
    return text.replace(
      '{seconds}',
      new Intl.NumberFormat('en-US').format(outcome.retryAfterSeconds),
    );
  }
  // Without a wait to show, drop the sentence that would hold it.
  return text.replace(/\s*[^.]*\{seconds\}[^.]*\./, '').trim() || text;
}

/**
 * The status line for a state, without the call timer. After a failure it only says the call
 * failed: {@link outcomeText} has the reason, for the banner.
 *
 * @param state - Where the call is.
 * @param labels - The words to use.
 * @returns One short sentence.
 */
export function statusText(state: CallState, labels: PhoneLabels): string {
  switch (state.status) {
    case 'idle':
      if (state.last === undefined) return labels.ready;
      // A failure's reason goes in the banner; the status only says that it failed.
      return state.last.kind === 'failed' ? labels.callFailed : outcomeText(state.last, labels);
    case 'connecting':
      return state.phase === 'microphone' ? labels.waitingForMicrophone : labels.connecting;
    case 'calling':
      return state.ringing ? labels.ringing : labels.calling;
    case 'in-call':
      return labels.inCall;
    case 'ending':
      return labels.ending;
    case 'waiting':
      return labels.waitingForCallback;
    case 'incoming':
      return labels.incoming;
    case 'answering':
      return labels.connecting;
  }
}

/**
 * Formats a call's length as `m:ss`, or `h:mm:ss` past an hour.
 *
 * @param seconds - Whole seconds since the call was answered.
 * @returns The length, such as `1:05`.
 */
export function formatDuration(seconds: number): string {
  const two = new Intl.NumberFormat('en-US', { minimumIntegerDigits: 2 });
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = two.format(whole % 60);
  return hours > 0 ? `${hours}:${two.format(minutes)}:${rest}` : `${minutes}:${rest}`;
}
