/**
 * Core of the browser phone: the call state machine and the SIP adapter interface
 * (ADR 0025). Framework-free, so the React hook and the phone card build on top of it.
 *
 * @packageDocumentation
 */

export { callReducer, initialCallState } from './call-state';
export type { CallAction, CallOutcome, CallProblem, CallState } from './call-state';
export {
  defaultHistoryMinutes,
  historyStorageKey,
  loadHistory,
  logMessage,
  maxHistoryCalls,
  maxLogMessages,
  maxMessageLength,
  nextExpiry,
  pruneHistory,
  saveHistory,
} from './call-history';
export type { CallRecord, CallResult, LoggedMessage } from './call-history';
export { onPhoneOpenRequest, requestPhoneOpen } from './open-request';
export { hidden, learnAddresses, participants, scrubSipText, type AddressNames } from './scrub';
export { PhoneError } from './sip-adapter';
export type {
  MicrophoneChoice,
  PhoneSession,
  SipAdapter,
  SipAdapterEvent,
  SipTraffic,
  WebPhoneConfig,
} from './sip-adapter';
