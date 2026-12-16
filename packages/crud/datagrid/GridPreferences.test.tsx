import { describe, expect, it } from 'vitest';
import { resolveHeaderFilterRow } from './GridPreferences';

describe('resolveHeaderFilterRow', () => {
  it('follows the resource when the person has no preference', () => {
    expect(resolveHeaderFilterRow(undefined, {})).toBe(true);
    expect(resolveHeaderFilterRow(true, {})).toBe(true);
  });

  it('lets the person turn the row off or on', () => {
    expect(resolveHeaderFilterRow(undefined, { filterRow: false })).toBe(false);
    expect(resolveHeaderFilterRow(true, { filterRow: false })).toBe(false);
    expect(resolveHeaderFilterRow(undefined, { filterRow: true })).toBe(true);
  });

  it('never shows a row the resource turned off', () => {
    expect(resolveHeaderFilterRow(false, { filterRow: true })).toBe(false);
  });
});
