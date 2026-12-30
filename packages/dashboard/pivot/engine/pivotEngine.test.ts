import { describe, expect, it } from 'vitest';
import { EN_PIVOT_STRINGS } from '../strings';
import {
  EMPTY_PIVOT_STATE,
  areaFields,
  buildQuery,
  moveField,
  resolveFields,
  setExpansion,
  storedMeasures,
  setFilter,
  setSortBySummary,
} from '../state';
import type { PivotField, PivotRow, PivotState } from '../types';
import { accumulatorFromRemote } from './accumulator';
import { buildCube } from './cube';
import { dateParts, groupText, groupValue, pathKey } from './grouping';
import { drillLocal, fieldLookup, loadLocal } from './local';
import { buildModel, DEFAULT_LAYOUT_OPTIONS, type PivotLayoutOptions } from './model';

const SALES: PivotRow[] = [
  { region: 'North', city: 'Lima', date: '2026-01-15', product: 'Tea', amount: 100, cost: 60 },
  { region: 'North', city: 'Lima', date: '2026-02-03', product: 'Coffee', amount: 200, cost: 90 },
  { region: 'North', city: 'Piura', date: '2026-02-20', product: 'Tea', amount: 50, cost: 20 },
  { region: 'South', city: 'Cusco', date: '2026-01-09', product: 'Tea', amount: 300, cost: 150 },
  { region: 'South', city: 'Cusco', date: '2027-01-11', product: 'Coffee', amount: 400, cost: 100 },
  { region: 'South', city: null, date: '2027-03-30', product: 'Coffee', amount: 25, cost: 5 },
];

const FIELDS: PivotField[] = [
  { dataField: 'region', caption: 'Region', area: 'row' },
  { dataField: 'city', caption: 'City', area: 'row' },
  { dataField: 'date', caption: 'Year', dataType: 'date', groupInterval: 'year', area: 'column' },
  { dataField: 'date', caption: 'Month', dataType: 'date', groupInterval: 'month' },
  { dataField: 'product', caption: 'Product' },
  { dataField: 'amount', caption: 'Sales', area: 'data', format: 'currency' },
  { dataField: 'cost', caption: 'Cost' },
  { id: 'orders', caption: 'Orders', summaryType: 'count' },
  {
    id: 'margin',
    caption: 'Margin %',
    calculate: ({ value }) => {
      const sales = value('amount');
      const cost = value('cost');
      return sales === null || cost === null || sales === 0 ? null : (sales - cost) / sales;
    },
    format: 'percent',
  },
];

function pivot(
  state: PivotState = EMPTY_PIVOT_STATE,
  fields: PivotField[] = FIELDS,
  options: Partial<PivotLayoutOptions> = {},
  rows: PivotRow[] = SALES,
) {
  const resolved = resolveFields(fields, state);
  const records = loadLocal(rows, buildQuery(resolved), fieldLookup(resolved));
  const cube = buildCube({
    records,
    rowFields: areaFields(resolved, 'row'),
    columnFields: areaFields(resolved, 'column'),
    measures: areaFields(resolved, 'data'),
    stored: storedMeasures(resolved),
    emptyText: '(empty)',
  });
  const model = buildModel(
    cube,
    state,
    { ...DEFAULT_LAYOUT_OPTIONS, ...options },
    EN_PIVOT_STRINGS,
  );
  const grid = model.rows.leaves.map((_, r) =>
    model.columns.leaves.map((__, c) => model.cell(r, c)?.value ?? null),
  );
  const rowTexts = model.rows.leaves.map((leaf) =>
    leaf.kind === 'grandTotal' ? 'GT' : `${leaf.kind === 'total' ? 'T:' : ''}${leaf.node.text}`,
  );
  const columnTexts = model.columns.leaves.map((leaf) =>
    leaf.kind === 'grandTotal' ? 'GT' : `${leaf.kind === 'total' ? 'T:' : ''}${leaf.node.text}`,
  );
  return { model, cube, grid, rowTexts, columnTexts, resolved };
}

