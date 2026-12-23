import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configureCore, getCoreLocale, getCoreTimezone } from '@nubitio/core';
import { FieldType } from '../../FieldType';
import { dateField } from '../../FieldBuilders';
import { getFieldTypeModule } from '../registry';

const field = dateField().name('validUntil').label('Valid until').build();
const cell = (value: unknown) =>
  getFieldTypeModule(FieldType.DATE).cellText(field, value, { yesLabel: 'Yes', noLabel: 'No' });

describe('a DATE cell', () => {
  const locale = getCoreLocale();
  const timezone = getCoreTimezone();
  beforeEach(() => configureCore({ locale: 'en-GB', timezone: 'America/Lima' }));
  afterEach(() => configureCore({ locale, timezone }));

  it.each([
    '2027-01-02',
    '2027-01-02T00:00:00+00:00',
    '2027-01-02T00:00:00Z',
    '2027-01-02T00:00:00.000Z',
  ])('shows the day %s as written, west of Greenwich too', (value) => {
    expect(cell(value)).toBe('02/01/2027');
  });

  it('shows the day as written east of Greenwich', () => {
    configureCore({ timezone: 'Asia/Tokyo' });
    expect(cell('2027-01-02T00:00:00+00:00')).toBe('02/01/2027');
  });

  it('shows an instant on its day in the core time zone', () => {
    expect(cell('2027-01-02T03:30:00+00:00')).toBe('01/01/2027');
    expect(cell(new Date('2027-01-02T03:30:00Z'))).toBe('01/01/2027');
  });

  it('leaves what is not a date alone', () => {
    expect(cell('')).toBe('');
    expect(cell(null)).toBe('');
    expect(cell('2027-99-99')).toBe('2027-99-99');
  });
});
