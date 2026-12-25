/**
 * The browser phone (ADR 0025): the core, the JsSIP adapter, the React hook and the widget.
 *
 * @packageDocumentation
 */

export * from './core';
export { JsSipAdapter } from './adapters/jssip';
export type { JsSipAdapterOptions, JsSipModule } from './adapters/jssip';
export { useWebPhone } from './react/use-web-phone';
export type { LastCall, WebPhone } from './react/use-web-phone';
export { useAudioLevel, levelFromSamples } from './react/use-audio-level';
export { PhoneWidget, dialKeys, microphoneNoticeDelayMs } from './components/PhoneWidget';
export type { PhoneWidgetProps } from './components/PhoneWidget';
export type { PhoneApp } from './components/AddressField';
export { defaultLabels } from './components/labels';
export type { PhoneLabels } from './components/labels';