describe('grouping', () => {
  it('keeps the calendar date an ISO string spells, whatever the time zone', () => {
    expect(dateParts('2026-03-01T00:00:00Z')).toMatchObject({ year: 2026, month: 3, day: 1 });
    expect(groupValue('2026-12-31T23:59:59-05:00', { id: 'd', groupInterval: 'quarter' })).toBe(4);
    expect(groupValue('2026-02-10', { id: 'd', groupInterval: 'yearMonth' })).toBe('2026-02');
    expect(groupValue('2026-02-10', { id: 'd', groupInterval: 'dayOfWeek' })).toBe(2);
  });

  it('buckets numbers and names date parts', () => {
    expect(groupValue(245, { id: 'n', groupInterval: 100 })).toBe(200);
    expect(groupText(200, 100, 'number', '-', 'en')).toBe('200 - 299');
    expect(groupText(3, 'month', 'date', '-', 'en')).toBe('March');
    expect(groupText(0, 'dayOfWeek', 'date', '-', 'en')).toBe('Sunday');
    expect(groupText(null, undefined, 'string', '(empty)', 'en')).toBe('(empty)');
  });
});

describe('cube', () => {
  it('starts collapsed with every subtotal already right', () => {
    const { grid, rowTexts, columnTexts } = pivot();
    expect(rowTexts).toEqual(['North', 'South', 'GT']);
    expect(columnTexts).toEqual(['2026', '2027', 'GT']);
    expect(grid).toEqual([
      [350, null, 350],
      [300, 425, 725],
      [650, 425, 1075],
    ]);
  });

  it('expands a header into its children followed by its total', () => {
    const state = setExpansion(EMPTY_PIVOT_STATE, 'row', { [pathKey(['South'])]: true });
    const { grid, rowTexts, model } = pivot(state);
    expect(rowTexts).toEqual(['North', 'Cusco', '(empty)', 'T:South', 'GT']);
    expect(grid[1]).toEqual([300, 400, 700]);
    expect(grid[2]).toEqual([null, 25, 25]);
    expect(grid[3]).toEqual([300, 425, 725]);
    expect(model.rows.depth).toBe(2);
    const south = model.rows.headers.find((h) => h.kind === 'value' && h.text === 'South')!;
    expect([south.start, south.span, south.depthSpan]).toEqual([1, 2, 1]);
    const north = model.rows.headers.find((h) => h.text === 'North')!;
    expect(north.depthSpan).toBe(2);
  });

  it('draws rows as a tree where the parent row carries its own total', () => {
    const state = setExpansion(EMPTY_PIVOT_STATE, 'row', { [pathKey(['North'])]: true });
    const { grid, rowTexts, model } = pivot(state, FIELDS, { rowHeaderLayout: 'tree' });
    expect(rowTexts).toEqual(['North', 'Lima', 'Piura', 'South', 'GT']);
    expect(grid[0]).toEqual([350, null, 350]);
    expect(model.rows.depth).toBe(1);
    expect(model.rows.headers.map((h) => h.indent)).toEqual([0, 1, 1, 0, 0]);
  });

  it('puts totals first and hides grand totals when asked', () => {
    const state = setExpansion(EMPTY_PIVOT_STATE, 'row', { [pathKey(['North'])]: true });
    const { rowTexts, columnTexts } = pivot(state, FIELDS, {
      showTotalsPrior: 'rows',
      showColumnGrandTotals: false,
    });
    expect(rowTexts).toEqual(['GT', 'T:North', 'Lima', 'Piura', 'South']);
    expect(columnTexts).toEqual(['2026', '2027']);
  });

  it('aggregates count, average, minimum and maximum, and merges them into totals', () => {
    const fields: PivotField[] = [
      { dataField: 'region', caption: 'Region', area: 'row' },
      { id: 'n', caption: 'Orders', summaryType: 'count', area: 'data' },
      { id: 'avg', dataField: 'amount', caption: 'Avg', summaryType: 'avg', area: 'data' },
      { id: 'min', dataField: 'amount', caption: 'Min', summaryType: 'min', area: 'data' },
      { id: 'max', dataField: 'amount', caption: 'Max', summaryType: 'max', area: 'data' },
    ];
    const { grid, model } = pivot(EMPTY_PIVOT_STATE, fields);
    expect(model.columns.depth).toBe(2);
    expect(model.columns.headers.filter((h) => h.kind === 'measure').map((h) => h.text)).toEqual([
      'Orders',
      'Avg',
      'Min',
      'Max',
    ]);
    expect(grid[0]).toEqual([3, 350 / 3, 50, 200]);
    expect(grid[2]).toEqual([6, 1075 / 6, 25, 400]);
  });

  it('computes a calculated measure at every level instead of adding it up', () => {
    const fields = FIELDS.map((field) =>
      field.id === 'margin' || field.dataField === 'cost'
        ? { ...field, area: 'data' as const }
        : field,
    );
    const { grid, model } = pivot(EMPTY_PIVOT_STATE, fields);
    const margin = model.measures.findIndex((measure) => measure.id === 'margin');
    const lastColumns = model.columns.leaves.length - model.measures.length;
    expect(grid[2]![lastColumns + margin]).toBeCloseTo((1075 - 425) / 1075);
    expect(grid[0]![margin]).toBeCloseTo((350 - 170) / 350);
  });

  it('feeds a calculated measure from fields that are not on screen, hidden ones included', () => {
    const fields = FIELDS.map((field) =>
      field.id === 'margin'
        ? { ...field, area: 'data' as const }
        : field.dataField === 'cost'
          ? { ...field, visible: false }
          : field,
    );
    const { grid, model, resolved } = pivot(EMPTY_PIVOT_STATE, fields);
    expect(model.measures.map((measure) => measure.id)).toEqual(['amount', 'margin']);
    expect(buildQuery(resolved).measures.map((measure) => measure.id)).toEqual(['amount', 'cost']);
    expect(grid[2]![model.columns.leaves.length - 1]).toBeCloseTo((1075 - 425) / 1075);
  });

  it('runs the measures down the rows when the data area is on rows', () => {
    const fields = FIELDS.map((field) =>
      field.dataField === 'cost' ? { ...field, area: 'data' as const } : field,
    );
    const { grid, model } = pivot(EMPTY_PIVOT_STATE, fields, { dataFieldArea: 'row' });
    expect(model.rows.leaves).toHaveLength(6);
    expect(model.rows.depth).toBe(2);
    expect(grid[0]).toEqual([350, null, 350]);
    expect(grid[1]).toEqual([170, null, 170]);
  });

  it('supports a custom mergeable summary', () => {
    const fields: PivotField[] = [
      { dataField: 'region', caption: 'Region', area: 'row' },
      {
        id: 'products',
        caption: 'Distinct products',
        area: 'data',
        customSummary: {
          init: () => new Set<unknown>(),
          step: (acc, row) => (acc as Set<unknown>).add(row.product),
          merge: (a, b) => new Set([...(a as Set<unknown>), ...(b as Set<unknown>)]),
          result: (acc) => (acc as Set<unknown>).size,
        },
      },
    ];
    const { grid } = pivot(EMPTY_PIVOT_STATE, fields);
    expect(grid).toEqual([[2], [2], [2]]);
  });
});

