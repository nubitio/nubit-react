import { describe, expect, it } from 'vitest';
import { userNarrowedRows } from './userNarrowedRows';

describe('userNarrowedRows', () => {
  it('is false for a grid the person has not filtered, whatever its fixed filter', () => {
    expect(userNarrowedRows(0, undefined)).toBe(false);
    expect(userNarrowedRows(0, '   ')).toBe(false);
  });

  it('is true for a filter or a search of the person', () => {
    expect(userNarrowedRows(1, undefined)).toBe(true);
    expect(userNarrowedRows(0, 'acme')).toBe(true);
  });
});
