/**
 * Core of the browser phone: the call state machine and the SIP adapter interface
 * (ADR 0025). Framework-free, so the React hook and the phone card build on top of it.
 *
 * @packageDocumentation
 */

export { callReducer, initialCallState } from './call-state';
export type { CallAction, CallState } from './call-state';
export type { SipAdapter, SipAdapterEvent, SipCredentials, WebPhoneConfig } from './sip-adapter';
