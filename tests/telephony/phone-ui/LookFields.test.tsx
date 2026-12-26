import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { defaultLabels } from '@/apps/sip-phone/components/labels';
import {
  defaultLook,
  LogSizeField,
  readLookSettings,
  ThemeField,
} from '@/apps/sip-phone/components/LookFields';

describe('the look settings', () => {
  it('reads what was stored, and keeps the default for anything missing or not understood', () => {
    expect(readLookSettings(null)).toEqual(defaultLook);
    expect(readLookSettings('not json')).toEqual(defaultLook);
    expect(readLookSettings('{"theme":"contrast","logSize":16}')).toEqual({
      theme: 'contrast',
      logSize: 16,
    });
    expect(readLookSettings('{"theme":"pink","logSize":10}')).toEqual(defaultLook);
    expect(readLookSettings('{"logSize":"14"}')).toEqual(defaultLook);
  });

  it('starts as navy glass with 12-pixel logs', () => {
    expect(defaultLook).toEqual({ theme: 'navy', logSize: 12 });
  });

  it('offers the four themes and the sizes from 11 to 16 pixels', async () => {
    const user = userEvent.setup();
    function Fields() {
      const [look, setLook] = useState(defaultLook);
      const change = (next: Partial<typeof look>) => setLook((now) => ({ ...now, ...next }));
      return (
        <>
          <ThemeField look={look} onChange={change} labels={defaultLabels} />
          <LogSizeField look={look} onChange={change} labels={defaultLabels} />
        </>
      );
    }
    render(<Fields />);
    const theme = screen.getByRole('combobox', { name: 'Theme' });
    expect(Array.from(theme.querySelectorAll('option'), (option) => option.textContent)).toEqual([
      'Navy glass',
      'Light',
      'High contrast',
      'Follow the site’s light or dark mode',
    ]);
    await user.selectOptions(theme, 'High contrast');
    expect(theme).toHaveValue('contrast');

    const size = screen.getByRole('combobox', { name: 'Text size in Logs and Flow' });
    expect(Array.from(size.querySelectorAll('option'), (option) => option.value)).toEqual([
      '11',
      '12',
      '13',
      '14',
      '15',
      '16',
    ]);
    expect(size).toHaveValue('12');
    await user.selectOptions(size, '15 pixels');
    expect(size).toHaveValue('15');
  });
});
