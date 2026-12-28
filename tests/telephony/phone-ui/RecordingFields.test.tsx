import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { defaultRecordingSettings } from '@/apps/sip-phone/adapters/call-recorder';
import { defaultLabels } from '@/apps/sip-phone/components/labels';
import {
  RecordingFields,
  readRecordingSettings,
} from '@/apps/sip-phone/components/RecordingFields';

describe('the recording settings', () => {
  it('reads what was stored, and keeps the default for anything missing or not understood', () => {
    expect(readRecordingSettings(null)).toEqual(defaultRecordingSettings);
    expect(readRecordingSettings('not json')).toEqual(defaultRecordingSettings);
    const stored = {
      keep: false,
      codec: 'pcm',
      container: 'wav',
      channels: 'mono',
      bitrate: 128,
      sampleRate: 16000,
    };
    expect(readRecordingSettings(JSON.stringify(stored))).toEqual(stored);
    expect(
      readRecordingSettings('{"keep":"yes","codec":"opus","container":"wav","channels":5}'),
    ).toEqual(defaultRecordingSettings);
    expect(readRecordingSettings('{"bitrate":65,"sampleRate":"48000"}')).toEqual(
      defaultRecordingSettings,
    );
    // An old stored choice, from before codecs and containers, falls back to the default.
    expect(readRecordingSettings('{"keep":true,"format":"wav","channels":"mono"}')).toEqual({
      ...defaultRecordingSettings,
      channels: 'mono',
    });
  });

  function Fields({ supports }: { readonly supports: (type: string) => boolean }) {
    const [settings, setSettings] = useState(defaultRecordingSettings);
    return (
      <RecordingFields
        settings={settings}
        onChange={(change) => setSettings((current) => ({ ...current, ...change }))}
        labels={defaultLabels}
        supports={supports}
      />
    );
  }
  const chrome = (type: string) =>
    ['audio/webm;codecs=opus', 'audio/webm;codecs=pcm', 'audio/wav'].includes(type);
  const options = (field: HTMLElement) =>
    Array.from(field.querySelectorAll('option'), (option) => [option.textContent, option.disabled]);

  it('offers only containers that go with the codec, and marks what this browser can’t record', async () => {
    const user = userEvent.setup();
    render(<Fields supports={chrome} />);
    const codec = screen.getByRole('combobox', { name: 'Codec' });
    const container = screen.getByRole('combobox', { name: 'Container' });
    expect(options(codec)).toEqual([
      ['Opus', false],
      ['Vorbis (not supported by this browser)', true],
      ['AAC (not supported by this browser)', true],
      ['MP3 (not supported by this browser)', true],
      ['FLAC (not supported by this browser)', true],
      ['PCM', false],
    ]);
    expect(options(container)).toEqual([
      ['WebM', false],
      ['Ogg (not supported by this browser)', true],
      ['MP4 (not supported by this browser)', true],
    ]);
    await user.selectOptions(codec, 'PCM');
    expect(options(container)).toEqual([
      ['WAV', false],
      ['WebM', false],
    ]);
    expect(container).toHaveValue('wav');
    // PCM is lossless, so there is no bitrate to pick.
    expect(screen.getByRole('combobox', { name: 'Bitrate' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Bitrate' })).toHaveDisplayValue('Lossless');
    await user.selectOptions(codec, 'Opus');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Bitrate' }), '128 kbps');
    expect(screen.getByRole('combobox', { name: 'Bitrate' })).toHaveValue('128');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sample rate' }), '16 kHz');
    expect(screen.getByRole('combobox', { name: 'Sample rate' })).toHaveValue('16000');
    expect(options(screen.getByRole('combobox', { name: 'Channels' }))).toEqual([
      ['Mono', false],
      ['Stereo', false],
    ]);
  });

  it('explains by mouse, tap or keyboard that the server records separately', async () => {
    const user = userEvent.setup();
    render(<Fields supports={chrome} />);
    const about = screen.getByRole('button', { name: 'About this recording' });
    await user.click(about);
    expect(screen.getByRole('dialog', { name: 'About this recording' })).toHaveTextContent(
      /separate from any recording the server makes/,
    );
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(about).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog', { name: 'About this recording' })).toBeInTheDocument();
  });

  it('keeps every field in place, disabled, while no recording is kept', async () => {
    const user = userEvent.setup();
    render(<Fields supports={chrome} />);
    await user.click(screen.getByRole('checkbox', { name: 'Record calls in this browser' }));
    for (const name of ['Codec', 'Container', 'Channels', 'Bitrate', 'Sample rate']) {
      expect(screen.getByRole('combobox', { name })).toBeDisabled();
    }
    expect(screen.queryByText(/never leaves your device/)).toBeNull();
  });

  it('shows the planned setting for the call’s own format, disabled, marked as not built', () => {
    render(<Fields supports={chrome} />);
    expect(screen.getByRole('checkbox', { name: 'Use these for the call itself' })).toBeDisabled();
    expect(screen.getByText('Not implemented yet')).toBeInTheDocument();
  });
});
