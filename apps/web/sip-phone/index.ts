/**
 * The browser phone (ADR 0025): the core, the JsSIP adapter, the React hook and the card.
 *
 * @packageDocumentation
 */

export * from './core';
export { JsSipAdapter } from './adapters/jssip';
export type { JsSipAdapterOptions, JsSipModule } from './adapters/jssip';
export { useWebPhone } from './react/use-web-phone';
export type { WebPhone } from './react/use-web-phone';
export { PhoneCard, dialKeys } from './components/PhoneCard';
export type { PhoneCardProps } from './components/PhoneCard';
export { defaultLabels } from './components/labels';
export type { PhoneLabels } from './components/labels';