describe('display modes', () => {
  const withMode = (patch: Partial<PivotField>) =>
    FIELDS.map((field) => (field.dataField === 'amount' ? { ...field, ...patch } : field));

  it('shows shares of the grand total, of the row and of the column', () => {
    expect(
      pivot(EMPTY_PIVOT_STATE, withMode({ summaryDisplayMode: 'percentOfGrandTotal' })).grid[0]![0],
    ).toBeCloseTo(350 / 1075);
    expect(
      pivot(EMPTY_PIVOT_STATE, withMode({ summaryDisplayMode: 'percentOfRowGrandTotal' })).grid[1],
    ).toEqual([300 / 725, 425 / 725, 1]);
    expect(
      pivot(EMPTY_PIVOT_STATE, withMode({ summaryDisplayMode: 'percentOfColumnGrandTotal' }))
        .grid[0]![0],
    ).toBeCloseTo(350 / 650);
  });

  it('shows the share of the parent header', () => {
    const state = setExpansion(EMPTY_PIVOT_STATE, 'row', { [pathKey(['North'])]: true });
    const { grid } = pivot(state, withMode({ summaryDisplayMode: 'percentOfColumnTotal' }));
    expect(grid[0]![0]).toBeCloseTo(300 / 350);
    expect(grid[1]![0]).toBeCloseTo(50 / 350);
  });

  it('compares with the previous column and leaves the first one empty', () => {
    const { grid } = pivot(
      EMPTY_PIVOT_STATE,
      withMode({ summaryDisplayMode: 'absoluteVariation' }),
    );
    expect(grid[1]!.slice(0, 2)).toEqual([null, 125]);
    const percent = pivot(EMPTY_PIVOT_STATE, withMode({ summaryDisplayMode: 'percentVariation' }));
    expect(percent.grid[1]![1]).toBeCloseTo(125 / 300);
    expect(percent.model.cell(1, 1)?.text).toBe('41.7%');
  });

  it('compares a date with the period before it, not with the column before it', () => {
    const variation = (intervals: Array<'year' | 'quarter' | 'month' | 'yearMonth' | 'date'>) => {
      const rows = [
        ['2025-12-31', 80],
        ['2026-01-01', 100],
        ['2026-03-10', 50],
        ['2026-04-10', 150],
      ].map(([date, amount]) => ({ date, amount }));
      const { model } = pivot(
        EMPTY_PIVOT_STATE,
        [
          ...intervals.map((groupInterval): PivotField => ({
            dataField: 'date',
            caption: groupInterval,
            dataType: 'date',
            groupInterval,
            area: 'column',
            expanded: true,
            sortOrder: 'desc',
            showTotals: false,
          })),
          {
            dataField: 'amount',
            caption: 'Sales',
            area: 'data',
            summaryDisplayMode: 'absoluteVariation',
            allowCrossGroupCalculation: true,
          },
        ],
        {},
        rows,
      );
      const grand = model.cube.rowRoot;
      return model.columns.leaves
        .filter((leaf) => leaf.kind === 'value')
        .map((leaf) => model.cube.value(grand, leaf.node, 0));
    };
    // April, March, (no February), January, December: newest first.
    expect(variation(['yearMonth'])).toEqual([100, null, 20, null]);
    expect(variation(['year', 'month'])).toEqual([100, null, 20, null]);
    expect(variation(['year', 'quarter', 'month'])).toEqual([100, null, 20, null]);
    expect(variation(['yearMonth', 'date'])).toEqual([null, null, 20, null]);
  });

  it('keeps the cents of a long sum and reads decimals written as text', () => {
    const rows = Array.from({ length: 200000 }, () => ({ region: 'North', amount: 0.1 }));
    expect(pivot(EMPTY_PIVOT_STATE, FIELDS.slice(0, 1).concat(FIELDS[5]!), {}, rows).grid).toEqual([
      [20000],
      [20000],
    ]);
    expect(accumulatorFromRemote('123.45', 'sum').sum).toBe(123.45);
    expect(accumulatorFromRemote('7', 'count').count).toBe(7);
    expect(accumulatorFromRemote({ sum: '10.50', count: '2' }, 'avg')).toMatchObject({
      sum: 10.5,
      count: 2,
    });
    expect(accumulatorFromRemote('', 'sum').count).toBe(0);
  });

  it('accumulates along the row and down the column', () => {
    expect(
      pivot(EMPTY_PIVOT_STATE, withMode({ runningTotal: 'row' })).grid[1]!.slice(0, 2),
    ).toEqual([300, 725]);
    const down = pivot(EMPTY_PIVOT_STATE, withMode({ runningTotal: 'column' })).grid;
    expect([down[0]![0], down[1]![0]]).toEqual([350, 650]);
  });

  it('continues a running total across parents only when allowed', () => {
    const fields: PivotField[] = [
      {
        dataField: 'date',
        caption: 'Year',
        dataType: 'date',
        groupInterval: 'year',
        area: 'column',
        expanded: true,
      },
      {
        dataField: 'date',
        caption: 'Month',
        dataType: 'date',
        groupInterval: 'month',
        area: 'column',
      },
      { dataField: 'amount', caption: 'Sales', area: 'data', runningTotal: 'row' },
    ];
    const inside = pivot(EMPTY_PIVOT_STATE, fields, { showColumnTotals: false });
    expect(inside.columnTexts).toEqual(['January', 'February', 'January', 'March', 'GT']);
    expect(inside.grid[0]!.slice(0, 4)).toEqual([400, 650, 400, 425]);
    const across = pivot(
      EMPTY_PIVOT_STATE,
      fields.map((f) => (f.caption === 'Sales' ? { ...f, allowCrossGroupCalculation: true } : f)),
      { showColumnTotals: false },
    );
    expect(across.grid[0]!.slice(0, 4)).toEqual([400, 650, 1050, 1075]);
  });
});

