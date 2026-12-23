import { describe, expect, it } from 'vitest';
import { phoneBridgeHost } from '@/lib/voice/bridge';

describe('phoneBridgeHost', () => {
  it('shows no phone unless VOICE_ENABLED is true', () => {
    expect(phoneBridgeHost({})).toBeUndefined();
    expect(phoneBridgeHost({ VOICE_ENABLED: '1' })).toBeUndefined();
  });

  it('needs no secrets, so an image can be built with the phone on', () => {
    expect(phoneBridgeHost({ VOICE_ENABLED: 'true' })).toBe('localhost');
  });

  it('names the host of VOICE_BRIDGE_URL', () => {
    expect(
      phoneBridgeHost({ VOICE_ENABLED: 'true', VOICE_BRIDGE_URL: 'wss://rcalvert.dev/sip' }),
    ).toBe('rcalvert.dev');
  });
});
