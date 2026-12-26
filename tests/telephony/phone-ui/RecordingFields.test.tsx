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
    expect(readRecordingSettings('{"keep":false,"format":"wav","channels":"mono"}')).toEqual({
      keep: false,
      format: 'wav',
      channels: 'mono',
    });
    expect(readRecordingSettings('{"keep":"yes","format":"mp3","channels":5}')).toEqual(
      defaultRecordingSettings,
    );
  });

  it('changes the format and channels, and hides them when no recording is kept', async () => {
    const user = userEvent.setup();
    function Fields() {
      const [settings, setSettings] = useState(defaultRecordingSettings);
      return (
        <RecordingFields
          settings={settings}
          onChange={(change) => setSettings((current) => ({ ...current, ...change }))}
          labels={defaultLabels}
        />
      );
    }
    render(<Fields />);
    await user.selectOptions(screen.getByLabelText('Format'), 'WAV (uncompressed)');
    expect(screen.getByLabelText('Format')).toHaveValue('wav');
    await user.selectOptions(screen.getByLabelText('Channels'), 'Mono');
    expect(screen.getByLabelText('Channels')).toHaveValue('mono');
    await user.click(screen.getByRole('checkbox', { name: 'Keep my own recording of each call' }));
    expect(screen.queryByLabelText('Format')).toBeNull();
    expect(screen.getByText(/never leaves your device/)).toBeVisible();
  });
});