describe('sorting and filtering', () => {
  it('sorts headers by their value, with the empty group last in both directions', () => {
    const fields: PivotField[] = [
      { dataField: 'city', caption: 'City', area: 'row', sortOrder: 'desc' },
      { dataField: 'amount', caption: 'Sales', area: 'data' },
    ];
    expect(pivot(EMPTY_PIVOT_STATE, fields).rowTexts).toEqual([
      'Piura',
      'Lima',
      'Cusco',
      '(empty)',
      'GT',
    ]);
  });

  it('sorts headers by a measure, on the grand total or on one column', () => {
    const byTotal = setSortBySummary(EMPTY_PIVOT_STATE, 'region', { field: 'amount' }, 'desc');
    expect(pivot(byTotal).rowTexts).toEqual(['South', 'North', 'GT']);
    const by2026 = setSortBySummary(
      EMPTY_PIVOT_STATE,
      'region',
      { field: 'amount', path: [2026] },
      'desc',
    );
    expect(pivot(by2026).rowTexts).toEqual(['North', 'South', 'GT']);
  });

  it('filters by included or excluded values, also on a field that is not shown', () => {
    const include = setFilter(
      moveField(EMPTY_PIVOT_STATE, FIELDS, 'product', 'filter'),
      'product',
      'include',
      ['Tea'],
    );
    expect(pivot(include).grid[2]).toEqual([450, 450]);
    const exclude = setFilter(EMPTY_PIVOT_STATE, 'region', 'exclude', ['North']);
    expect(pivot(exclude).rowTexts).toEqual(['South', 'GT']);
  });

  it('ignores the filter of a field that is in no area', () => {
    const state = setFilter(EMPTY_PIVOT_STATE, 'product', 'include', ['Tea']);
    expect(pivot(state).grid[2]![2]).toBe(1075);
  });
});

