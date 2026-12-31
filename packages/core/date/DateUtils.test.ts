import { afterEach, describe, expect, it } from 'vitest';
import { configureCore } from '../config/CoreConfig';
import { DateUtils } from './DateUtils';

afterEach(() => configureCore({ locale: 'en', timezone: 'UTC' }));

describe('DateUtils.dateFormatter', () => {
  it('writes the calendar day with two-digit month and day', () => {
    expect(DateUtils.dateFormatter(new Date('2026-03-05T12:00:00Z'))).toBe('2026-03-05');
    expect(DateUtils.dateFormatter(new Date('2026-11-25T12:00:00Z'))).toBe('2026-11-25');
  });

  // The day a business is on is the day in its own time zone, not the one the instant has in UTC.
  it('takes the day in the configured time zone', () => {
    const lateEveningInLima = new Date('2026-01-01T03:30:00Z');

    expect(DateUtils.dateFormatter(lateEveningInLima)).toBe('2026-01-01');

    configureCore({ timezone: 'America/Lima' });
    expect(DateUtils.dateFormatter(lateEveningInLima)).toBe('2025-12-31');
  });
});

describe('DateUtils.dateParser', () => {
  it('reads a calendar day as that day in local time', () => {
    const date = DateUtils.dateParser('2026-03-05');

    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 2, 5]);
    expect([date.getHours(), date.getMinutes()]).toEqual([0, 0]);
  });

  it('answers now for text that is not a calendar day', () => {
    const before = Date.now();

    for (const text of ['', 'tomorrow', '2026-03', '2026-xx-05']) {
      const parsed = DateUtils.dateParser(text).getTime();
      expect(parsed).toBeGreaterThanOrEqual(before - 1000);
      expect(parsed).toBeLessThanOrEqual(Date.now() + 1000);
    }
  });
});

describe('DateUtils.format', () => {
  it('writes day, short month and year in the configured locale by default', () => {
    expect(DateUtils.format('2026-03-05T12:00:00Z')).toBe('Mar 5, 2026');

    configureCore({ locale: 'es-PE' });
    expect(DateUtils.format('2026-03-05T12:00:00Z')).toMatch(/^5 mar\.? 2026$/);
  });

  it('uses the options it is given instead of the default ones', () => {
    expect(DateUtils.format('2026-03-05T12:00:00Z', { month: 'long', year: 'numeric' })).toBe(
      'March 2026',
    );
  });

  it('shows the day in the configured time zone', () => {
    configureCore({ timezone: 'America/Lima' });

    expect(DateUtils.format('2026-01-01T03:30:00Z')).toBe('Dec 31, 2025');
  });
});

describe('DateUtils arithmetic', () => {
  const day = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()];

  it('adds days across the end of a month and leaves its argument alone', () => {
    const start = new Date(2026, 0, 30);

    expect(day(DateUtils.addDays(start, 3))).toEqual([2026, 2, 2]);
    expect(day(DateUtils.addDays(start, -30))).toEqual([2025, 12, 31]);
    expect(day(start)).toEqual([2026, 1, 30]);
  });

  it('adds months and years', () => {
    expect(day(DateUtils.addMonths(new Date(2026, 10, 15), 3))).toEqual([2027, 2, 15]);
    expect(day(DateUtils.addYears(new Date(2026, 5, 1), -2))).toEqual([2024, 6, 1]);
  });

  it('counts the days between two dates whatever their order', () => {
    expect(DateUtils.dayDiff('2026-03-01T00:00:00Z', '2026-03-11T00:00:00Z')).toBe(10);
    expect(DateUtils.dayDiff('2026-03-11T00:00:00Z', '2026-03-01T00:00:00Z')).toBe(10);
    // Part of a day counts as a day.
    expect(DateUtils.dayDiff('2026-03-01T00:00:00Z', '2026-03-01T06:00:00Z')).toBe(1);
    expect(DateUtils.dayDiff('2026-03-01T00:00:00Z', '2026-03-01T00:00:00Z')).toBe(0);
  });

  it('counts calendar months forward and never below zero', () => {
    expect(DateUtils.monthDiff(new Date(2026, 0, 31), new Date(2026, 1, 1))).toBe(1);
    expect(DateUtils.monthDiff(new Date(2025, 10, 1), new Date(2026, 1, 1))).toBe(3);
    expect(DateUtils.monthDiff(new Date(2026, 5, 1), new Date(2026, 5, 30))).toBe(0);
    expect(DateUtils.monthDiff(new Date(2026, 5, 1), new Date(2026, 2, 1))).toBe(0);
  });
});
