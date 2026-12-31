import { describe, expect, it } from 'vitest';
import { fitTabs } from './fitTabs';

describe('fitTabs', () => {
  it('keeps every tab when they all fit', () => {
    expect(fitTabs([100, 100, 100], 300, 70, 0)).toEqual([0, 1, 2]);
  });

  it('leaves room for Más and stops at the first tab that does not fit', () => {
    expect(fitTabs([100, 100, 100, 100], 320, 70, 0)).toEqual([0, 1]);
  });

  it('keeps the active tab in sight in place of the last ones that fit', () => {
    expect(fitTabs([100, 100, 100, 100], 320, 70, 3)).toEqual([0, 3]);
    expect(fitTabs([100, 100, 100, 150], 320, 70, 3)).toEqual([0, 3]);
  });

  it('fills the room the swap leaves with the next tabs that fit', () => {
    expect(fitTabs([140, 148, 106, 108, 118, 90], 463, 76, 4)).toEqual([0, 2, 4]);
  });

  it('shows the active tab alone when the bar has room for nothing else', () => {
    expect(fitTabs([100, 100, 100], 120, 70, 2)).toEqual([2]);
  });

  // It used to add up to NaN, show every tab and hand back an index with no tab behind it.
  it('treats an active index that names no tab as no active tab', () => {
    expect(fitTabs([100, 100, 100, 100], 320, 70, 9)).toEqual([0, 1]);
  });
});
