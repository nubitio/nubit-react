import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Field } from '../field/Field';
import {
  ACTIONS_COL_WIDTH,
  AUTO_WIDTH_MAX,
  AUTO_WIDTH_MIN,
  CHECKBOX_COL_WIDTH,
  DEFAULT_COL_WIDTH,
  DETAIL_COL_WIDTH,
  INLINE_ACTIONS_COL_WIDTH,
  computeAutoColumnWidths,
  computeLayoutWidth,
  getColumnWidth,
  getPageRange,
  lockColumnWidth,
} from './gridLayoutUtils';

const field = (name: string, extra: Partial<Field> = {}): Field =>
  ({ name, label: name, ...extra }) as Field;

describe('getColumnWidth', () => {
  it('takes the width the person dragged the column to before anything else', () => {
    expect(getColumnWidth(field('a', { width: 200, minWidth: 80 }), { a: 150 }, { a: 90 })).toBe(
      150,
    );
  });

  it('then the configured width, then the measured one, then the minimum, then the default', () => {
    expect(getColumnWidth(field('a', { width: 200, minWidth: 80 }), {}, { a: 90 })).toBe(200);
    expect(getColumnWidth(field('a', { minWidth: 80 }), {}, { a: 90 })).toBe(90);
    expect(getColumnWidth(field('a', { minWidth: 80 }), {})).toBe(80);
    expect(getColumnWidth(field('a'), {})).toBe(DEFAULT_COL_WIDTH);
  });

  // "30%" is for the stylesheet; the layout arithmetic needs pixels.
  it('does not take a width written as text for a number of pixels', () => {
    expect(getColumnWidth(field('a', { width: '30%' as never }), {}, { a: 90 })).toBe(90);
  });
});

describe('lockColumnWidth', () => {
  it('pins the three widths so header and body rows stay aligned', () => {
    expect(lockColumnWidth(96)).toEqual({ width: 96, minWidth: 96, maxWidth: 96 });
  });
});

describe('computeLayoutWidth', () => {
  const base = {
    visibleFields: [field('a', { width: 100 }), field('b')],
    colWidths: { b: 150 },
    hasCheckbox: false,
    hasDetail: false,
    hasRowActions: false,
    containerWidth: 0,
  };

  it('adds up the columns', () => {
    expect(computeLayoutWidth(base)).toBe(250);
  });

  it('adds the columns the grid draws for itself', () => {
    expect(
      computeLayoutWidth({ ...base, hasCheckbox: true, hasDetail: true, hasRowActions: true }),
    ).toBe(250 + CHECKBOX_COL_WIDTH + DETAIL_COL_WIDTH + ACTIONS_COL_WIDTH);
    expect(
      computeLayoutWidth({
        ...base,
        hasRowActions: true,
        actionsColWidth: INLINE_ACTIONS_COL_WIDTH,
      }),
    ).toBe(250 + INLINE_ACTIONS_COL_WIDTH);
  });

  it('never comes out narrower than the place it is drawn in', () => {
    expect(computeLayoutWidth({ ...base, containerWidth: 900 })).toBe(900);
    expect(computeLayoutWidth({ ...base, containerWidth: 100 })).toBe(250);
  });
});

describe('getPageRange', () => {
  it('lists every page when there are few', () => {
    expect(getPageRange(0, 0)).toEqual([]);
    expect(getPageRange(2, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('keeps the first, the last and the pages around the current one', () => {
    expect(getPageRange(0, 20)).toEqual([0, 1, null, 19]);
    expect(getPageRange(3, 20)).toEqual([0, 2, 3, 4, null, 19]);
    expect(getPageRange(10, 20)).toEqual([0, null, 9, 10, 11, null, 19]);
    expect(getPageRange(16, 20)).toEqual([0, null, 15, 16, 17, 19]);
    expect(getPageRange(19, 20)).toEqual([0, null, 18, 19]);
  });
});

describe('computeAutoColumnWidths', () => {
  afterEach(() => vi.restoreAllMocks());

  /** A canvas where every character is 10 pixels wide. */
  const fakeCanvas = () => {
    const context = {
      font: '',
      measureText: (text: string) => ({ width: text.length * 10 }),
    };
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) =>
      tag === 'canvas' ? { getContext: () => context } : create(tag)) as never);
  };

  it('sizes a column to its widest cell or its header, within the limits', () => {
    fakeCanvas();

    const widths = computeAutoColumnWidths<Record<string, unknown>>({
      fields: [
        field('code'),
        field('description'),
        field('note'),
        field('fixed', { width: 80 }),
        field('drawn', { formatter: () => 'x' } as never),
      ],
      rows: [
        { code: 'A1', description: 'x'.repeat(20), note: '' },
        { code: 'A22', description: 'y'.repeat(60), note: '' },
      ],
      bodyFont: '14px sans-serif',
      headerFont: '12px sans-serif',
      getCellText: (current, row) => String(row[current.name] ?? ''),
    });

    // Header "CODE" (40) + 40 for padding and the sort icon beats the cells (30 + 28).
    expect(widths.code).toBe(80);
    // 600 of text is more than a column may take.
    expect(widths.description).toBe(AUTO_WIDTH_MAX);
    // No text in any row: the header alone decides.
    expect(widths.note).toBe(80);
    expect(widths.note).toBeGreaterThanOrEqual(AUTO_WIDTH_MIN);
    // A configured width is kept, and a formatted cell cannot be measured as text.
    expect(widths).not.toHaveProperty('fixed');
    expect(widths).not.toHaveProperty('drawn');
  });
});