describe('field moves', () => {
  it('reorders an area, renumbers it and forgets the expansion of that axis', () => {
    let state = setExpansion(EMPTY_PIVOT_STATE, 'row', { [pathKey(['North'])]: true });
    state = moveField(state, FIELDS, 'city', 'row', 0);
    const rows = areaFields(resolveFields(FIELDS, state), 'row').map((field) => field.id);
    expect(rows).toEqual(['city', 'region']);
    expect(state.rowExpansion).toEqual({});
  });

  it('refuses to group by a calculated measure', () => {
    expect(moveField(EMPTY_PIVOT_STATE, FIELDS, 'margin', 'row')).toBe(EMPTY_PIVOT_STATE);
    const state = moveField(EMPTY_PIVOT_STATE, FIELDS, 'margin', 'data');
    expect(state.fields.margin?.area).toBe('data');
  });

  it('removes a field from the grid', () => {
    const state = moveField(EMPTY_PIVOT_STATE, FIELDS, 'date:year', null);
    expect(pivot(state).columnTexts).toEqual(['GT']);
  });
});

describe('sources', () => {
  it('returns the rows behind a cell', () => {
    const { resolved } = pivot();
    const rows = drillLocal(
      SALES,
      {
        conditions: [
          { id: 'region', dataField: 'region', value: 'South' },
          {
            id: 'date:year',
            dataField: 'date',
            dataType: 'date',
            groupInterval: 'year',
            value: 2027,
          },
        ],
        filters: [],
      },
      fieldLookup(resolved),
    );
    expect(rows.map((row) => row.amount)).toEqual([400, 25]);
  });

  it('builds the same totals from groups a server already aggregated', () => {
    const resolved = resolveFields(
      [
        { dataField: 'region', caption: 'Region', area: 'row' },
        { dataField: 'amount', caption: 'Avg', summaryType: 'avg', area: 'data' },
        { id: 'n', caption: 'Orders', summaryType: 'count', area: 'data' },
      ],
      EMPTY_PIVOT_STATE,
    );
    const cube = buildCube({
      records: [
        {
          keys: ['North'],
          accumulators: [
            accumulatorFromRemote({ sum: 350, count: 3 }, 'avg'),
            accumulatorFromRemote(3, 'count'),
          ],
        },
        {
          keys: ['South'],
          accumulators: [
            accumulatorFromRemote({ sum: 725, count: 3 }, 'avg'),
            accumulatorFromRemote(3, 'count'),
          ],
        },
      ],
      rowFields: areaFields(resolved, 'row'),
      columnFields: [],
      measures: areaFields(resolved, 'data'),
      emptyText: '-',
    });
    expect(cube.value(cube.rowRoot, cube.columnRoot, 0)).toBeCloseTo(1075 / 6);
    expect(cube.value(cube.rowRoot, cube.columnRoot, 1)).toBe(6);
  });

  it('stays fast and exact on a large data set', () => {
    const rows: PivotRow[] = [];
    for (let index = 0; index < 60000; index += 1) {
      rows.push({ a: `A${index % 40}`, b: `B${index % 300}`, c: `C${index % 12}`, v: 1 });
    }
    const fields: PivotField[] = [
      { dataField: 'a', caption: 'A', area: 'row', expanded: true },
      { dataField: 'b', caption: 'B', area: 'row' },
      { dataField: 'c', caption: 'C', area: 'column' },
      { dataField: 'v', caption: 'V', area: 'data' },
    ];
    const started = performance.now();
    const { model, grid } = pivot(EMPTY_PIVOT_STATE, fields, {}, rows);
    expect(grid[grid.length - 1]![model.columns.leaves.length - 1]).toBe(60000);
    expect(performance.now() - started).toBeLessThan(10000);
  });
});
