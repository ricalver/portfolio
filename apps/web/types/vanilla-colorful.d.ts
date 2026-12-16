/**
 * JSX types for the vanilla-colorful web components used by the colour pickers.
 *
 * @packageDocumentation
 */

import type { DetailedHTMLProps, HTMLAttributes, Ref } from 'react';

/** Attributes shared by `<hex-color-picker>` and `<hex-input>`. */
interface ColorElementProps extends DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> {
  /** The current colour as a hex string, such as `#0a6b75`. */
  color?: string | undefined;
  /** For `<hex-input>`: show the leading `#`. */
  prefixed?: boolean;
  ref?: Ref<HTMLElement>;
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'hex-color-picker': ColorElementProps;
      'hex-input': ColorElementProps;
    }
  }
}
